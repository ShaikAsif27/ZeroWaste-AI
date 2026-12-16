import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Building2,
  CheckCircle2,
  HeartHandshake,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { ErrorState, KpiCard, LoadingState, StatusBadge } from '../../components/UiPrimitives';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../lib/api';

function useAdminOverview() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/admin/overview');
      setData(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { data, loading, error, load };
}

export function AdminOverview() {
  const { data, loading, error, load } = useAdminOverview();
  if (loading) return <LoadingState message="Loading system-wide admin overview..." />;
  if (error || !data) return <ErrorState message={error || 'Failed'} onRetry={load} />;

  const pendingVerifications =
    data.ngos.filter((n: any) => n.verificationStatus === 'pending').length +
    data.organizations.filter((o: any) => o.verificationStatus === 'pending').length;
  const failedWorkflows = data.surplusWorkflows.filter(
    (w: any) => w.state === 'FAILED' || w.state === 'EXPIRED'
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0f3d2e]">System Administrator Overview</h1>
        <p className="text-sm text-[#52665a]">
          Monitor organizations, NGO verification requests, donation workflows, and AI agent
          governance.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Organizations & NGOs"
          value={data.organizations.length + data.ngos.length}
          subtext={`${data.organizations.length} providers • ${data.ngos.length} NGOs`}
          icon={<Building2 className="h-5 w-5" />}
          accent="forest"
        />
        <KpiCard
          label="Pending Verifications"
          value={pendingVerifications}
          icon={<ShieldCheck className="h-5 w-5" />}
          accent={pendingVerifications > 0 ? 'amber' : 'emerald'}
        />
        <KpiCard
          label="Donation Workflows"
          value={data.donations.length}
          subtext={`${failedWorkflows.length} failed/expired surplus workflows`}
          icon={<HeartHandshake className="h-5 w-5" />}
          accent={failedWorkflows.length > 0 ? 'rose' : 'emerald'}
        />
        <KpiCard
          label="Agent Executions"
          value={data.agentWorkflows.length}
          icon={<Bot className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      {failedWorkflows.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5">
          <div className="flex items-center gap-2 font-bold text-rose-900">
            <AlertTriangle className="h-4 w-4" /> Failed / Expired Workflows ({failedWorkflows.length})
          </div>
          <ul className="mt-2 space-y-1 text-xs text-rose-900">
            {failedWorkflows.map((w: any) => (
              <li key={w.id}>
                <strong>{w.foodItem}</strong> ({w.state}): {w.exceptionReason || w.safetyBlockReason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function AdminOrganizationsAndVerifyPage({ onlyPending }: { onlyPending?: boolean }) {
  const { pushToast } = useToast();
  const { data, loading, error, load } = useAdminOverview();

  if (loading) return <LoadingState message="Loading organizations..." />;
  if (error || !data) return <ErrorState message={error || 'Failed'} onRetry={load} />;

  const handleVerify = async (
    entityType: 'organization' | 'ngo',
    entityId: string,
    verificationStatus: 'verified' | 'rejected' | 'suspended'
  ) => {
    try {
      await apiRequest('/admin/verify', {
        method: 'POST',
        body: JSON.stringify({ entityType, entityId, verificationStatus }),
      });
      pushToast({
        type: 'success',
        title: `${entityType.toUpperCase()} marked ${verificationStatus}`,
      });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Action failed', message: err.message });
    }
  };

  const providers = onlyPending
    ? data.organizations.filter((o: any) => o.verificationStatus === 'pending')
    : data.organizations;
  const ngos = onlyPending
    ? data.ngos.filter((n: any) => n.verificationStatus === 'pending')
    : data.ngos;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#0f3d2e]">
        {onlyPending ? 'Pending Verification Requests' : 'Organizations & NGO Accounts'}
      </h1>

      <div className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#52665a]">
          NGO Collection Partners ({ngos.length})
        </h2>
        {ngos.map((ngo: any) => (
          <div
            key={ngo.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#14241b]">{ngo.name}</span>
                <StatusBadge status={ngo.verificationStatus} />
                {ngo.isDemo && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    DEMO
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#52665a]">
                {ngo.email} • Capacity: {ngo.maxCollectionCapacity} • Ref: {ngo.verificationReference}
              </p>
            </div>
            <div className="flex gap-2">
              {ngo.verificationStatus !== 'verified' && (
                <button
                  onClick={() => handleVerify('ngo', ngo.id, 'verified')}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                </button>
              )}
              {ngo.verificationStatus !== 'rejected' && (
                <button
                  onClick={() => handleVerify('ngo', ngo.id, 'rejected')}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                >
                  Reject
                </button>
              )}
              {ngo.verificationStatus !== 'suspended' && (
                <button
                  onClick={() => handleVerify('ngo', ngo.id, 'suspended')}
                  className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium"
                >
                  Suspend
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#52665a]">
          Food Providers ({providers.length})
        </h2>
        {providers.map((org: any) => (
          <div
            key={org.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#14241b]">{org.name}</span>
                <StatusBadge status={org.verificationStatus} />
              </div>
              <p className="mt-1 text-xs text-[#52665a]">
                {org.type} • {org.email} • Max Prep: {org.maxPreparationCapacity}
              </p>
            </div>
            <div className="flex gap-2">
              {org.verificationStatus !== 'verified' && (
                <button
                  onClick={() => handleVerify('organization', org.id, 'verified')}
                  className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Verify
                </button>
              )}
              {org.verificationStatus !== 'suspended' && (
                <button
                  onClick={() => handleVerify('organization', org.id, 'suspended')}
                  className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium"
                >
                  Suspend
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminDonationsAndLogsPage({ mode }: { mode: 'donations' | 'audit' }) {
  const { data, loading, error, load } = useAdminOverview();
  if (loading) return <LoadingState message="Loading system records..." />;
  if (error || !data) return <ErrorState message={error || 'Failed'} onRetry={load} />;

  if (mode === 'donations') {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-[#0f3d2e]">System-Wide Donation Monitoring</h1>
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-200 bg-[#faf9f6] text-[#52665a]">
              <tr>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">NGO</th>
                <th className="px-4 py-3">Food</th>
                <th className="px-4 py-3">Qty</th>
                <th className="px-4 py-3">Attempt</th>
                <th className="px-4 py-3">State</th>
              </tr>
            </thead>
            <tbody>
              {data.donations.map((d: any) => (
                <tr key={d.id} className="border-b border-stone-100">
                  <td className="px-4 py-2.5 font-medium">{d.providerName}</td>
                  <td className="px-4 py-2.5">{d.ngoName}</td>
                  <td className="px-4 py-2.5">{d.foodItem}</td>
                  <td className="px-4 py-2.5">{d.quantity}</td>
                  <td className="px-4 py-2.5">#{d.attemptNumber}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={d.state} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#0f3d2e]">Security & Operational Audit Logs</h1>
      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-stone-200 bg-[#faf9f6] text-[#52665a]">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
              <th className="px-4 py-3">Details</th>
            </tr>
          </thead>
          <tbody>
            {data.auditLogs.map((log: any) => (
              <tr key={log.id} className="border-b border-stone-100">
                <td className="px-4 py-2.5">{new Date(log.createdAt).toLocaleString()}</td>
                <td className="px-4 py-2.5">
                  {log.actorRole} ({log.actorId})
                </td>
                <td className="px-4 py-2.5 font-mono font-semibold">{log.action}</td>
                <td className="px-4 py-2.5">
                  {log.entityType}:{log.entityId}
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px]">
                  {JSON.stringify(log.details)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminSettingsPage() {
  const { pushToast } = useToast();
  const { data, loading, error, load } = useAdminOverview();
  const [demoModeEnabled, setDemoModeEnabled] = useState(true);
  const [safetyBuffer, setSafetyBuffer] = useState('8');
  const [timeoutMins, setTimeoutMins] = useState('30');
  const [maxRetries, setMaxRetries] = useState('3');

  useEffect(() => {
    if (data?.settings) {
      setDemoModeEnabled(data.settings.demoModeEnabled);
      setSafetyBuffer(String(data.settings.defaultSafetyBufferPercent));
      setTimeoutMins(String(data.settings.defaultDonationResponseTimeoutMinutes));
      setMaxRetries(String(data.settings.maxNgoRetries));
    }
  }, [data]);

  if (loading) return <LoadingState message="Loading system settings..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          demoModeEnabled,
          defaultSafetyBufferPercent: Number(safetyBuffer),
          defaultDonationResponseTimeoutMinutes: Number(timeoutMins),
          maxNgoRetries: Number(maxRetries),
        }),
      });
      pushToast({ type: 'success', title: 'System settings saved' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Save failed', message: err.message });
    }
  };

  const handleResetDemo = async () => {
    try {
      await apiRequest('/demo/reset', { method: 'POST' });
      pushToast({ type: 'success', title: 'Isolated demo workspace re-seeded' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Reset failed', message: err.message });
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-[#0f3d2e]">System Operational Settings</h1>
      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={demoModeEnabled}
            onChange={(e) => setDemoModeEnabled(e.target.checked)}
          />
          Enable Isolated Demonstration Mode
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold">Default Safety Buffer (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              value={safetyBuffer}
              onChange={(e) => setSafetyBuffer(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">NGO Timeout (mins)</label>
            <input
              type="number"
              min={5}
              max={240}
              value={timeoutMins}
              onChange={(e) => setTimeoutMins(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Max NGO Retries</label>
            <input
              type="number"
              min={1}
              max={10}
              value={maxRetries}
              onChange={(e) => setMaxRetries(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            className="rounded-xl bg-[#0f3d2e] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Save Settings
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Reset Demo Workspace
          </button>
        </div>
      </form>
    </div>
  );
}
