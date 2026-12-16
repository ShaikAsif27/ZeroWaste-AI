import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '../components/UiPrimitives';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../lib/api';
import type { AppNotification } from '../types/domain';

export function NotificationsPage() {
  const { pushToast } = useToast();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ notifications: AppNotification[] }>('/notifications');
      setNotifications(res.notifications);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id: string) => {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/notifications/mark-all-read', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      pushToast({ type: 'success', title: 'All notifications marked as read' });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', message: err.message });
    }
  };

  if (loading) return <LoadingState message="Loading notifications..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const visible =
    filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0f3d2e]">Notifications</h1>
          <p className="text-sm text-[#52665a]">
            Real-time operational alerts, safety gates, and NGO redistribution updates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as 'all' | 'unread')}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
          >
            <option value="all">All ({notifications.length})</option>
            <option value="unread">
              Unread ({notifications.filter((n) => !n.read).length})
            </option>
          </select>
          <button
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f3d2e] px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900"
          >
            <CheckCheck className="h-4 w-4" /> Mark All Read
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="No notifications"
          description="Operational alerts and donation events will appear here automatically."
        />
      ) : (
        <div className="space-y-3">
          {visible.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl border p-4 transition ${
                n.read
                  ? 'border-stone-200 bg-white'
                  : 'border-emerald-300 bg-emerald-50/40'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#14241b]">{n.title}</span>
                      <StatusBadge status={n.type} />
                      {!n.read && (
                        <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-stone-950">
                          UNREAD
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-[#52665a]">{n.message}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-stone-500">
                      <span>{new Date(n.createdAt).toLocaleString()}</span>
                      {n.externalDeliveryStatus && (
                        <span>
                          External Email Hook: <strong>{n.externalDeliveryStatus}</strong>
                        </span>
                      )}
                      {n.link && (
                        <Link
                          to={n.link}
                          className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                        >
                          Open Workflow <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
                {!n.read && (
                  <button
                    onClick={() => markRead(n.id)}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-[#14241b] hover:bg-stone-50"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
