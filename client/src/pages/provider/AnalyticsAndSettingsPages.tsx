import React, { useCallback, useEffect, useState } from 'react';
import { Download, Printer, RefreshCw, Sheet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState, KpiCard, LoadingState } from '../../components/UiPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiRequest, getApiBaseUrl, getStoredToken } from '../../lib/api';

export function AnalyticsPage() {
  const { config } = useAuth();
  const { pushToast } = useToast();
  const [report, setReport] = useState<any>(null);
  const [rangePreset, setRangePreset] = useState<'today' | '7d' | '30d' | 'all'>('30d');
  const [category, setCategory] = useState('all');
  const [includeDemo, setIncludeDemo] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const today = new Date();
      const end = today.toISOString().slice(0, 10);
      let startDate = '';
      let endDate = '';
      if (rangePreset === 'today') {
        startDate = end;
        endDate = end;
      } else if (rangePreset === '7d') {
        startDate = new Date(today.getTime() - 7 * 86400_000).toISOString().slice(0, 10);
        endDate = end;
      } else if (rangePreset === '30d') {
        startDate = new Date(today.getTime() - 30 * 86400_000).toISOString().slice(0, 10);
        endDate = end;
      }
      const qs = new URLSearchParams();
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      if (category !== 'all') qs.set('category', category);
      qs.set('includeDemo', String(includeDemo));
      const res = await apiRequest<{ report: any }>(`/analytics/impact?${qs.toString()}`);
      setReport(res.report);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [rangePreset, category, includeDemo]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExportCsv = async () => {
    try {
      const token = getStoredToken();
      const resp = await fetch(`${getApiBaseUrl()}/analytics/export-csv`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'zerowaste_impact_report.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      pushToast({ type: 'error', title: 'CSV export failed', message: err.message });
    }
  };

  const handleExportSheets = async () => {
    try {
      await apiRequest('/analytics/export-sheets', {
        method: 'POST',
        body: JSON.stringify(report),
      });
      pushToast({ type: 'success', title: 'Exported to Google Sheets via Apps Script' });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Google Sheets Export', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Calculating verified impact analytics..." />;
  if (error || !report) return <ErrorState message={error || 'Failed'} onRetry={load} />;

  const outcomes = report.actualRecordedOutcomes;
  const detect = report.detectionAndForecastMetrics;
  const savings = report.estimatedSavings;
  const baseline = report.historicalBaselineComparison;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0f3d2e]">Sustainability Impact & Analytics</h1>
          <p className="text-sm text-[#52665a]">
            Clearly separates actual recorded redistribution outcomes from potential surplus and
            estimated savings.
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold hover:bg-stone-50"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold hover:bg-stone-50"
          >
            <Printer className="h-4 w-4" /> Print / Save PDF
          </button>
          <button
            onClick={handleExportSheets}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f3d2e] px-3.5 py-2 text-xs font-semibold text-white"
            title={
              config?.appsScriptConfigured
                ? 'Send to configured Google Apps Script'
                : 'Configure APPS_SCRIPT_WEBHOOK_URL to enable'
            }
          >
            <Sheet className="h-4 w-4" /> Sheets Export
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print flex flex-wrap items-center gap-3 rounded-2xl border border-stone-200 bg-white p-4 text-xs">
        <select
          value={rangePreset}
          onChange={(e) => setRangePreset(e.target.value as any)}
          className="rounded-lg border border-stone-300 px-3 py-1.5"
        >
          <option value="today">Today</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="all">All Time</option>
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-stone-300 px-3 py-1.5"
        >
          <option value="all">All Categories</option>
          <option value="cooked_meals">Cooked Meals</option>
          <option value="bakery">Bakery</option>
          <option value="produce">Produce</option>
          <option value="packaged_food">Packaged Food</option>
        </select>
        <label className="inline-flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={includeDemo}
            onChange={(e) => setIncludeDemo(e.target.checked)}
          />
          Include Demo Workspace Metrics
        </label>
      </div>

      {/* Actual Recorded Outcomes */}
      <div>
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-emerald-800">
          Actual Recorded Outcomes (Verified Only)
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Total Food Prepared" value={outcomes.totalPrepared} accent="forest" />
          <KpiCard label="Total Food Sold" value={outcomes.totalSold} accent="emerald" />
          <KpiCard
            label="Meals Redistributed"
            value={outcomes.mealsRedistributed}
            subtext={`${outcomes.successfulDonations} completed • ${outcomes.donationAcceptanceRatePercent}% NGO acceptance`}
            accent="emerald"
          />
          <KpiCard
            label="Food Discarded"
            value={outcomes.foodDiscarded}
            subtext={`Confirmed surplus: ${outcomes.confirmedSurplus}`}
            accent="rose"
          />
        </div>
      </div>

      {/* Detection, Forecast & Estimated Savings */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <h3 className="text-sm font-bold text-[#14241b]">
            Detection & Forecast Accuracy (Separate from Confirmed Saved)
          </h3>
          <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <div className="rounded-xl bg-[#faf9f6] p-3.5">
              <div className="text-xs text-[#52665a]">Potential Surplus Detected</div>
              <div className="text-xl font-bold text-amber-800">
                {detect.potentialSurplusDetected}
              </div>
            </div>
            <div className="rounded-xl bg-[#faf9f6] p-3.5">
              <div className="text-xs text-[#52665a]">Forecast Accuracy</div>
              <div className="text-xl font-bold text-emerald-800">
                {detect.forecastAccuracyPercent !== null
                  ? `${detect.forecastAccuracyPercent}%`
                  : 'Pending Actuals'}
              </div>
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-[#52665a]">
            <strong>Historical Baseline Comparison:</strong> Baseline waste rate:{' '}
            {baseline.baselineAverageWasteRatePercent}% → Current waste rate:{' '}
            {baseline.currentWasteRatePercent}% (Improvement:{' '}
            {baseline.wasteReductionPoints > 0 ? `+${baseline.wasteReductionPoints}` : baseline.wasteReductionPoints}{' '}
            percentage points).
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <h3 className="text-sm font-bold text-[#14241b]">Estimated Savings & Methodology</h3>
          <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <div className="rounded-xl bg-emerald-50 p-3.5">
              <div className="text-xs text-emerald-800">Est. Ingredient Savings</div>
              <div className="text-xl font-bold text-emerald-950">
                ₹{savings.estimatedIngredientCostSavings}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3.5">
              <div className="text-xs text-emerald-800">Coordination Time Saved</div>
              <div className="text-xl font-bold text-emerald-950">
                {savings.estimatedManualCoordinationTimeSavedMinutes} mins
              </div>
            </div>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-[#52665a]">
            <strong>Methodology:</strong> {savings.methodology}
          </p>
        </div>
      </div>

      {/* Workflow Efficiency Comparison */}
      {report.workflowEfficiencyComparison && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <h3 className="text-sm font-bold text-[#0f3d2e]">
            Workflow Efficiency Comparison: Traditional Manual Process vs ZeroWaste AI Automated
            Process
          </h3>
          <p className="mt-1 text-xs text-[#52665a]">
            {report.workflowEfficiencyComparison.methodologyNote}
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 bg-[#faf9f6] text-[#52665a]">
                  <th className="px-4 py-2.5">Measured Operational Indicator</th>
                  <th className="px-4 py-2.5">Traditional Manual Process</th>
                  <th className="px-4 py-2.5">ZeroWaste AI Automated Process</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-stone-100">
                  <td className="px-4 py-2.5 font-medium">Automated Agent Actions Executed</td>
                  <td className="px-4 py-2.5 text-[#52665a]">0 (Manual spreadsheets & phone calls)</td>
                  <td className="px-4 py-2.5 font-bold text-emerald-800">
                    {report.workflowEfficiencyComparison.automatedActionsExecuted} recorded actions
                  </td>
                </tr>
                <tr className="border-b border-stone-100">
                  <td className="px-4 py-2.5 font-medium">Manual Coordination Steps Eliminated</td>
                  <td className="px-4 py-2.5 text-[#52665a]">All steps performed manually</td>
                  <td className="px-4 py-2.5 font-bold text-emerald-800">
                    {report.workflowEfficiencyComparison.manualStepsEliminated} steps automated
                  </td>
                </tr>
                <tr className="border-b border-stone-100">
                  <td className="px-4 py-2.5 font-medium">Successful Partner Assignments</td>
                  <td className="px-4 py-2.5 text-[#52665a]">Ad-hoc manual outreach</td>
                  <td className="px-4 py-2.5 font-bold text-emerald-800">
                    {report.workflowEfficiencyComparison.successfulPartnerAssignments} matched (
                    {report.workflowEfficiencyComparison.automaticReassignments} auto-reassignment(s))
                  </td>
                </tr>
                <tr className="border-b border-stone-100">
                  <td className="px-4 py-2.5 font-medium">Recorded Workflow Completion Time</td>
                  <td className="px-4 py-2.5 text-[#52665a]">Unmeasured / ~18 min coordination baseline</td>
                  <td className="px-4 py-2.5 font-bold text-emerald-800">
                    {report.workflowEfficiencyComparison.recordedAverageWorkflowCompletionMinutes !==
                    null
                      ? `${report.workflowEfficiencyComparison.recordedAverageWorkflowCompletionMinutes} mins (avg recorded)`
                      : 'Pending completed donation timestamps'}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium">Food Successfully Redistributed</td>
                  <td className="px-4 py-2.5 text-[#52665a]">Untracked / discarded</td>
                  <td className="px-4 py-2.5 font-bold text-emerald-800">
                    {report.workflowEfficiencyComparison.mealsSuccessfullyRedistributed} portions
                    verified
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Chart */}
      {report.dailyTrend.length > 0 && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <h3 className="text-sm font-bold text-[#14241b]">
            Daily Operations Outcome Breakdown
          </h3>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.dailyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="sold" name="Sold" fill="#10b981" />
                <Bar dataKey="redistributed" name="Redistributed" fill="#0f3d2e" />
                <Bar dataKey="discarded" name="Discarded" fill="#e11d48" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

export function ProviderSettingsPage() {
  const { organization, user, refreshProfile } = useAuth();
  const { pushToast } = useToast();

  const [contactPerson, setContactPerson] = useState(organization?.contactPerson || '');
  const [phone, setPhone] = useState(organization?.phone || '');
  const [operatingHours, setOperatingHours] = useState(organization?.operatingHours || '08:00-21:30');
  const [maxPreparationCapacity, setMaxPreparationCapacity] = useState(
    String(organization?.maxPreparationCapacity || 400)
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          contactPerson,
          phone,
          operatingHours,
          maxPreparationCapacity: Number(maxPreparationCapacity),
        }),
      });
      await refreshProfile();
      pushToast({ type: 'success', title: 'Organization settings updated' });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Update failed', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleDemoReset = async () => {
    try {
      await apiRequest('/demo/reset', { method: 'POST' });
      pushToast({
        type: 'success',
        title: 'Demo Workspace Reset',
        message: 'Isolated demo records restored to initial guided scenario.',
      });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Reset failed', message: err.message });
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-[#0f3d2e]">Organization Settings</h1>
        <p className="text-sm text-[#52665a]">
          Manage kitchen operating hours, preparation capacity, and contact details.
        </p>
      </div>

      <form onSubmit={handleSave} className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4">
        <div>
          <label className="block text-xs font-semibold">Contact Person</label>
          <input
            value={contactPerson}
            onChange={(e) => setContactPerson(e.target.value)}
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold">Phone</label>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold">Operating Hours</label>
          <input
            value={operatingHours}
            onChange={(e) => setOperatingHours(e.target.value)}
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold">Max Preparation Capacity</label>
          <input
            type="number"
            min={1}
            value={maxPreparationCapacity}
            onChange={(e) => setMaxPreparationCapacity(e.target.value)}
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[#0f3d2e] px-5 py-2.5 text-sm font-semibold text-white"
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      {user?.isDemo && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h3 className="text-sm font-bold text-amber-950">Isolated Demo Workspace Reset</h3>
          <p className="mt-1 text-xs text-amber-900">
            Resets only demonstration records (`isDemo: true`) back to the initial 75-day dataset
            and 30-meal surplus scenario. Real organization records are untouched.
          </p>
          <button
            onClick={handleDemoReset}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Reset Demo Workspace
          </button>
        </div>
      )}
    </div>
  );
}
