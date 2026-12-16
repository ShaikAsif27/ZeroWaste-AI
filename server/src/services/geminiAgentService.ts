import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { env } from '../config/env.js';
import { generateId, getDataStore } from '../db/dataStore.js';
import type {
  AgentWorkflowRecord,
  AiUsageLogRecord,
  DemandForecastRecord,
  UserRecord,
} from '../types/domain.js';
import { AGENT_TOOLS, executeAgentTool } from './agentToolRegistry.js';

let activeGeminiCalls = 0;

export function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as any)?.status ?? (err as any)?.code;
  return (
    status === 429 ||
    /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)
  );
}

async function acquireGeminiSlot(): Promise<boolean> {
  if (activeGeminiCalls >= env.geminiMaxConcurrentRequests) {
    return false;
  }
  activeGeminiCalls++;
  return true;
}

function releaseGeminiSlot(): void {
  activeGeminiCalls = Math.max(0, activeGeminiCalls - 1);
}

async function logAiUsage(entry: Omit<AiUsageLogRecord, 'id' | 'createdAt'>): Promise<void> {
  const store = getDataStore();
  await store.upsert('aiUsageLogs', generateId('ailog'), {
    id: generateId('ailog'),
    createdAt: new Date().toISOString(),
    ...entry,
  });
}

async function callWithBackoff<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (isQuotaError(err)) {
        // Stop retries immediately when quota exhaustion is detected
        throw err;
      }
      if (attempt < maxAttempts - 1) {
        const delayMs = 300 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

function toGenAiSchema(schema: Record<string, any>): any {
  if (!schema || typeof schema !== 'object') return { type: Type.OBJECT };
  const mapType = (t: string) => {
    switch (t) {
      case 'STRING':
        return Type.STRING;
      case 'NUMBER':
        return Type.NUMBER;
      case 'INTEGER':
        return Type.INTEGER;
      case 'BOOLEAN':
        return Type.BOOLEAN;
      case 'ARRAY':
        return Type.ARRAY;
      default:
        return Type.OBJECT;
    }
  };
  const out: any = { type: mapType(schema.type) };
  if (schema.description) out.description = schema.description;
  if (schema.required) out.required = schema.required;
  if (schema.properties) {
    out.properties = {};
    for (const [k, v] of Object.entries<any>(schema.properties)) {
      out.properties[k] = toGenAiSchema(v);
    }
  }
  return out;
}

export async function explainForecastWithAi(params: {
  forecast: DemandForecastRecord;
  organizationId: string;
}): Promise<{ explanation: string; source: 'gemini' | 'deterministic_fallback' | 'cache' }> {
  const { forecast, organizationId } = params;
  const store = getDataStore();
  const cacheKey = crypto
    .createHash('sha256')
    .update(
      `forecast_explain:${forecast.id}:${forecast.predictedDemand}:${forecast.recommendedQuantity}:${forecast.confidenceLevel}`
    )
    .digest('hex');

  const cached = await store.getById('aiResponseCache', cacheKey);
  if (cached && Date.parse(cached.expiresAt) > Date.now() && typeof cached.value.explanation === 'string') {
    await logAiUsage({
      organizationId,
      operation: 'explain_forecast',
      model: env.geminiModel,
      success: true,
      usedCache: true,
      usedFallback: false,
      quotaExhausted: false,
      latencyMs: 1,
    });
    return { explanation: cached.value.explanation, source: 'cache' };
  }

  const deterministicExplanation =
    `Based on ${forecast.historicalSampleCount} historical records for ${forecast.foodItem}, ` +
    `expected demand for ${forecast.forecastDate} (${forecast.dayOfWeek}) is ${forecast.predictedDemand} units. ` +
    `With a +${forecast.safetyBufferPercent}% safety buffer, the recommended preparation quantity is ` +
    `${forecast.recommendedQuantity} units (${forecast.confidenceLevel} confidence, ${forecast.confidenceScore}%). ` +
    (forecast.potentialExcessAvoided > 0
      ? `This avoids ~${forecast.potentialExcessAvoided} units of excess compared to your prior average preparation of ${forecast.previousAveragePreparation}.`
      : '');

  if (!env.geminiApiKey || env.geminiApiKey === 'your_gemini_api_key') {
    await logAiUsage({
      organizationId,
      operation: 'explain_forecast',
      model: env.geminiModel,
      success: true,
      usedCache: false,
      usedFallback: true,
      quotaExhausted: false,
      errorMessage: 'GEMINI_API_KEY not configured',
      latencyMs: 0,
    });
    return { explanation: deterministicExplanation, source: 'deterministic_fallback' };
  }

  const acquired = await acquireGeminiSlot();
  if (!acquired) {
    return { explanation: deterministicExplanation, source: 'deterministic_fallback' };
  }

  const start = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
    const prompt = [
      'Explain this calculated food demand forecast concisely in 2-3 clear sentences for a kitchen manager.',
      'Do NOT invent or change any numbers.',
      JSON.stringify({
        foodItem: forecast.foodItem,
        date: forecast.forecastDate,
        dayOfWeek: forecast.dayOfWeek,
        predictedDemand: forecast.predictedDemand,
        recommendedQuantity: forecast.recommendedQuantity,
        safetyBufferPercent: forecast.safetyBufferPercent,
        confidenceLevel: forecast.confidenceLevel,
        previousAveragePreparation: forecast.previousAveragePreparation,
        potentialExcessAvoided: forecast.potentialExcessAvoided,
        factors: forecast.factors,
      }),
    ].join('\n');

    const response = await callWithBackoff(() =>
      ai.models.generateContent({
        model: env.geminiModel,
        contents: prompt,
        config: {
          maxOutputTokens: 220,
          temperature: 0.2,
        },
      })
    );

    const text = response.text?.trim() || deterministicExplanation;
    await store.upsert('aiResponseCache', cacheKey, {
      key: cacheKey,
      value: { explanation: text },
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + env.geminiCacheTtlSeconds * 1000).toISOString(),
    });
    await logAiUsage({
      organizationId,
      operation: 'explain_forecast',
      model: env.geminiModel,
      success: true,
      usedCache: false,
      usedFallback: false,
      quotaExhausted: false,
      latencyMs: Date.now() - start,
    });
    return { explanation: text, source: 'gemini' };
  } catch (err) {
    const quota = isQuotaError(err);
    await logAiUsage({
      organizationId,
      operation: 'explain_forecast',
      model: env.geminiModel,
      success: false,
      usedCache: false,
      usedFallback: true,
      quotaExhausted: quota,
      errorMessage: err instanceof Error ? err.message : 'Gemini call failed',
      latencyMs: Date.now() - start,
    });
    return { explanation: deterministicExplanation, source: 'deterministic_fallback' };
  } finally {
    releaseGeminiSlot();
  }
}

export async function runAgentWorkflow(params: {
  user: UserRecord;
  objective: string;
  triggerType: AgentWorkflowRecord['triggerType'];
  forceDeterministic?: boolean;
  geminiClientOverride?: Pick<GoogleGenAI, 'models'>;
}): Promise<AgentWorkflowRecord> {
  const store = getDataStore();
  const wfId = generateId('awf');
  const now = new Date().toISOString();

  const initialWorkflow: AgentWorkflowRecord = {
    id: wfId,
    organizationId: params.user.organizationId,
    createdBy: params.user.id,
    createdAt: now,
    updatedAt: now,
    status: 'running',
    objective: params.objective,
    triggerType: params.triggerType,
    executionMode: 'deterministic_fallback',
    state: 'running',
    summary: 'Initializing agent workflow...',
    planSteps: [
      'Retrieve daily operations & inventory context',
      'Detect potential surplus deterministically',
      'Create/inspect surplus workflow & food safety status',
      'Find & rank eligible verified NGOs',
      'Request manager approval (never bypass human oversight)',
    ],
    actionTraces: [],
    retryCount: 0,
    isDemo: params.user.isDemo,
  };
  await store.upsert('agentWorkflows', wfId, initialWorkflow);

  const canUseGemini =
    !params.forceDeterministic &&
    (Boolean(params.geminiClientOverride) ||
      (Boolean(env.geminiApiKey) && env.geminiApiKey !== 'your_gemini_api_key'));

  if (canUseGemini) {
    const acquired = await acquireGeminiSlot();
    if (acquired) {
      const start = Date.now();
      try {
        const result = await executeGeminiFunctionCallingLoop({
          workflow: initialWorkflow,
          user: params.user,
          geminiClientOverride: params.geminiClientOverride,
        });
        await logAiUsage({
          organizationId: params.user.organizationId,
          operation: 'agent_workflow',
          model: env.geminiModel,
          success: true,
          usedCache: false,
          usedFallback: false,
          quotaExhausted: false,
          latencyMs: Date.now() - start,
        });
        return result;
      } catch (err) {
        const quota = isQuotaError(err);
        const reason = quota
          ? 'Gemini API quota exhausted; switched automatically to deterministic fallback orchestrator.'
          : `Gemini unavailable (${err instanceof Error ? err.message : 'error'}); switched to deterministic fallback.`;
        await logAiUsage({
          organizationId: params.user.organizationId,
          operation: 'agent_workflow',
          model: env.geminiModel,
          success: false,
          usedCache: false,
          usedFallback: true,
          quotaExhausted: quota,
          errorMessage: reason,
          latencyMs: Date.now() - start,
        });
        return executeDeterministicOrchestrator({
          workflow: { ...initialWorkflow, fallbackReason: reason, retryCount: 1 },
          user: params.user,
        });
      } finally {
        releaseGeminiSlot();
      }
    }
  }

  return executeDeterministicOrchestrator({
    workflow: {
      ...initialWorkflow,
      fallbackReason: params.forceDeterministic
        ? 'Deterministic execution requested.'
        : 'GEMINI_API_KEY not configured; executed deterministic orchestrator.',
    },
    user: params.user,
  });
}

async function executeGeminiFunctionCallingLoop(params: {
  workflow: AgentWorkflowRecord;
  user: UserRecord;
  geminiClientOverride?: Pick<GoogleGenAI, 'models'>;
}): Promise<AgentWorkflowRecord> {
  const store = getDataStore();
  const ai = params.geminiClientOverride || new GoogleGenAI({ apiKey: env.geminiApiKey });
  const allowedTools = AGENT_TOOLS.filter((t) => t.allowedRoles.includes(params.user.role));

  const functionDeclarations = allowedTools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: toGenAiSchema(t.geminiParameters),
  }));

  const systemInstruction = [
    'You are the ZeroWaste AI Operations Agent.',
    'Analyze the user objective and execute ONLY authorized tools in sequence.',
    'Rules: Never fabricate numbers, never certify food safety yourself, and NEVER bypass human manager approval.',
    'If surplus is detected, create_surplus_workflow, check_food_safety_declaration, find_eligible_ngos, and request_manager_approval.',
    'Keep final summary concise and factual.',
  ].join(' ');

  const contents: any[] = [
    {
      role: 'user',
      parts: [{ text: `Objective: ${params.workflow.objective}` }],
    },
  ];

  const traces: string[] = [];
  let relatedSurplusWorkflowId: string | undefined;
  let finalSummary = '';
  let awaitingApproval = false;

  for (let step = 0; step < env.geminiMaxToolIterations; step++) {
    const response = await callWithBackoff(() =>
      ai.models.generateContent({
        model: env.geminiModel,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations }],
          temperature: 0.1,
          maxOutputTokens: 500,
        },
      })
    );

    const candidate = response.candidates?.[0];
    if (candidate?.content) {
      contents.push(candidate.content);
    }

    const calls = response.functionCalls;
    if (!calls || calls.length === 0) {
      finalSummary = response.text?.trim() || finalSummary;
      break;
    }

    const functionResponseParts: any[] = [];
    for (const call of calls) {
      const toolName = call.name || 'unknown';
      const args = (call.args || {}) as Record<string, unknown>;
      const output = await executeAgentTool(toolName, args, {
        user: params.user,
        agentWorkflowId: params.workflow.id,
        executionSource: 'gemini_tool_call',
      });

      if (typeof output.surplusWorkflowId === 'string') {
        relatedSurplusWorkflowId = output.surplusWorkflowId;
      }
      if (output.awaitingHumanApproval || (output.safetyApproved === false && toolName === 'check_food_safety_declaration')) {
        awaitingApproval = true;
      }

      traces.push(`Gemini invoked ${toolName}: ${summarizeToolOutput(toolName, output)}`);
      functionResponseParts.push({
        functionResponse: {
          name: toolName,
          response: output,
        },
      });
    }

    contents.push({ role: 'user', parts: functionResponseParts });
  }

  const finalState = awaitingApproval ? 'awaiting_approval' : 'completed';
  const completed: AgentWorkflowRecord = {
    ...params.workflow,
    executionMode: 'gemini_function_calling',
    modelUsed: env.geminiModel,
    state: finalState,
    status: finalState,
    actionTraces: traces,
    summary:
      finalSummary ||
      traces[traces.length - 1] ||
      'Gemini workflow finished executing authorized operational tools.',
    relatedSurplusWorkflowId,
    completedAt: finalState === 'completed' ? new Date().toISOString() : undefined,
    updatedAt: new Date().toISOString(),
  };

  await store.upsert('agentWorkflows', completed.id, completed);
  return completed;
}

async function executeDeterministicOrchestrator(params: {
  workflow: AgentWorkflowRecord;
  user: UserRecord;
}): Promise<AgentWorkflowRecord> {
  const store = getDataStore();
  const traces: string[] = [];
  const ctx = {
    user: params.user,
    agentWorkflowId: params.workflow.id,
    executionSource: 'deterministic_orchestrator' as const,
  };

  let relatedSurplusWorkflowId: string | undefined;
  let awaitingApproval = false;

  if (params.user.role === 'ngo') {
    const impact = await executeAgentTool('generate_impact_report', {}, ctx);
    traces.push(`Reviewed NGO donation report (${JSON.stringify((impact as any).actualRecordedOutcomes || {})}).`);
  } else {
    const opsResult = await executeAgentTool('get_daily_operations', {}, ctx);
    const ops = (opsResult.operations as any[]) || [];
    traces.push(`Daily operations retrieved: ${ops.length} record(s).`);

    const invResult = await executeAgentTool('get_inventory', {}, ctx);
    traces.push(
      `Inventory checked: ${invResult.lowStockCount ?? 0} low-stock, ${invResult.expiringSoonCount ?? 0} expiring soon.`
    );

    let detectedCount = 0;
    for (const op of ops.filter((o) => o.sessionState === 'open' || o.actualPreparedQuantity > o.soldQuantity)) {
      const surplusRes = await executeAgentTool(
        'detect_potential_surplus',
        { dailyOperationId: op.id },
        ctx
      );
      const potential = Number(surplusRes.potentialSurplus || 0);
      if (potential > 0) {
        detectedCount++;
        traces.push(`Surplus detected for ${op.foodItem}: ${potential} portions.`);
        const swfRes = await executeAgentTool(
          'create_surplus_workflow',
          { dailyOperationId: op.id, detectedSurplusQuantity: potential },
          ctx
        );
        const swfId = swfRes.surplusWorkflowId as string;
        if (swfId) {
          relatedSurplusWorkflowId = swfId;
          const safetyRes = await executeAgentTool(
            'check_food_safety_declaration',
            { surplusWorkflowId: swfId },
            ctx
          );
          traces.push(
            `Safety verification for ${op.foodItem}: ${
              safetyRes.safetyApproved ? 'Passed' : 'Pending manager declaration'
            }.`
          );

          const ngoRes = await executeAgentTool(
            'find_eligible_ngos',
            { category: op.category, quantity: potential },
            ctx
          );
          const rec = ngoRes.recommended as any;
          traces.push(
            `Eligible NGOs found: ${ngoRes.eligibleCount ?? 0}${
              rec ? `. Recommended partner: ${rec.ngoName} (Score ${rec.score}, ~${rec.distanceKm} km)` : ''
            }.`
          );

          await executeAgentTool('rank_ngos', { surplusWorkflowId: swfId }, ctx);

          if (!safetyRes.safetyApproved || safetyRes.state === 'AWAITING_MANAGER_APPROVAL') {
            awaitingApproval = true;
            await executeAgentTool(
              'request_manager_approval',
              {
                surplusWorkflowId: swfId,
                summary: `${potential} portions of ${op.foodItem} detected. ${
                  safetyRes.safetyApproved
                    ? `Safety passed; approve dispatch to ${rec?.ngoName || 'verified NGO'}.`
                    : 'Complete food safety declaration and approve donation.'
                }`,
              },
              ctx
            );
            traces.push('Human approval: Requested from kitchen manager.');
          }
        }
      }
    }

    if (detectedCount === 0) {
      traces.push('Surplus check complete: no unreserved surplus exceeding remaining demand.');
    }

    await executeAgentTool(
      'record_agent_action',
      { summary: traces.join(' ') },
      ctx
    );
  }

  const finalState = awaitingApproval ? 'awaiting_approval' : 'completed';
  const completed: AgentWorkflowRecord = {
    ...params.workflow,
    executionMode: 'deterministic_fallback',
    state: finalState,
    status: finalState,
    actionTraces: traces,
    summary: traces.join(' '),
    relatedSurplusWorkflowId,
    completedAt: finalState === 'completed' ? new Date().toISOString() : undefined,
    updatedAt: new Date().toISOString(),
  };

  await store.upsert('agentWorkflows', completed.id, completed);
  return completed;
}

function summarizeToolOutput(toolName: string, out: Record<string, unknown>): string {
  if (out.error) return `Error: ${out.error}`;
  switch (toolName) {
    case 'get_daily_operations':
      return `${out.count ?? 0} operations loaded`;
    case 'detect_potential_surplus':
      return `${out.potentialSurplus ?? 0} portions surplus (${out.foodItem || ''})`;
    case 'create_surplus_workflow':
      return `Workflow ${out.surplusWorkflowId || ''} (${out.state || ''})`;
    case 'check_food_safety_declaration':
      return out.safetyApproved ? 'Safety passed' : 'Pending safety declaration';
    case 'find_eligible_ngos':
      return `${out.eligibleCount ?? 0} eligible NGO(s)`;
    case 'request_manager_approval':
      return 'Manager approval notification sent';
    case 'create_donation_request':
      return out.dispatched ? `Sent to ${out.ngoName}` : `Blocked (${out.reason})`;
    default:
      return 'Executed';
  }
}
