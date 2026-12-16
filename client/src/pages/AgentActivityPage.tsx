import React, { useCallback, useEffect, useState } from 'react';
import { Bot, Cpu, Play, RefreshCw, ShieldAlert } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '../components/UiPrimitives';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../lib/api';
import type { AgentAction, AgentWorkflow, SurplusWorkflow } from '../types/domain';

export function AgentActivityPage() {
  const { config, user } = useAuth();
  const { pushToast } = useToast();

  const [workflows, setWorkflows] = useState<AgentWorkflow[]>([]);
  const [actions, setActions] = useState<AgentAction[]>([]);
  const [surplusWorkflows, setSurplusWorkflows] = useState<SurplusWorkflow[]>([]);
  const [usageLogs, setUsageLogs] = useState<any[]>([]);
  const [selectedWfId, setSelectedWfId] = useState<string>('');
  const [objective, setObjective] = useState(
    "Analyse today's food operations, predict the potential food surplus, identify suitable verified NGOs and prepare a redistribution workflow for manager approval."
  );
  const [forceDeterministic, setForceDeterministic] = useState(false);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [wfRes, actRes, useRes, swRes] = await Promise.all([
        apiRequest<{ workflows: AgentWorkflow[] }>('/agent/workflows'),
        apiRequest<{ actions: AgentAction[] }>('/agent/actions'),
        apiRequest<{ logs: any[] }>('/agent/ai-usage'),
        user?.role === 'ngo'
          ? Promise.resolve({ workflows: [] as SurplusWorkflow[] })
          : apiRequest<{ workflows: SurplusWorkflow[] }>('/surplus-workflows').catch(() => ({
              workflows: [] as SurplusWorkflow[],
            })),
      ]);
      setWorkflows(wfRes.workflows);
      setActions(actRes.actions);
      setUsageLogs(useRes.logs);
      setSurplusWorkflows(swRes.workflows);
      if (wfRes.workflows.length > 0 && !selectedWfId) {
        setSelectedWfId(wfRes.workflows[0].id);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedWfId, user?.role]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRunAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    try {
      const res = await apiRequest<{ workflow: AgentWorkflow; actions: AgentAction[] }>('/agent/run', {
        method: 'POST',
        body: JSON.stringify({ objective, forceDeterministic }),
      });
      pushToast({
        type: 'success',
        title: `Agent Workflow ${res.workflow.state}`,
        message: `Executed via ${res.workflow.executionMode.replace(/_/g, ' ')}`,
      });
      setSelectedWfId(res.workflow.id);
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Agent execution failed', message: err.message });
    } finally {
      setRunning(false);
    }
  };

  if (loading) return <LoadingState message="Loading AI agent execution logs..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const selectedWorkflow = workflows.find((w) => w.id === selectedWfId) || workflows[0];
  const workflowActions = selectedWorkflow
    ? actions.filter((a) => a.agentWorkflowId === selectedWorkflow.id)
    : [];
  const linkedSurplus = selectedWorkflow?.relatedSurplusWorkflowId
    ? surplusWorkflows.find((s) => s.id === selectedWorkflow.relatedSurplusWorkflowId)
    : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0f3d2e]">AI Agent & Activity Dashboard</h1>
          <p className="text-sm text-[#52665a]">
            Execute authorized Gemini function-calling workflows with deterministic fallback and full
            tool audit traces.
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold hover:bg-stone-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Logs
        </button>
      </div>

      {/* Run Agent Form */}
      <form
        onSubmit={handleRunAgent}
        className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0f3d2e]">
            <Bot className="h-4 w-4 text-emerald-600" />
            Trigger Operational AI Agent
          </div>
          <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-[#52665a]">
            Gemini Status:{' '}
            {config?.geminiConfigured
              ? `Configured (${config.geminiModel})`
              : 'Not Configured — Automatic Deterministic Fallback'}
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            required
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="Describe manager objective..."
            className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0f3d2e] px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            {running ? 'Running Agent...' : 'Run Agent Workflow'}
          </button>
        </div>

        <label className="mt-3 inline-flex items-center gap-2 text-xs text-[#52665a]">
          <input
            type="checkbox"
            checked={forceDeterministic}
            onChange={(e) => setForceDeterministic(e.target.checked)}
            className="rounded border-stone-300"
          />
          Force deterministic fallback mode (skip Gemini API call to conserve quota)
        </label>
      </form>

      {/* Workflows + Action Trace */}
      {workflows.length === 0 ? (
        <EmptyState
          title="No agent workflows recorded yet"
          description="Run the agent above to inspect real tool execution traces, approval gates, and fallback status."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#52665a]">
              Recorded Workflows ({workflows.length})
            </h2>
            {workflows.map((wf) => (
              <button
                key={wf.id}
                onClick={() => setSelectedWfId(wf.id)}
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  selectedWorkflow?.id === wf.id
                    ? 'border-emerald-600 bg-emerald-50/40'
                    : 'border-stone-200 bg-white hover:border-stone-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge status={wf.state} />
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      wf.executionMode === 'gemini_function_calling'
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {wf.executionMode === 'gemini_function_calling'
                      ? `Gemini (${wf.modelUsed})`
                      : 'Deterministic Fallback'}
                  </span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm font-semibold text-[#14241b]">
                  {wf.objective}
                </p>
                <p className="mt-1 text-xs text-[#52665a]">
                  {new Date(wf.createdAt).toLocaleString()} • {wf.actionTraces.length} trace steps
                </p>
              </button>
            ))}
          </div>

          <div className="space-y-4 lg:col-span-7">
            {selectedWorkflow && (
              <div className="rounded-2xl border border-stone-200 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-[#0f3d2e]">Workflow Execution Trace</h2>
                    <p className="text-xs text-[#52665a]">
                      Started: {new Date(selectedWorkflow.createdAt).toLocaleString()}
                      {selectedWorkflow.completedAt
                        ? ` • Completed: ${new Date(selectedWorkflow.completedAt).toLocaleString()}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        selectedWorkflow.executionMode === 'gemini_function_calling'
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {selectedWorkflow.executionMode === 'gemini_function_calling'
                        ? `Live Gemini (${selectedWorkflow.modelUsed})`
                        : 'Deterministic Fallback'}
                    </span>
                    <StatusBadge status={selectedWorkflow.state} />
                  </div>
                </div>

                {/* Governance & Oversight Panel */}
                <div className="mt-4 grid gap-3 rounded-xl border border-stone-200 bg-[#faf9f6] p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <div className="text-[#52665a]">Safety Gate</div>
                    <div className="mt-0.5 font-bold text-[#14241b]">
                      {linkedSurplus
                        ? linkedSurplus.safetyApproved
                          ? 'Passed'
                          : linkedSurplus.safetyBlockReason
                          ? 'Blocked'
                          : 'Pending Declaration'
                        : 'Checked'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#52665a]">Human Approval</div>
                    <div className="mt-0.5 font-bold text-[#14241b]">
                      {linkedSurplus?.managerApproval?.approved
                        ? `Approved (${new Date(linkedSurplus.managerApproval.approvedAt).toLocaleTimeString()})`
                        : selectedWorkflow.state === 'awaiting_approval'
                        ? 'Awaiting Manager Approval'
                        : 'Not Required'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#52665a]">Recommended NGO</div>
                    <div className="mt-0.5 font-bold text-[#14241b]">
                      {linkedSurplus?.recommendedNgo
                        ? `${linkedSurplus.recommendedNgo.ngoName} (${linkedSurplus.recommendedNgo.score}/100)`
                        : 'None / Pending'}
                    </div>
                    {linkedSurplus && linkedSurplus.alternativeNgos.length > 0 && (
                      <div className="text-[11px] text-[#52665a]">
                        +{linkedSurplus.alternativeNgos.length} alternative(s)
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[#52665a]">Retries & Errors</div>
                    <div className="mt-0.5 font-bold text-[#14241b]">
                      Agent: {selectedWorkflow.retryCount} • NGO:{' '}
                      {linkedSurplus?.retryCount ?? 0}
                    </div>
                    {selectedWorkflow.errorMessage && (
                      <div className="text-[11px] text-rose-700">{selectedWorkflow.errorMessage}</div>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-4 text-xs text-[#52665a]">
                  <span>
                    Completed Tools:{' '}
                    <strong className="text-emerald-800">
                      {workflowActions.filter((a) => a.success).length}
                    </strong>
                  </span>
                  <span>
                    Failed Tools:{' '}
                    <strong className="text-rose-700">
                      {workflowActions.filter((a) => !a.success).length}
                    </strong>
                  </span>
                  <span>
                    Pending Human Steps:{' '}
                    <strong>
                      {selectedWorkflow.state === 'awaiting_approval'
                        ? linkedSurplus?.safetyApproved
                          ? 'Manager Dispatch Approval'
                          : 'Food Safety Declaration & Manager Approval'
                        : 'None'}
                    </strong>
                  </span>
                </div>

                {selectedWorkflow.fallbackReason && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      <strong>Fallback Notice:</strong> {selectedWorkflow.fallbackReason}
                    </span>
                  </div>
                )}

                <div className="mt-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#52665a]">
                    Action Summary & Traces
                  </h3>
                  <ul className="mt-2 space-y-2">
                    {selectedWorkflow.actionTraces.map((trace, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 rounded-xl bg-[#faf9f6] p-2.5 text-sm text-[#14241b]"
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800">
                          {i + 1}
                        </span>
                        <span>{trace}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#52665a]">
                    Backend Tool Execution Records ({workflowActions.length})
                  </h3>
                  <div className="mt-2 space-y-2">
                    {workflowActions.map((act) => (
                      <div
                        key={act.id}
                        className="rounded-xl border border-stone-200 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono font-bold text-[#0f3d2e]">
                            <Cpu className="h-3.5 w-3.5" />
                            {act.toolName}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-stone-500">{act.durationMs} ms</span>
                            <StatusBadge status={act.success ? 'completed' : 'failed'} />
                          </div>
                        </div>
                        <pre className="mt-2 max-h-32 overflow-auto rounded-lg bg-stone-50 p-2 text-[11px] text-stone-700">
                          {JSON.stringify(act.outputResult, null, 2)}
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* AI Usage Log */}
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h3 className="text-sm font-bold text-[#14241b]">
                AI Token & Quota Usage Log ({usageLogs.length})
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-[#52665a]">
                      <th className="py-2 pr-3">Operation</th>
                      <th className="py-2 pr-3">Model</th>
                      <th className="py-2 pr-3">Cache</th>
                      <th className="py-2 pr-3">Fallback</th>
                      <th className="py-2 pr-3">Quota</th>
                      <th className="py-2">Latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usageLogs.slice(0, 10).map((log) => (
                      <tr key={log.id} className="border-b border-stone-100">
                        <td className="py-2 pr-3 font-medium">{log.operation}</td>
                        <td className="py-2 pr-3">{log.model}</td>
                        <td className="py-2 pr-3">{log.usedCache ? 'Yes' : 'No'}</td>
                        <td className="py-2 pr-3">{log.usedFallback ? 'Yes' : 'No'}</td>
                        <td className="py-2 pr-3">{log.quotaExhausted ? 'Exhausted' : 'OK'}</td>
                        <td className="py-2">{log.latencyMs} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
