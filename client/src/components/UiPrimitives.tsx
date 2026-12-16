import React from 'react';
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react';

const STATUS_STYLES: Record<string, string> = {
  verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  passed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  COMPLETED: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  COLLECTED: 'bg-teal-50 text-teal-800 border-teal-200',
  PICKUP_SCHEDULED: 'bg-sky-50 text-sky-800 border-sky-200',
  ACCEPTED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REQUEST_SENT: 'bg-amber-50 text-amber-800 border-amber-200',
  AWAITING_MANAGER_APPROVAL: 'bg-amber-50 text-amber-800 border-amber-200',
  AWAITING_SAFETY_REVIEW: 'bg-orange-50 text-orange-800 border-orange-200',
  DETECTED: 'bg-yellow-50 text-yellow-800 border-yellow-200',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  awaiting_approval: 'bg-amber-50 text-amber-800 border-amber-200',
  completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  running: 'bg-sky-50 text-sky-800 border-sky-200',
  high: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  medium: 'bg-amber-50 text-amber-800 border-amber-200',
  low: 'bg-rose-50 text-rose-800 border-rose-200',
  REJECTED: 'bg-rose-50 text-rose-800 border-rose-200',
  FAILED: 'bg-rose-100 text-rose-900 border-rose-300',
  EXPIRED: 'bg-stone-100 text-stone-700 border-stone-300',
  blocked: 'bg-rose-50 text-rose-800 border-rose-200',
  rejected: 'bg-rose-50 text-rose-800 border-rose-200',
  suspended: 'bg-rose-100 text-rose-900 border-rose-300',
  failed: 'bg-rose-50 text-rose-800 border-rose-200',
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const cls = STATUS_STYLES[status] || 'bg-stone-100 text-stone-700 border-stone-200';
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}
    >
      {label || status.replace(/_/g, ' ')}
    </span>
  );
}

export function LoadingState({ message = 'Loading data...' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-stone-200 bg-white p-12 text-center">
      <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
      <p className="mt-3 text-sm text-[#52665a]">{message}</p>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
      <AlertTriangle className="h-7 w-7 text-rose-600" />
      <p className="mt-2 text-sm font-medium text-rose-900">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-4 rounded-lg bg-rose-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-rose-800"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center">
      <Inbox className="h-8 w-8 text-stone-400" />
      <h3 className="mt-3 text-base font-semibold text-[#14241b]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#52665a]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
        <h3 className="text-lg font-bold text-[#14241b]">{title}</h3>
        <p className="mt-2 text-sm text-[#52665a]">{description}</p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            onClick={onCancel}
            className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white ${
              danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  icon,
  accent = 'emerald',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  accent?: 'emerald' | 'amber' | 'rose' | 'forest';
}) {
  const accentMap = {
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    rose: 'bg-rose-50 text-rose-700',
    forest: 'bg-[#0f3d2e] text-white',
  };

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#52665a]">{label}</p>
          <p className="mt-2 text-2xl font-bold text-[#14241b]">{value}</p>
          {subtext && <p className="mt-1 text-xs text-[#52665a]">{subtext}</p>}
        </div>
        {icon && (
          <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${accentMap[accent]}`}>
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}
