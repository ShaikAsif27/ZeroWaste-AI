import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Sparkles, TrendingUp } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/UiPrimitives';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../lib/api';
import type { DemandForecast, EventType, PreparationPlan } from '../../types/domain';

export function ForecastPage() {
  const { pushToast } = useToast();
  const [forecasts, setForecasts] = useState<DemandForecast[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [forecastDate, setForecastDate] = useState(new Date().toISOString().slice(0, 10));
  const [foodItem, setFoodItem] = useState('Veg Biryani Meal');
  const [eventType, setEventType] = useState<EventType>('normal');
  const [expectedAttendancePercent, setExpectedAttendancePercent] = useState('90');
  const [safetyBufferPercent, setSafetyBufferPercent] = useState('8');
  const [roundingRule, setRoundingRule] = useState<'nearest' | 'ceil' | 'floor'>('nearest');
  const [manualBaselineOverride, setManualBaselineOverride] = useState('');
  const [includeAiExplanation, setIncludeAiExplanation] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [approveQtyMap, setApproveQtyMap] = useState<Record<string, string>>({});
  const [actualSoldMap, setActualSoldMap] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ forecasts: DemandForecast[] }>('/forecasts');
      setForecasts(res.forecasts);
      const qtyInit: Record<string, string> = {};
      res.forecasts.forEach((f) => {
        qtyInit[f.id] = String(f.recommendedQuantity);
      });
      setApproveQtyMap(qtyInit);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await apiRequest<{ forecast: DemandForecast }>('/forecasts/generate', {
        method: 'POST',
        body: JSON.stringify({
          forecastDate,
          foodItem,
          eventType,
          expectedAttendancePercent: Number(expectedAttendancePercent),
          safetyBufferPercent: Number(safetyBufferPercent),
          roundingRule,
          manualBaselineOverride: manualBaselineOverride
            ? Number(manualBaselineOverride)
            : undefined,
          includeAiExplanation,
        }),
      });
      pushToast({
        type: 'success',
        title: 'Forecast Generated',
        message: `Predicted ${res.forecast.predictedDemand}, Recommended ${res.forecast.recommendedQuantity} (${res.forecast.confidenceLevel} confidence)`,
      });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Forecast failed', message: err.message });
    } finally {
      setGenerating(false);
    }
  };

  const handleApprovePlan = async (f: DemandForecast) => {
    const qty = Number(approveQtyMap[f.id] || f.recommendedQuantity);
    try {
      const res = await apiRequest<{ plan: PreparationPlan; ingredientPlan: any }>(
        '/preparation-plans',
        {
          method: 'POST',
          body: JSON.stringify({
            forecastId: f.id,
            planDate: f.forecastDate,
            foodItem: f.foodItem,
            recommendedQuantity: f.recommendedQuantity,
            approvedQuantity: qty,
            safetyBufferPercent: f.safetyBufferPercent,
            notes: `Approved from ${f.confidenceLevel} confidence forecast`,
          }),
        }
      );
      pushToast({
        type: 'success',
        title: 'Preparation Plan Approved',
        message: `${qty} portions locked. ${
          res.ingredientPlan?.shortages?.length
            ? `${res.ingredientPlan.shortages.length} ingredient shortage(s) detected.`
            : 'Ingredients sufficient.'
        }`,
      });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Approval failed', message: err.message });
    }
  };

  const handleRecordActuals = async (f: DemandForecast) => {
    const actual = Number(actualSoldMap[f.id]);
    if (!Number.isFinite(actual) || actual < 0) {
      pushToast({ type: 'error', title: 'Enter valid actual sold quantity' });
      return;
    }
    try {
      await apiRequest(`/forecasts/${f.id}/actuals`, {
        method: 'POST',
        body: JSON.stringify({ actualSoldQuantity: actual }),
      });
      pushToast({ type: 'success', title: 'Forecast error (MAE & WAPE) calculated' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Failed', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Loading demand forecasts..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0f3d2e]">AI Demand Forecasting Engine</h1>
        <p className="text-sm text-[#52665a]">
          Deterministic statistical forecasting (Day-of-Week, 14-day WMA, Trend & Attendance) with
          optional Gemini explanation.
        </p>
      </div>

      <form
        onSubmit={handleGenerate}
        className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs"
      >
        <h2 className="text-sm font-bold text-[#14241b]">Generate New Demand Forecast</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold">Forecast Date</label>
            <input
              type="date"
              required
              value={forecastDate}
              onChange={(e) => setForecastDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Food Item</label>
            <input
              required
              value={foodItem}
              onChange={(e) => setFoodItem(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Calendar / Event Status</label>
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value as EventType)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            >
              <option value="normal">Normal Working Day</option>
              <option value="weekend">Weekend</option>
              <option value="exam">Examination Period</option>
              <option value="holiday">Holiday</option>
              <option value="college_event">College Event</option>
              <option value="special_event">Special Event</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold">Expected Attendance (%)</label>
            <input
              type="number"
              min={10}
              max={250}
              value={expectedAttendancePercent}
              onChange={(e) => setExpectedAttendancePercent(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Safety Buffer (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              value={safetyBufferPercent}
              onChange={(e) => setSafetyBufferPercent(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Rounding Rule</label>
            <select
              value={roundingRule}
              onChange={(e) => setRoundingRule(e.target.value as any)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            >
              <option value="nearest">Nearest Integer</option>
              <option value="ceil">Round Up</option>
              <option value="floor">Round Down</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold">
              Manual Baseline Override (if low history)
            </label>
            <input
              type="number"
              min={0}
              value={manualBaselineOverride}
              onChange={(e) => setManualBaselineOverride(e.target.value)}
              placeholder="Optional"
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-end pb-2 sm:col-span-2">
            <label className="inline-flex items-center gap-2 text-xs text-[#52665a]">
              <input
                type="checkbox"
                checked={includeAiExplanation}
                onChange={(e) => setIncludeAiExplanation(e.target.checked)}
              />
              Generate plain-language explanation (cached / Gemini or deterministic fallback)
            </label>
          </div>
        </div>
        <button
          type="submit"
          disabled={generating}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#0f3d2e] px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
        >
          <TrendingUp className="h-4 w-4" />
          {generating ? 'Calculating...' : 'Generate Forecast'}
        </button>
      </form>

      {forecasts.length === 0 ? (
        <EmptyState
          title="No demand forecasts generated yet"
          description="Use the form above to generate a statistical forecast from your historical sales."
        />
      ) : (
        <div className="space-y-4">
          {forecasts.map((f) => (
            <div
              key={f.id}
              className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-[#14241b]">
                      {f.foodItem} — {f.forecastDate} ({f.dayOfWeek})
                    </h3>
                    <StatusBadge
                      status={f.confidenceLevel}
                      label={`${f.confidenceLevel} confidence (${f.confidenceScore}%)`}
                    />
                  </div>
                  <p className="mt-1 text-xs text-[#52665a]">
                    Based on {f.historicalSampleCount} historical sample(s) • Generated{' '}
                    {new Date(f.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-[#faf9f6] p-3">
                  <div className="text-xs text-[#52665a]">Expected Demand</div>
                  <div className="text-xl font-bold text-[#14241b]">{f.predictedDemand}</div>
                </div>
                <div className="rounded-xl bg-emerald-50 p-3">
                  <div className="text-xs text-emerald-800">
                    Recommended (+{f.safetyBufferPercent}%)
                  </div>
                  <div className="text-xl font-bold text-emerald-950">
                    {f.recommendedQuantity}
                  </div>
                </div>
                <div className="rounded-xl bg-[#faf9f6] p-3">
                  <div className="text-xs text-[#52665a]">Previous Avg Prep</div>
                  <div className="text-xl font-bold text-[#14241b]">
                    {f.previousAveragePreparation}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50 p-3">
                  <div className="text-xs text-amber-800">Excess Prep Avoided</div>
                  <div className="text-xl font-bold text-amber-900">
                    {f.potentialExcessAvoided}
                  </div>
                </div>
              </div>

              {f.aiExplanation && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 text-sm text-[#14241b]">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                    <Sparkles className="h-3.5 w-3.5" /> Explanation ({f.aiExplanationSource})
                  </div>
                  <p className="mt-1">{f.aiExplanation}</p>
                </div>
              )}

              <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-[#52665a]">
                {f.factors.map((fac, idx) => (
                  <li key={idx}>{fac}</li>
                ))}
              </ul>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-stone-100 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs font-semibold">Approve Quantity:</label>
                  <input
                    type="number"
                    min={1}
                    value={approveQtyMap[f.id] ?? f.recommendedQuantity}
                    onChange={(e) =>
                      setApproveQtyMap((prev) => ({ ...prev, [f.id]: e.target.value }))
                    }
                    className="w-24 rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                  />
                  <button
                    onClick={() => handleApprovePlan(f)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f3d2e] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve Preparation Plan
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {typeof f.wape === 'number' ? (
                    <span className="rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-medium text-[#14241b]">
                      Actual Sold: {f.actualSoldQuantity} • MAE: {f.mae} • WAPE: {f.wape}%
                    </span>
                  ) : (
                    <>
                      <input
                        type="number"
                        min={0}
                        placeholder="Actual sold"
                        value={actualSoldMap[f.id] ?? ''}
                        onChange={(e) =>
                          setActualSoldMap((prev) => ({ ...prev, [f.id]: e.target.value }))
                        }
                        className="w-28 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
                      />
                      <button
                        onClick={() => handleRecordActuals(f)}
                        className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-50"
                      >
                        Record Actuals
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PreparationPlansPage() {
  const { pushToast } = useToast();
  const [plans, setPlans] = useState<PreparationPlan[]>([]);
  const [reqPreview, setReqPreview] = useState<{ planId: string; data: any } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ plans: PreparationPlan[] }>('/preparation-plans');
      setPlans(res.plans);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCalculateIngredients = async (plan: PreparationPlan) => {
    try {
      const res = await apiRequest<{ plan: any }>('/inventory/requirements', {
        method: 'POST',
        body: JSON.stringify({
          foodItemName: plan.foodItem,
          plannedServings: plan.approvedQuantity,
        }),
      });
      setReqPreview({ planId: plan.id, data: res.plan });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Calculation error', message: err.message });
    }
  };

  const handleApprovePurchase = async (planId: string) => {
    try {
      const res = await apiRequest<{ message: string }>(
        `/preparation-plans/${planId}/approve-purchase`,
        { method: 'POST' }
      );
      pushToast({ type: 'success', title: 'Purchase Plan Logged', message: res.message });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Loading preparation plans..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0f3d2e]">Approved Preparation Plans</h1>
        <p className="text-sm text-[#52665a]">
          Review approved kitchen quantities and compute ingredient requirements & shortages.
        </p>
      </div>

      {plans.length === 0 ? (
        <EmptyState
          title="No preparation plans approved yet"
          description="Generate a demand forecast and click 'Approve Preparation Plan' to schedule kitchen production."
        />
      ) : (
        <div className="space-y-4">
          {plans.map((p) => (
            <div key={p.id} className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-[#14241b]">
                      {p.foodItem} • {p.planDate}
                    </h3>
                    <StatusBadge status="approved" />
                  </div>
                  <p className="mt-1 text-xs text-[#52665a]">
                    Recommended: {p.recommendedQuantity} • Approved:{' '}
                    <strong>{p.approvedQuantity}</strong> portions • Buffer: +{p.safetyBufferPercent}%
                  </p>
                </div>
                <button
                  onClick={() => handleCalculateIngredients(p)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <ClipboardCheck className="h-4 w-4" /> Calculate Ingredient Requirements
                </button>
              </div>

              {reqPreview?.planId === p.id && (
                <div className="mt-4 rounded-xl border border-stone-200 bg-[#faf9f6] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#0f3d2e]">
                      Ingredient Breakdown for {reqPreview.data.plannedServings} servings
                    </div>
                    <div className="text-xs font-semibold text-amber-800">
                      Estimated Purchasing Cost: ₹{reqPreview.data.totalEstimatedPurchaseCost}
                    </div>
                  </div>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-stone-200 text-[#52665a]">
                          <th className="py-1.5 pr-3">Ingredient</th>
                          <th className="py-1.5 pr-3">Required</th>
                          <th className="py-1.5 pr-3">Available</th>
                          <th className="py-1.5 pr-3">Shortage</th>
                          <th className="py-1.5 pr-3">Expiring Soon</th>
                          <th className="py-1.5">Est. Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reqPreview.data.requirements.map((reqItem: any) => (
                          <tr key={reqItem.ingredientName} className="border-b border-stone-100">
                            <td className="py-2 pr-3 font-medium">{reqItem.ingredientName}</td>
                            <td className="py-2 pr-3">
                              {reqItem.requiredQuantity} {reqItem.unit}
                            </td>
                            <td className="py-2 pr-3">
                              {reqItem.availableQuantity} {reqItem.unit}
                            </td>
                            <td
                              className={`py-2 pr-3 font-bold ${
                                reqItem.shortageQuantity > 0 ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {reqItem.shortageQuantity} {reqItem.unit}
                            </td>
                            <td className="py-2 pr-3">
                              {reqItem.nearingExpiryAvailable} {reqItem.unit}
                            </td>
                            <td className="py-2">₹{reqItem.estimatedPurchaseCost}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {reqPreview.data.shortages.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-3">
                      <span className="text-xs text-[#52665a]">
                        Approving logs an internal purchase plan (no external supplier order is
                        placed).
                      </span>
                      <button
                        onClick={() => handleApprovePurchase(p.id)}
                        className="rounded-lg bg-[#0f3d2e] px-3.5 py-1.5 text-xs font-semibold text-white"
                      >
                        Approve Purchase Recommendation
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
