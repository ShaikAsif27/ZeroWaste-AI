import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HeartHandshake,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/UiPrimitives';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../lib/api';
import type {
  DailyOperation,
  DonationRequest,
  FoodCategory,
  PreparationPlan,
  SurplusWorkflow,
} from '../../types/domain';

export function DailyOperationsPage() {
  const { pushToast } = useToast();
  const [operations, setOperations] = useState<DailyOperation[]>([]);
  const [plans, setPlans] = useState<PreparationPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [foodItem, setFoodItem] = useState('Veg Biryani Meal');
  const [category, setCategory] = useState<FoodCategory>('cooked_meals');
  const [plannedQuantity, setPlannedQuantity] = useState('210');
  const [actualPreparedQuantity, setActualPreparedQuantity] = useState('210');
  const [expectedRemainingDemand, setExpectedRemainingDemand] = useState('15');

  const [saleQtyMap, setSaleQtyMap] = useState<Record<string, string>>({});
  const [remDemandMap, setRemDemandMap] = useState<Record<string, string>>({});
  const [discardQtyMap, setDiscardQtyMap] = useState<Record<string, string>>({});
  const [adjustTarget, setAdjustTarget] = useState<DailyOperation | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('0');
  const [adjustReason, setAdjustReason] = useState('Batch recount verification');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [opRes, planRes] = await Promise.all([
        apiRequest<{ operations: DailyOperation[] }>('/daily-operations'),
        apiRequest<{ plans: PreparationPlan[] }>('/preparation-plans'),
      ]);
      setOperations(opRes.operations);
      setPlans(planRes.plans);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/daily-operations', {
        method: 'POST',
        body: JSON.stringify({
          operationDate: new Date().toISOString().slice(0, 10),
          foodItem,
          category,
          plannedQuantity: Number(plannedQuantity),
          actualPreparedQuantity: Number(actualPreparedQuantity),
          expectedRemainingDemand: expectedRemainingDemand
            ? Number(expectedRemainingDemand)
            : undefined,
        }),
      });
      pushToast({ type: 'success', title: 'Daily production session started' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  const handleRecordSale = async (op: DailyOperation) => {
    const qty = Number(saleQtyMap[op.id] || 10);
    const remOverride = remDemandMap[op.id] ? Number(remDemandMap[op.id]) : undefined;
    try {
      const res = await apiRequest<{ surplusEvaluation: { potentialSurplus: number } }>(
        `/daily-operations/${op.id}/sales`,
        {
          method: 'POST',
          body: JSON.stringify({
            quantity: qty,
            unitPrice: 85,
            expectedRemainingDemandOverride: remOverride,
          }),
        }
      );
      pushToast({
        type: 'success',
        title: `Recorded ${qty} sold`,
        message: `Updated potential surplus: ${res.surplusEvaluation.potentialSurplus}`,
      });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Sale blocked', message: err.message });
    }
  };

  const handleEvaluateSurplus = async (op: DailyOperation) => {
    const remOverride = remDemandMap[op.id] ? Number(remDemandMap[op.id]) : undefined;
    try {
      const res = await apiRequest<{ surplusEvaluation: { potentialSurplus: number } }>(
        `/daily-operations/${op.id}/evaluate-surplus`,
        {
          method: 'POST',
          body: JSON.stringify({ expectedRemainingDemand: remOverride }),
        }
      );
      pushToast({
        type: 'info',
        title: `Potential Surplus: ${res.surplusEvaluation.potentialSurplus}`,
      });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  const handleCreateSurplusWorkflow = async (op: DailyOperation) => {
    const qty = op.detectedSurplusQuantity || 0;
    if (qty <= 0) {
      pushToast({ type: 'error', title: 'No positive surplus detected to redistribute' });
      return;
    }
    try {
      await apiRequest('/surplus-workflows', {
        method: 'POST',
        body: JSON.stringify({
          dailyOperationId: op.id,
          detectedSurplusQuantity: qty,
        }),
      });
      pushToast({
        type: 'success',
        title: 'Surplus Workflow Created',
        message: 'Proceed to Surplus Detection & Food Safety Review.',
      });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  const handleDiscard = async (op: DailyOperation) => {
    const qty = Number(discardQtyMap[op.id] || 0);
    if (qty <= 0) return;
    try {
      await apiRequest(`/daily-operations/${op.id}/discard`, {
        method: 'POST',
        body: JSON.stringify({ quantity: qty, reason: 'Failed quality/safety check' }),
      });
      pushToast({ type: 'info', title: `Recorded ${qty} discarded` });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Discard failed', message: err.message });
    }
  };

  const handleCloseSession = async (opId: string) => {
    try {
      await apiRequest(`/daily-operations/${opId}/close`, { method: 'POST' });
      pushToast({ type: 'success', title: 'Production session closed' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Loading daily kitchen operations..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0f3d2e]">Daily Production & Sales Operations</h1>
        <p className="text-sm text-[#52665a]">
          Record prepared batches, log sales transactions, monitor remaining food, and detect
          potential surplus.
        </p>
      </div>

      <form
        onSubmit={handleStartSession}
        className="rounded-2xl border border-stone-200 bg-white p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#14241b]">Start Daily Production Session</h2>
          {plans.length > 0 && (
            <select
              onChange={(e) => {
                const plan = plans.find((p) => p.id === e.target.value);
                if (plan) {
                  setFoodItem(plan.foodItem);
                  setPlannedQuantity(String(plan.approvedQuantity));
                  setActualPreparedQuantity(String(plan.approvedQuantity));
                }
              }}
              className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs"
              defaultValue=""
            >
              <option value="" disabled>
                Load from Approved Plan...
              </option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.planDate} — {p.foodItem} ({p.approvedQuantity})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            required
            value={foodItem}
            onChange={(e) => setFoodItem(e.target.value)}
            placeholder="Food Item"
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as FoodCategory)}
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          >
            <option value="cooked_meals">Cooked Meals</option>
            <option value="bakery">Bakery</option>
            <option value="produce">Produce</option>
            <option value="packaged_food">Packaged Food</option>
            <option value="dairy">Dairy</option>
            <option value="beverages">Beverages</option>
          </select>
          <input
            type="number"
            min={0}
            required
            value={plannedQuantity}
            onChange={(e) => setPlannedQuantity(e.target.value)}
            placeholder="Planned Qty"
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            min={1}
            required
            value={actualPreparedQuantity}
            onChange={(e) => setActualPreparedQuantity(e.target.value)}
            placeholder="Prepared Qty"
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            min={0}
            value={expectedRemainingDemand}
            onChange={(e) => setExpectedRemainingDemand(e.target.value)}
            placeholder="Est. Remaining Demand"
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0f3d2e] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
        >
          <Plus className="h-4 w-4" /> Start Production Session
        </button>
      </form>

      {operations.length === 0 ? (
        <EmptyState
          title="No daily operations recorded"
          description="Start a production session above to begin tracking sales and surplus."
        />
      ) : (
        <div className="space-y-4">
          {operations.map((op) => (
            <div key={op.id} className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-[#14241b]">
                      {op.foodItem} — {op.operationDate}
                    </h3>
                    <StatusBadge status={op.sessionState} />
                  </div>
                  <p className="text-xs text-[#52665a]">
                    Hours: {op.openingTime}–{op.closingTime} • Category: {op.category}
                  </p>
                </div>
                {op.sessionState === 'open' && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setAdjustTarget(op);
                        setAdjustDelta('0');
                      }}
                      className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-50"
                    >
                      Adjust Qty
                    </button>
                    <button
                      onClick={() => handleCloseSession(op.id)}
                      className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-50"
                    >
                      Close Session
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-xl bg-[#faf9f6] p-3">
                  <div className="text-[11px] text-[#52665a]">Prepared</div>
                  <div className="text-lg font-bold">{op.actualPreparedQuantity}</div>
                </div>
                <div className="rounded-xl bg-[#faf9f6] p-3">
                  <div className="text-[11px] text-[#52665a]">Sold</div>
                  <div className="text-lg font-bold text-emerald-700">{op.soldQuantity}</div>
                </div>
                <div className="rounded-xl bg-[#faf9f6] p-3">
                  <div className="text-[11px] text-[#52665a]">Reserved Donation</div>
                  <div className="text-lg font-bold">{op.reservedDonationQuantity}</div>
                </div>
                <div className="rounded-xl bg-[#faf9f6] p-3">
                  <div className="text-[11px] text-[#52665a]">Collected</div>
                  <div className="text-lg font-bold text-teal-700">
                    {op.collectedDonationQuantity}
                  </div>
                </div>
                <div className="rounded-xl bg-[#faf9f6] p-3">
                  <div className="text-[11px] text-[#52665a]">Discarded</div>
                  <div className="text-lg font-bold text-rose-700">{op.discardedQuantity}</div>
                </div>
                <div className="rounded-xl bg-amber-50 p-3">
                  <div className="text-[11px] text-amber-800">Potential Surplus</div>
                  <div className="text-lg font-bold text-amber-900">
                    {op.detectedSurplusQuantity ?? 0}
                  </div>
                  <div className="text-[10px] text-amber-800">
                    Est. rem demand: {op.expectedRemainingDemand ?? 0}
                  </div>
                </div>
              </div>

              {op.sessionState === 'open' && (
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-stone-100 pt-4 text-xs">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      placeholder="Sell qty"
                      value={saleQtyMap[op.id] ?? '10'}
                      onChange={(e) =>
                        setSaleQtyMap((prev) => ({ ...prev, [op.id]: e.target.value }))
                      }
                      className="w-20 rounded-lg border border-stone-300 px-2 py-1.5"
                    />
                    <button
                      onClick={() => handleRecordSale(op)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                    >
                      Record Sale
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      placeholder="Est. rem demand"
                      value={remDemandMap[op.id] ?? String(op.expectedRemainingDemand ?? '')}
                      onChange={(e) =>
                        setRemDemandMap((prev) => ({ ...prev, [op.id]: e.target.value }))
                      }
                      className="w-28 rounded-lg border border-stone-300 px-2 py-1.5"
                    />
                    <button
                      onClick={() => handleEvaluateSurplus(op)}
                      className="rounded-lg border border-stone-300 px-3 py-1.5 font-medium hover:bg-stone-50"
                    >
                      Evaluate Surplus
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      placeholder="Discard qty"
                      value={discardQtyMap[op.id] ?? ''}
                      onChange={(e) =>
                        setDiscardQtyMap((prev) => ({ ...prev, [op.id]: e.target.value }))
                      }
                      className="w-24 rounded-lg border border-stone-300 px-2 py-1.5"
                    />
                    <button
                      onClick={() => handleDiscard(op)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Discard
                    </button>
                  </div>

                  {(op.detectedSurplusQuantity || 0) > 0 && (
                    <button
                      onClick={() => handleCreateSurplusWorkflow(op)}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-[#0f3d2e] px-4 py-2 font-semibold text-white hover:bg-emerald-900"
                    >
                      <HeartHandshake className="h-4 w-4" /> Initiate Redistribution Workflow
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiRequest(`/daily-operations/${adjustTarget.id}/adjust`, {
                  method: 'POST',
                  body: JSON.stringify({
                    deltaPrepared: Number(adjustDelta),
                    reason: adjustReason,
                  }),
                });
                pushToast({ type: 'success', title: 'Prepared quantity adjusted with audit log' });
                setAdjustTarget(null);
                await load();
              } catch (err: any) {
                pushToast({ type: 'error', title: 'Adjustment rejected', message: err.message });
              }
            }}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl space-y-3"
          >
            <h3 className="text-lg font-bold text-[#14241b]">
              Adjust Prepared Qty: {adjustTarget.foodItem}
            </h3>
            <p className="text-xs text-[#52665a]">
              Current prepared: {adjustTarget.actualPreparedQuantity}. Enter positive or negative
              delta.
            </p>
            <div>
              <label className="block text-xs font-semibold">Delta Quantity (+ / -)</label>
              <input
                type="number"
                required
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Audit Reason</label>
              <input
                required
                minLength={3}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0f3d2e] px-4 py-2 text-xs font-semibold text-white"
              >
                Apply Adjustment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function toLocalDateTimeValue(d: Date): string {
  const tzOffsetMs = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

export function SurplusAndSafetyPage() {
  const { pushToast } = useToast();
  const [workflows, setWorkflows] = useState<SurplusWorkflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Safety form per active workflow
  const [activeWf, setActiveWf] = useState<SurplusWorkflow | null>(null);
  const [foodName, setFoodName] = useState('');
  const [prepTime, setPrepTime] = useState(() =>
    toLocalDateTimeValue(new Date(Date.now() - 45 * 60 * 1000))
  );
  const [quantity, setQuantity] = useState('30');
  const [storageConditions, setStorageConditions] = useState<
    'hot_holding_above_60c' | 'chilled_below_5c' | 'ambient_sealed' | 'unsafe_uncontrolled'
  >('hot_holding_above_60c');
  const [temperatureCelsius, setTemperatureCelsius] = useState('66');
  const [packagingCondition, setPackagingCondition] = useState<
    'sealed_food_grade' | 'covered_clean' | 'damaged_or_exposed'
  >('sealed_food_grade');
  const [allergensText, setAllergensText] = useState('Dairy, Cashews');
  const [previouslyServed, setPreviouslyServed] = useState(false);
  const [deadline, setDeadline] = useState(() =>
    toLocalDateTimeValue(new Date(Date.now() + 3 * 3600 * 1000))
  );
  const [staffName, setStaffName] = useState('Chef Ramesh');
  const [staffConfirmed, setStaffConfirmed] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ workflows: SurplusWorkflow[] }>('/surplus-workflows');
      setWorkflows(res.workflows);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openSafetyModal = (wf: SurplusWorkflow) => {
    setActiveWf(wf);
    setFoodName(wf.foodItem);
    setQuantity(String(wf.detectedSurplusQuantity));
  };

  const handleSubmitSafety = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWf) return;
    try {
      const res = await apiRequest<{ declaration: { passed: boolean; failureReasons: string[] } }>(
        `/surplus-workflows/${activeWf.id}/safety-declaration`,
        {
          method: 'POST',
          body: JSON.stringify({
            foodName,
            preparationTime: new Date(prepTime).toISOString(),
            quantity: Number(quantity),
            storageConditions,
            temperatureCelsius: temperatureCelsius ? Number(temperatureCelsius) : undefined,
            packagingCondition,
            allergens: allergensText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            previouslyServed,
            safeCollectionDeadline: new Date(deadline).toISOString(),
            responsibleStaffName: staffName,
            responsibleStaffConfirmed: staffConfirmed,
          }),
        }
      );
      if (res.declaration.passed) {
        pushToast({
          type: 'success',
          title: 'Food Safety Passed',
          message: 'Review recommended NGO and click Approve & Send Donation.',
        });
      } else {
        pushToast({
          type: 'error',
          title: 'Donation Blocked by Food Safety Rules',
          message: res.declaration.failureReasons.join(' '),
        });
      }
      setActiveWf(null);
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Safety submission error', message: err.message });
    }
  };

  const handleApproveDonation = async (wf: SurplusWorkflow, selectedNgoId?: string) => {
    try {
      const res = await apiRequest<{ donationRequest: DonationRequest }>(
        `/surplus-workflows/${wf.id}/approve-donation`,
        {
          method: 'POST',
          body: JSON.stringify({
            confirmedQuantity: wf.confirmedDonationQuantity || wf.detectedSurplusQuantity,
            selectedNgoId: selectedNgoId || wf.recommendedNgo?.ngoId,
          }),
        }
      );
      pushToast({
        type: 'success',
        title: 'Donation Approved & Dispatched',
        message: `Sent to ${res.donationRequest.ngoName}`,
      });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Approval failed', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Loading surplus workflows..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0f3d2e]">
          Surplus Detection, Food Safety & NGO Approval
        </h1>
        <p className="text-sm text-[#52665a]">
          Mandatory food safety verification and explicit manager approval before any NGO request
          is sent.
        </p>
      </div>

      {workflows.length === 0 ? (
        <EmptyState
          title="No surplus workflows"
          description="Evaluate surplus on Daily Operations or run the AI Agent to create a surplus workflow."
        />
      ) : (
        <div className="space-y-4">
          {workflows.map((wf) => (
            <div key={wf.id} className="rounded-2xl border border-stone-200 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-[#14241b]">{wf.foodItem}</h3>
                    <StatusBadge status={wf.state} />
                  </div>
                  <p className="mt-1 text-xs text-[#52665a]">
                    Detected: {wf.detectedSurplusQuantity} • Confirmed Donation:{' '}
                    <strong>{wf.confirmedDonationQuantity}</strong> • Deadline:{' '}
                    {new Date(wf.safeCollectionDeadline).toLocaleString()}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(wf.state === 'AWAITING_SAFETY_REVIEW' ||
                    wf.state === 'DETECTED' ||
                    wf.state === 'FAILED') && (
                    <button
                      onClick={() => openSafetyModal(wf)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <ShieldCheck className="h-4 w-4" /> Complete Food Safety Declaration
                    </button>
                  )}
                  {!['COMPLETED', 'EXPIRED', 'CANCELLED'].includes(wf.state) && (
                    <button
                      onClick={async () => {
                        try {
                          await apiRequest(`/surplus-workflows/${wf.id}/close`, {
                            method: 'POST',
                            body: JSON.stringify({ reason: 'Closed safely by manager.' }),
                          });
                          pushToast({ type: 'info', title: 'Workflow closed safely' });
                          await load();
                        } catch (err: any) {
                          pushToast({ type: 'error', title: 'Close failed', message: err.message });
                        }
                      }}
                      className="rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium hover:bg-stone-50"
                    >
                      Close Safely
                    </button>
                  )}
                </div>
              </div>

              {wf.safetyBlockReason && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <strong>Safety Gate Blocked:</strong> {wf.safetyBlockReason}
                  </div>
                </div>
              )}

              {wf.exceptionReason && !wf.safetyBlockReason && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  {wf.exceptionReason}
                </div>
              )}

              {wf.safetyApproved && wf.state === 'AWAITING_MANAGER_APPROVAL' && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                    Matched Verified NGO Partner (Ready for Manager Approval)
                  </div>
                  {wf.recommendedNgo ? (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
                      <div className="text-sm">
                        <div className="font-bold text-[#14241b]">
                          {wf.recommendedNgo.ngoName} (Score: {wf.recommendedNgo.score}/100)
                        </div>
                        <div className="text-xs text-[#52665a]">
                          Approx. straight-line distance: {wf.recommendedNgo.distanceKm} km •
                          Available capacity: {wf.recommendedNgo.availableCapacity}
                        </div>
                        <ul className="mt-1 list-disc pl-4 text-xs text-[#52665a]">
                          {wf.recommendedNgo.reasons.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                      <button
                        onClick={() => handleApproveDonation(wf)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f3d2e] px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Approve & Dispatch to{' '}
                        {wf.recommendedNgo.ngoName}
                      </button>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-rose-700">
                      No eligible verified NGO matched automatically.
                    </p>
                  )}

                  {wf.alternativeNgos.length > 0 && (
                    <div className="mt-3 border-t border-emerald-200/70 pt-3">
                      <div className="text-xs font-semibold text-[#52665a]">
                        Alternative Verified NGOs:
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {wf.alternativeNgos.map((alt) => (
                          <button
                            key={alt.ngoId}
                            onClick={() => handleApproveDonation(wf, alt.ngoId)}
                            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-stone-50"
                          >
                            {alt.ngoName} (Score {alt.score}, ~{alt.distanceKm} km)
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Safety Declaration Modal */}
      {activeWf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitSafety}
            className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 shadow-xl"
          >
            <h3 className="text-lg font-bold text-[#0f3d2e]">Mandatory Food Safety Declaration</h3>
            <p className="mt-1 text-xs text-[#52665a]">
              AI never certifies food safety. Verify actual conditions before donation approval.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Food Name</label>
                <input
                  required
                  value={foodName}
                  onChange={(e) => setFoodName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Confirmed Quantity</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Preparation Time</label>
                <input
                  type="datetime-local"
                  required
                  value={prepTime}
                  onChange={(e) => setPrepTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Safe Collection Deadline</label>
                <input
                  type="datetime-local"
                  required
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Storage Condition</label>
                <select
                  value={storageConditions}
                  onChange={(e) => setStorageConditions(e.target.value as any)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                >
                  <option value="hot_holding_above_60c">Hot Holding (≥ 60°C)</option>
                  <option value="chilled_below_5c">Chilled (≤ 5°C)</option>
                  <option value="ambient_sealed">Ambient Sealed (Dry/Bakery)</option>
                  <option value="unsafe_uncontrolled">Unsafe / Uncontrolled</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold">Temperature (°C)</label>
                <input
                  type="number"
                  step="0.1"
                  value={temperatureCelsius}
                  onChange={(e) => setTemperatureCelsius(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Packaging Condition</label>
                <select
                  value={packagingCondition}
                  onChange={(e) => setPackagingCondition(e.target.value as any)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                >
                  <option value="sealed_food_grade">Sealed Food-Grade</option>
                  <option value="covered_clean">Covered & Clean</option>
                  <option value="damaged_or_exposed">Damaged or Exposed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold">Allergens (comma-separated)</label>
                <input
                  value={allergensText}
                  onChange={(e) => setAllergensText(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Responsible Staff Name</label>
                <input
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex flex-col justify-center gap-2 pt-3 text-xs">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={previouslyServed}
                    onChange={(e) => setPreviouslyServed(e.target.checked)}
                  />
                  Previously served to customers?
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-emerald-900">
                  <input
                    type="checkbox"
                    checked={staffConfirmed}
                    onChange={(e) => setStaffConfirmed(e.target.checked)}
                  />
                  Staff confirms food is safe
                </label>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveWf(null)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0f3d2e] px-4 py-2 text-xs font-semibold text-white"
              >
                Submit Safety Declaration
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function ProviderDonationsPage() {
  const { pushToast } = useToast();
  const [donations, setDonations] = useState<DonationRequest[]>([]);
  const [eventsMap, setEventsMap] = useState<Record<string, any[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ donations: DonationRequest[] }>('/donations');
      setDonations(res.donations);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadEvents = async (id: string) => {
    const res = await apiRequest<{ events: any[] }>(`/donations/${id}/events`);
    setEventsMap((prev) => ({ ...prev, [id]: res.events }));
  };

  const handleCheckTimeouts = async () => {
    try {
      const res = await apiRequest<{ checked: number; processed: number }>(
        '/donations/check-expirations',
        { method: 'POST' }
      );
      pushToast({
        type: 'info',
        title: 'Expiration Check Complete',
        message: `Checked ${res.checked}, processed ${res.processed} timed-out request(s).`,
      });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  const handleConfirmCollection = async (dr: DonationRequest) => {
    try {
      await apiRequest(`/donations/${dr.id}/lifecycle`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'confirm_collection',
          collectedQuantity: dr.quantity,
        }),
      });
      pushToast({ type: 'success', title: 'Collection verified by provider' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Loading donation tracking..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0f3d2e]">Donation Requests & Pickup Tracking</h1>
          <p className="text-sm text-[#52665a]">
            Monitor NGO acceptance, automatic reassignment after rejections, and verified pickups.
          </p>
        </div>
        <button
          onClick={handleCheckTimeouts}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold hover:bg-stone-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Check Timeouts & Deadlines
        </button>
      </div>

      {donations.length === 0 ? (
        <EmptyState
          title="No donation requests yet"
          description="Approve a safety-verified surplus workflow to dispatch your first NGO donation request."
        />
      ) : (
        <div className="space-y-4">
          {donations.map((d) => (
            <div key={d.id} className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#14241b]">
                      {d.foodItem} ({d.quantity} portions) → {d.ngoName}
                    </h3>
                    <StatusBadge status={d.state} />
                    <span className="rounded bg-stone-100 px-2 py-0.5 text-[11px] font-medium">
                      Attempt #{d.attemptNumber}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#52665a]">
                    Match Score: {d.matchScore}/100 • Approx. distance: {d.distanceKm} km (straight
                    line) • Safe deadline: {new Date(d.safeCollectionDeadline).toLocaleString()}
                  </p>
                  {d.pickupScheduledFor && (
                    <p className="mt-1 text-xs font-semibold text-sky-800">
                      Pickup Scheduled: {new Date(d.pickupScheduledFor).toLocaleString()}
                    </p>
                  )}
                  {d.rejectionReason && (
                    <p className="mt-1 text-xs text-rose-700">
                      Rejection Reason: {d.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {(d.state === 'ACCEPTED' || d.state === 'PICKUP_SCHEDULED') && (
                    <button
                      onClick={() => handleConfirmCollection(d)}
                      className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Verify Collection
                    </button>
                  )}
                  <button
                    onClick={() => loadEvents(d.id)}
                    className="rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium hover:bg-stone-50"
                  >
                    View Audit Timeline
                  </button>
                  {d.providerLatitude && d.providerLongitude && (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&origin=${d.providerLatitude},${d.providerLongitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-emerald-700"
                    >
                      Maps <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>

              {eventsMap[d.id] && (
                <div className="mt-4 border-t border-stone-100 pt-3">
                  <div className="text-xs font-bold text-[#52665a]">Workflow Event Timeline</div>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {eventsMap[d.id].map((ev) => (
                      <li key={ev.id} className="flex items-center gap-2 text-[#14241b]">
                        <span className="font-mono text-[11px] text-stone-500">
                          {new Date(ev.createdAt).toLocaleTimeString()}
                        </span>
                        <StatusBadge status={ev.toState} />
                        <span>{ev.message}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
