import type {
  AgentActionRecord,
  DailyOperationRecord,
  DemandForecastRecord,
  DonationRequestRecord,
  FoodCategory,
  HistoricalSaleRecord,
  SurplusWorkflowRecord,
} from '../types/domain.js';

export interface AnalyticsFilter {
  startDate?: string;
  endDate?: string;
  category?: FoodCategory;
  organizationId?: string;
  includeDemo?: boolean;
}

export interface ImpactReportResult {
  scope: {
    startDate: string;
    endDate: string;
    category: string;
    organizationId: string;
    includesDemoData: boolean;
  };
  actualRecordedOutcomes: {
    totalPrepared: number;
    totalSold: number;
    confirmedSurplus: number;
    mealsRedistributed: number;
    foodDiscarded: number;
    successfulDonations: number;
    totalDonationRequests: number;
    acceptedDonationRequests: number;
    donationAcceptanceRatePercent: number;
  };
  detectionAndForecastMetrics: {
    potentialSurplusDetected: number; // Explicitly separated from confirmed food saved
    forecastsEvaluated: number;
    averageWapePercent: number | null;
    forecastAccuracyPercent: number | null;
  };
  estimatedSavings: {
    estimatedIngredientCostSavings: number;
    estimatedManualCoordinationTimeSavedMinutes: number;
    methodology: string;
  };
  historicalBaselineComparison: {
    baselineAverageWasteRatePercent: number;
    currentWasteRatePercent: number;
    wasteReductionPoints: number;
  };
  dailyTrend: Array<{
    date: string;
    prepared: number;
    sold: number;
    redistributed: number;
    discarded: number;
    potentialSurplus: number;
  }>;
  demoMetricsBreakdown: {
    demoOperationsCount: number;
    realOperationsCount: number;
    demoMealsRedistributed: number;
    realMealsRedistributed: number;
  };
  workflowEfficiencyComparison: {
    automatedActionsExecuted: number;
    successfulPartnerAssignments: number;
    automaticReassignments: number;
    manualStepsEliminated: number;
    recordedAverageWorkflowCompletionMinutes: number | null;
    mealsSuccessfullyRedistributed: number;
    methodologyNote: string;
  };
}

export function generateImpactReport(params: {
  operations: DailyOperationRecord[];
  surplusWorkflows: SurplusWorkflowRecord[];
  donationRequests: DonationRequestRecord[];
  forecasts: DemandForecastRecord[];
  historicalSales: HistoricalSaleRecord[];
  agentActions?: AgentActionRecord[];
  filter?: AnalyticsFilter;
}): ImpactReportResult {
  const startDate = params.filter?.startDate || '1970-01-01';
  const endDate = params.filter?.endDate || '2999-12-31';
  const category = params.filter?.category;
  const orgId = params.filter?.organizationId;
  const includeDemo = params.filter?.includeDemo ?? true;

  const ops = params.operations.filter((op) => {
    if (!includeDemo && op.isDemo) return false;
    if (orgId && op.organizationId !== orgId) return false;
    if (category && op.category !== category) return false;
    return op.operationDate >= startDate && op.operationDate <= endDate;
  });

  const workflows = params.surplusWorkflows.filter((wf) => {
    if (!includeDemo && wf.isDemo) return false;
    if (orgId && wf.organizationId !== orgId) return false;
    if (category && wf.category !== category) return false;
    const d = wf.createdAt.slice(0, 10);
    return d >= startDate && d <= endDate;
  });

  const donations = params.donationRequests.filter((dr) => {
    if (!includeDemo && dr.isDemo) return false;
    if (orgId && dr.providerOrganizationId !== orgId && dr.ngoId !== orgId) return false;
    if (category && dr.category !== category) return false;
    const d = dr.createdAt.slice(0, 10);
    return d >= startDate && d <= endDate;
  });

  const forecasts = params.forecasts.filter((f) => {
    if (!includeDemo && f.isDemo) return false;
    if (orgId && f.organizationId !== orgId) return false;
    return f.forecastDate >= startDate && f.forecastDate <= endDate;
  });

  const history = params.historicalSales.filter((h) => {
    if (!includeDemo && h.isDemo) return false;
    if (orgId && h.organizationId !== orgId) return false;
    return true;
  });

  const totalPrepared = ops.reduce((s, o) => s + o.actualPreparedQuantity, 0);
  const totalSold = ops.reduce((s, o) => s + o.soldQuantity, 0);
  const foodDiscarded = ops.reduce((s, o) => s + o.discardedQuantity, 0);

  // Only count meals as redistributed when COLLECTED or COMPLETED is recorded
  const completedOrCollected = donations.filter(
    (d) => d.state === 'COLLECTED' || d.state === 'COMPLETED'
  );
  const mealsRedistributed = completedOrCollected.reduce(
    (s, d) => s + (d.collectedQuantity ?? d.quantity),
    0
  );
  const successfulDonations = donations.filter((d) => d.state === 'COMPLETED').length;

  const acceptedStatuses = new Set(['ACCEPTED', 'PICKUP_SCHEDULED', 'COLLECTED', 'COMPLETED']);
  const acceptedDonationRequests = donations.filter((d) => acceptedStatuses.has(d.state)).length;
  const totalDonationRequests = donations.length;
  const donationAcceptanceRatePercent =
    totalDonationRequests > 0
      ? Math.round((acceptedDonationRequests / totalDonationRequests) * 1000) / 10
      : 0;

  const potentialSurplusDetected = workflows.reduce((s, w) => s + w.detectedSurplusQuantity, 0);
  const confirmedSurplus = workflows
    .filter((w) => w.confirmedDonationQuantity > 0 && w.safetyApproved)
    .reduce((s, w) => s + w.confirmedDonationQuantity, 0);

  const evaluatedForecasts = forecasts.filter((f) => typeof f.wape === 'number');
  const averageWapePercent =
    evaluatedForecasts.length > 0
      ? Math.round(
          (evaluatedForecasts.reduce((s, f) => s + (f.wape || 0), 0) /
            evaluatedForecasts.length) *
            10
        ) / 10
      : null;
  const forecastAccuracyPercent =
    averageWapePercent !== null
      ? Math.max(0, Math.round((100 - averageWapePercent) * 10) / 10)
      : null;

  // Estimated savings:
  // 1) Excess preparation avoided from approved forecasts * avg historical unit cost (~45% of avg price)
  // 2) Redistributed meal food value recovered
  const avgPrice =
    history.length > 0
      ? history.reduce((s, h) => s + h.pricePerUnit, 0) / history.length
      : 60;
  const estimatedIngredientUnitCost = avgPrice * 0.45;
  const excessAvoidedUnits = forecasts.reduce((s, f) => s + (f.potentialExcessAvoided || 0), 0);
  const estimatedIngredientCostSavings = Math.round(
    (excessAvoidedUnits + mealsRedistributed * 0.5) * estimatedIngredientUnitCost
  );

  // Manual NGO calling/coordination takes ~18 mins per donation workflow on average
  const estimatedManualCoordinationTimeSavedMinutes = totalDonationRequests * 18;

  // Historical baseline waste rate vs current period waste rate
  const histPrepared = history.reduce((s, h) => s + h.preparedQuantity, 0);
  const histSold = history.reduce((s, h) => s + h.soldQuantity, 0);
  const baselineAverageWasteRatePercent =
    histPrepared > 0
      ? Math.round(((histPrepared - histSold) / histPrepared) * 1000) / 10
      : 0;
  const currentWasteRatePercent =
    totalPrepared > 0 ? Math.round((foodDiscarded / totalPrepared) * 1000) / 10 : 0;

  // Daily trend grouped by date
  const trendMap = new Map<
    string,
    {
      date: string;
      prepared: number;
      sold: number;
      redistributed: number;
      discarded: number;
      potentialSurplus: number;
    }
  >();

  for (const op of ops) {
    const entry = trendMap.get(op.operationDate) || {
      date: op.operationDate,
      prepared: 0,
      sold: 0,
      redistributed: 0,
      discarded: 0,
      potentialSurplus: 0,
    };
    entry.prepared += op.actualPreparedQuantity;
    entry.sold += op.soldQuantity;
    entry.redistributed += op.collectedDonationQuantity;
    entry.discarded += op.discardedQuantity;
    entry.potentialSurplus += op.detectedSurplusQuantity || 0;
    trendMap.set(op.operationDate, entry);
  }

  const dailyTrend = Array.from(trendMap.values()).sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0
  );

  const demoOps = ops.filter((o) => o.isDemo);
  const realOps = ops.filter((o) => !o.isDemo);
  const demoMealsRedistributed = completedOrCollected
    .filter((d) => d.isDemo)
    .reduce((s, d) => s + (d.collectedQuantity ?? d.quantity), 0);
  const realMealsRedistributed = completedOrCollected
    .filter((d) => !d.isDemo)
    .reduce((s, d) => s + (d.collectedQuantity ?? d.quantity), 0);

  const scopedActions = (params.agentActions || []).filter((a) => {
    if (!includeDemo && a.isDemo) return false;
    if (orgId && a.organizationId !== orgId) return false;
    const d = a.createdAt.slice(0, 10);
    return d >= startDate && d <= endDate;
  });

  const automatedActionsExecuted = scopedActions.filter((a) => a.success).length;
  const successfulPartnerAssignments = donations.filter((d) =>
    ['REQUEST_SENT', 'ACCEPTED', 'PICKUP_SCHEDULED', 'COLLECTED', 'COMPLETED'].includes(d.state)
  ).length;
  const automaticReassignments = workflows.reduce((s, w) => s + (w.retryCount || 0), 0);
  const completedWithTimestamps = donations.filter(
    (d) => d.state === 'COMPLETED' && d.completedAt && d.createdAt
  );
  const recordedAverageWorkflowCompletionMinutes =
    completedWithTimestamps.length > 0
      ? Math.round(
          (completedWithTimestamps.reduce((sum, d) => {
            const mins = Math.max(
              0,
              (Date.parse(d.completedAt!) - Date.parse(d.createdAt)) / 60000
            );
            return sum + mins;
          }, 0) /
            completedWithTimestamps.length) *
            10
        ) / 10
      : null;

  const manualStepsEliminated =
    automatedActionsExecuted + successfulPartnerAssignments * 2 + automaticReassignments * 3;

  return {
    scope: {
      startDate,
      endDate,
      category: category || 'all',
      organizationId: orgId || 'all',
      includesDemoData: includeDemo,
    },
    actualRecordedOutcomes: {
      totalPrepared,
      totalSold,
      confirmedSurplus,
      mealsRedistributed,
      foodDiscarded,
      successfulDonations,
      totalDonationRequests,
      acceptedDonationRequests,
      donationAcceptanceRatePercent,
    },
    detectionAndForecastMetrics: {
      potentialSurplusDetected,
      forecastsEvaluated: evaluatedForecasts.length,
      averageWapePercent,
      forecastAccuracyPercent,
    },
    estimatedSavings: {
      estimatedIngredientCostSavings,
      estimatedManualCoordinationTimeSavedMinutes,
      methodology:
        'Ingredient savings = (excess units avoided from forecasts + 50% recovery value of collected meals) × estimated ingredient cost (45% of avg unit price). Time saved = 18 mins per automated NGO coordination request.',
    },
    historicalBaselineComparison: {
      baselineAverageWasteRatePercent,
      currentWasteRatePercent,
      wasteReductionPoints: Math.round((baselineAverageWasteRatePercent - currentWasteRatePercent) * 10) / 10,
    },
    dailyTrend,
    demoMetricsBreakdown: {
      demoOperationsCount: demoOps.length,
      realOperationsCount: realOps.length,
      demoMealsRedistributed,
      realMealsRedistributed,
    },
    workflowEfficiencyComparison: {
      automatedActionsExecuted,
      successfulPartnerAssignments,
      automaticReassignments,
      manualStepsEliminated,
      recordedAverageWorkflowCompletionMinutes,
      mealsSuccessfullyRedistributed: mealsRedistributed,
      methodologyNote:
        'Automated actions, partner assignments, reassignments, completion duration, and redistributed meals are measured directly from stored database records; manual steps eliminated reflects recorded tool calls and automated NGO outreach cycles.',
    },
  };
}
