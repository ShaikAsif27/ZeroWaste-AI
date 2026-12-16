import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  HeartHandshake,
  Package,
  Sparkles,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import { ErrorState, KpiCard, LoadingState, StatusBadge } from '../../components/UiPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../lib/api';
import type { DailyOperation, DemandForecast, DonationRequest, SurplusWorkflow } from '../../types/domain';

export function ProviderOverview() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<{
    operations: DailyOperation[];
    forecasts: DemandForecast[];
    surplus: SurplusWorkflow[];
    donations: DonationRequest[];
    lowStockCount: number;
    expiringCount: number;
    impact: any;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [opRes, fcRes, swRes, donRes, invRes, impRes] = await Promise.all([
        apiRequest<{ operations: DailyOperation[] }>('/daily-operations'),
        apiRequest<{ forecasts: DemandForecast[] }>('/forecasts'),
        apiRequest<{ workflows: SurplusWorkflow[] }>('/surplus-workflows'),
        apiRequest<{ donations: DonationRequest[] }>('/donations'),
        apiRequest<{ alerts: { lowStock: any[]; expiringSoon: any[] } }>('/inventory'),
        apiRequest<{ report: any }>('/analytics/impact'),
      ]);
      setData({
        operations: opRes.operations,
        forecasts: fcRes.forecasts,
        surplus: swRes.workflows,
        donations: donRes.donations,
        lowStockCount: invRes.alerts.lowStock.length,
        expiringCount: invRes.alerts.expiringSoon.length,
        impact: impRes.report,
      });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRunAgentQuick = async () => {
    try {
      const res = await apiRequest<{ workflow: { state: string; executionMode: string } }>(
        '/agent/run',
        {
          method: 'POST',
          body: JSON.stringify({
            objective:
              "Analyse today's food operations, identify potential surplus and prepare a redistribution plan.",
          }),
        }
      );
      pushToast({
        type: 'success',
        title: 'AI Agent Executed',
        message: `State: ${res.workflow.state} (${res.workflow.executionMode.replace(/_/g, ' ')})`,
      });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Agent failed', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Loading kitchen operations overview..." />;
  if (error || !data) return <ErrorState message={error || 'Failed to load'} onRetry={load} />;

  const outcomes = data.impact.actualRecordedOutcomes;
  const openOps = data.operations.filter((o) => o.sessionState === 'open');
  const activeSurplus = data.surplus.filter(
    (s) => !['COMPLETED', 'EXPIRED', 'CANCELLED'].includes(s.state)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0f3d2e]">Kitchen Operations Overview</h1>
          <p className="text-sm text-[#52665a]">
            Prevent food waste before preparation and coordinate verified surplus donations.
          </p>
        </div>
        <button
          onClick={handleRunAgentQuick}
          className="inline-flex items-center gap-2 rounded-xl bg-[#0f3d2e] px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
        >
          <Bot className="h-4 w-4 text-emerald-300" />
          Run Surplus & Redistribution Agent
        </button>
      </div>

      {user?.isDemo && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="flex items-center gap-2 font-bold">
            <Sparkles className="h-4 w-4 text-amber-700" /> Guided Demonstration Workspace Active
          </div>
          <p className="mt-1 text-xs text-amber-900">
            75 days of historical sales, recipes, low-stock & expiring inventory, and today&apos;s
            operation (210 prepared, 165 sold, 15 expected remaining = 30 surplus meals) are
            seeded. Follow: Demand Forecast → Preparation Plan → Daily Operations → Surplus &
            Safety → Donations → Switch to NGO A (reject) → NGO B (accept & collect).
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Meals Prepared (Period)"
          value={outcomes.totalPrepared}
          subtext={`${outcomes.totalSold} sold • ${outcomes.foodDiscarded} discarded`}
          icon={<Utensils className="h-5 w-5" />}
          accent="forest"
        />
        <KpiCard
          label="Meals Redistributed"
          value={outcomes.mealsRedistributed}
          subtext={`${outcomes.successfulDonations} completed donation(s)`}
          icon={<HeartHandshake className="h-5 w-5" />}
          accent="emerald"
        />
        <KpiCard
          label="Inventory Alerts"
          value={data.lowStockCount + data.expiringCount}
          subtext={`${data.lowStockCount} low-stock • ${data.expiringCount} expiring soon`}
          icon={<Package className="h-5 w-5" />}
          accent={data.lowStockCount + data.expiringCount > 0 ? 'amber' : 'emerald'}
        />
        <KpiCard
          label="Active Surplus Workflows"
          value={activeSurplus.length}
          subtext={`${data.impact.detectionAndForecastMetrics.potentialSurplusDetected} total surplus detected`}
          icon={<TrendingUp className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#14241b]">Today&apos;s Active Production</h2>
            <Link
              to="/provider/operations"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              Manage <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {openOps.length === 0 ? (
            <p className="mt-4 text-sm text-[#52665a]">No open production sessions.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {openOps.slice(0, 4).map((op) => (
                <div
                  key={op.id}
                  className="flex items-center justify-between rounded-xl border border-stone-200 bg-[#faf9f6] p-3.5"
                >
                  <div>
                    <div className="font-semibold text-[#14241b]">{op.foodItem}</div>
                    <div className="text-xs text-[#52665a]">
                      Prepared: {op.actualPreparedQuantity} • Sold: {op.soldQuantity} • Reserved:{' '}
                      {op.reservedDonationQuantity}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-amber-700">
                      {op.detectedSurplusQuantity ?? 0} surplus
                    </div>
                    <div className="text-[11px] text-[#52665a]">{op.operationDate}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#14241b]">Surplus & Redistribution Queue</h2>
            <Link
              to="/provider/surplus"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              Review <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {activeSurplus.length === 0 ? (
            <p className="mt-4 text-sm text-[#52665a]">
              No pending surplus workflows. Evaluate daily operations or run the AI agent.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {activeSurplus.slice(0, 4).map((wf) => (
                <div
                  key={wf.id}
                  className="flex items-center justify-between rounded-xl border border-stone-200 bg-[#faf9f6] p-3.5"
                >
                  <div>
                    <div className="font-semibold text-[#14241b]">
                      {wf.foodItem} ({wf.detectedSurplusQuantity} detected)
                    </div>
                    <div className="text-xs text-[#52665a]">
                      {wf.recommendedNgo
                        ? `Partner: ${wf.recommendedNgo.ngoName} (~${wf.recommendedNgo.distanceKm} km)`
                        : 'Pending safety check & partner match'}
                    </div>
                  </div>
                  <StatusBadge status={wf.state} />
                </div>
              ))}
            </div>
          )}
          {(data.lowStockCount > 0 || data.expiringCount > 0) && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {data.lowStockCount} ingredient(s) below minimum stock and {data.expiringCount}{' '}
                batch(es) expiring within 3 days.{' '}
                <Link to="/provider/inventory" className="font-semibold underline">
                  Inspect Inventory
                </Link>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
