import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  HeartHandshake,
  PackageCheck,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { EmptyState, ErrorState, KpiCard, LoadingState, StatusBadge } from '../../components/UiPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../lib/api';
import type { DonationRequest, FoodCategory } from '../../types/domain';

function useNgoDonations() {
  const [donations, setDonations] = useState<DonationRequest[]>([]);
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

  return { donations, loading, error, load };
}

export function NgoOverview() {
  const { organization } = useAuth();
  const { donations, loading, error, load } = useNgoDonations();

  if (loading) return <LoadingState message="Loading NGO partner overview..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const incoming = donations.filter((d) => d.state === 'REQUEST_SENT');
  const active = donations.filter((d) =>
    ['ACCEPTED', 'PICKUP_SCHEDULED', 'COLLECTED'].includes(d.state)
  );
  const completed = donations.filter((d) => d.state === 'COMPLETED');
  const totalCollectedMeals = donations
    .filter((d) => d.state === 'COLLECTED' || d.state === 'COMPLETED')
    .reduce((s, d) => s + (d.collectedQuantity ?? d.quantity), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0f3d2e]">NGO Partner Overview</h1>
        <p className="text-sm text-[#52665a]">
          Manage incoming surplus food offers, coordinate pickups, and record community
          distribution.
        </p>
      </div>

      {organization?.verificationStatus !== 'verified' && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <strong>Pending Administrator Verification:</strong> Your NGO status is currently{' '}
            <code>{organization?.verificationStatus}</code>. You will not receive automated donation
            matches until an administrator verifies your account.
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Incoming Requests"
          value={incoming.length}
          icon={<HeartHandshake className="h-5 w-5" />}
          accent="amber"
        />
        <KpiCard
          label="Active Pickups"
          value={active.length}
          icon={<CalendarClock className="h-5 w-5" />}
          accent="forest"
        />
        <KpiCard
          label="Completed Donations"
          value={completed.length}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <KpiCard
          label="Available Capacity"
          value={Math.max(
            0,
            (organization?.maxCollectionCapacity || 0) - (organization?.activeReservedCapacity || 0)
          )}
          subtext={`Collected total: ${totalCollectedMeals} portions`}
          icon={<PackageCheck className="h-5 w-5" />}
          accent="emerald"
        />
      </div>
    </div>
  );
}

export function NgoRequestsPage() {
  const { pushToast } = useToast();
  const { donations, loading, error, load } = useNgoDonations();
  const [rejectTarget, setRejectTarget] = useState<DonationRequest | null>(null);
  const [rejectionReason, setRejectionReason] = useState('Collection vehicle unavailable');
  const [pickupTimeMap, setPickupTimeMap] = useState<Record<string, string>>({});

  if (loading) return <LoadingState message="Loading incoming requests..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const incoming = donations.filter((d) => d.state === 'REQUEST_SENT');

  const handleAccept = async (dr: DonationRequest) => {
    try {
      const pickupIso = pickupTimeMap[dr.id]
        ? new Date(pickupTimeMap[dr.id]).toISOString()
        : new Date(Date.now() + 30 * 60 * 1000).toISOString();
      await apiRequest(`/donations/${dr.id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ decision: 'accept', pickupScheduledFor: pickupIso }),
      });
      pushToast({ type: 'success', title: 'Donation Accepted & Pickup Scheduled' });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Accept failed', message: err.message });
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      const res = await apiRequest<{ reassignedRequest?: { ngoName: string } }>(
        `/donations/${rejectTarget.id}/respond`,
        {
          method: 'POST',
          body: JSON.stringify({ decision: 'reject', rejectionReason }),
        }
      );
      pushToast({
        type: 'info',
        title: 'Request Declined',
        message: res.reassignedRequest
          ? `System automatically reassigned to ${res.reassignedRequest.ngoName}.`
          : 'Provider notified of rejection.',
      });
      setRejectTarget(null);
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Reject failed', message: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0f3d2e]">Incoming Donation Requests</h1>
        <p className="text-sm text-[#52665a]">
          Review food details, collection deadline, and accept or decline with a reason.
        </p>
      </div>

      {incoming.length === 0 ? (
        <EmptyState
          title="No pending incoming requests"
          description="New surplus food donation requests assigned to your NGO will appear here."
        />
      ) : (
        <div className="space-y-4">
          {incoming.map((d) => (
            <div key={d.id} className="rounded-2xl border border-stone-200 bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-[#14241b]">
                      {d.foodItem} — {d.quantity} portions
                    </h3>
                    <StatusBadge status={d.state} />
                  </div>
                  <p className="mt-1 text-sm text-[#52665a]">
                    From: <strong>{d.providerName}</strong> ({d.providerAddress})
                  </p>
                  <p className="mt-1 text-xs text-[#52665a]">
                    Approx. straight-line distance: {d.distanceKm} km • Safe deadline:{' '}
                    <strong>{new Date(d.safeCollectionDeadline).toLocaleString()}</strong> • Respond
                    by: {new Date(d.responseDeadline).toLocaleString()}
                  </p>
                  {d.providerLatitude && d.providerLongitude && (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${d.providerLatitude},${d.providerLongitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Open External Google Maps Directions <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <input
                    type="datetime-local"
                    value={
                      pickupTimeMap[d.id] ||
                      new Date(Date.now() + 30 * 60 * 1000 - new Date().getTimezoneOffset() * 60_000)
                        .toISOString()
                        .slice(0, 16)
                    }
                    onChange={(e) =>
                      setPickupTimeMap((prev) => ({ ...prev, [d.id]: e.target.value }))
                    }
                    className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleAccept(d)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Accept & Schedule
                    </button>
                    <button
                      onClick={() => setRejectTarget(d)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <XCircle className="h-4 w-4" /> Reject
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleReject}
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl"
          >
            <h3 className="text-lg font-bold text-[#14241b]">Decline Donation Request</h3>
            <p className="mt-1 text-xs text-[#52665a]">
              Provide a rejection reason. The system will automatically attempt to match the next
              eligible verified NGO.
            </p>
            <textarea
              required
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              className="mt-3 w-full rounded-xl border border-stone-300 p-3 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function NgoLifecycleListPage({
  mode,
}: {
  mode: 'accepted' | 'pickups' | 'history';
}) {
  const { pushToast } = useToast();
  const { donations, loading, error, load } = useNgoDonations();
  const [collectedQtyMap, setCollectedQtyMap] = useState<Record<string, string>>({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});

  if (loading) return <LoadingState message="Loading NGO donations..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const filtered = donations.filter((d) => {
    if (mode === 'accepted') return ['ACCEPTED', 'PICKUP_SCHEDULED', 'COLLECTED'].includes(d.state);
    if (mode === 'pickups') return ['ACCEPTED', 'PICKUP_SCHEDULED'].includes(d.state);
    return ['COMPLETED', 'REJECTED', 'EXPIRED'].includes(d.state);
  });

  const title =
    mode === 'accepted'
      ? 'Accepted Donations'
      : mode === 'pickups'
      ? 'Pickup Schedule'
      : 'Donation History';

  const handleLifecycle = async (
    dr: DonationRequest,
    action: 'confirm_collection' | 'confirm_completion'
  ) => {
    try {
      await apiRequest(`/donations/${dr.id}/lifecycle`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          collectedQuantity: Number(collectedQtyMap[dr.id] || dr.quantity),
          distributionNotes: notesMap[dr.id] || 'Distributed safely to community beneficiaries.',
        }),
      });
      pushToast({
        type: 'success',
        title: action === 'confirm_collection' ? 'Collection Confirmed' : 'Distribution Completed',
      });
      await load();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Update failed', message: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#0f3d2e]">{title}</h1>

      {filtered.length === 0 ? (
        <EmptyState
          title={`No ${title.toLowerCase()}`}
          description="Donations in this stage will appear here automatically."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((d) => (
            <div key={d.id} className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-[#14241b]">
                      {d.foodItem} ({d.quantity} portions) • {d.providerName}
                    </h3>
                    <StatusBadge status={d.state} />
                  </div>
                  <p className="mt-1 text-xs text-[#52665a]">
                    Address: {d.providerAddress} •{' '}
                    {d.pickupScheduledFor
                      ? `Pickup: ${new Date(d.pickupScheduledFor).toLocaleString()}`
                      : `Deadline: ${new Date(d.safeCollectionDeadline).toLocaleString()}`}
                  </p>
                  {d.distributionNotes && (
                    <p className="mt-1 text-xs text-emerald-800">Notes: {d.distributionNotes}</p>
                  )}
                </div>

                {(d.state === 'ACCEPTED' || d.state === 'PICKUP_SCHEDULED') && (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={d.quantity}
                      value={collectedQtyMap[d.id] ?? String(d.quantity)}
                      onChange={(e) =>
                        setCollectedQtyMap((prev) => ({ ...prev, [d.id]: e.target.value }))
                      }
                      className="w-20 rounded-xl border border-stone-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      onClick={() => handleLifecycle(d, 'confirm_collection')}
                      className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      Confirm Collection
                    </button>
                  </div>
                )}

                {d.state === 'COLLECTED' && (
                  <div className="flex items-center gap-2">
                    <input
                      placeholder="Distribution note"
                      value={notesMap[d.id] ?? ''}
                      onChange={(e) =>
                        setNotesMap((prev) => ({ ...prev, [d.id]: e.target.value }))
                      }
                      className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      onClick={() => handleLifecycle(d, 'confirm_completion')}
                      className="rounded-xl bg-[#0f3d2e] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                    >
                      Confirm Distribution Complete
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function NgoProfileAndAvailabilityPage({ section }: { section: 'availability' | 'profile' }) {
  const { organization, refreshProfile } = useAuth();
  const { pushToast } = useToast();

  const [isAvailable, setIsAvailable] = useState(organization?.isAvailable ?? true);
  const [maxCollectionCapacity, setMaxCollectionCapacity] = useState(
    String(organization?.maxCollectionCapacity || 100)
  );
  const [operatingHours, setOperatingHours] = useState(organization?.operatingHours || '08:00-22:00');
  const [acceptedFoodCategories, setAcceptedFoodCategories] = useState<FoodCategory[]>(
    organization?.acceptedFoodCategories || ['cooked_meals']
  );
  const [availableDays, setAvailableDays] = useState<string[]>(
    organization?.availableDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  );
  const [contactPerson, setContactPerson] = useState(organization?.contactPerson || '');
  const [phone, setPhone] = useState(organization?.phone || '');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          isAvailable,
          maxCollectionCapacity: Number(maxCollectionCapacity),
          operatingHours,
          acceptedFoodCategories,
          availableDays,
          contactPerson,
          phone,
        }),
      });
      await refreshProfile();
      pushToast({ type: 'success', title: 'NGO settings updated' });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Update failed', message: err.message });
    }
  };

  const toggleCat = (cat: FoodCategory) => {
    setAcceptedFoodCategories((prev) =>
      prev.includes(cat) ? (prev.length > 1 ? prev.filter((c) => c !== cat) : prev) : [...prev, cat]
    );
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-[#0f3d2e]">
        {section === 'availability' ? 'Collection Availability & Capacity' : 'NGO Organization Profile'}
      </h1>
      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={isAvailable}
            onChange={(e) => setIsAvailable(e.target.checked)}
          />
          Available to receive new donation requests
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold">Max Collection Capacity (portions)</label>
            <input
              type="number"
              min={1}
              value={maxCollectionCapacity}
              onChange={(e) => setMaxCollectionCapacity(e.target.value)}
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
        </div>
        <div>
          <label className="block text-xs font-semibold">Accepted Food Categories</label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {(
              ['cooked_meals', 'bakery', 'produce', 'packaged_food', 'dairy', 'beverages'] as FoodCategory[]
            ).map((cat) => (
              <button
                type="button"
                key={cat}
                onClick={() => toggleCat(cat)}
                className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                  acceptedFoodCategories.includes(cat)
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-stone-200 text-[#52665a]'
                }`}
              >
                {cat.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold">Available Days</label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <button
                type="button"
                key={d}
                onClick={() =>
                  setAvailableDays((prev) =>
                    prev.includes(d)
                      ? prev.length > 1
                        ? prev.filter((x) => x !== d)
                        : prev
                      : [...prev, d]
                  )
                }
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  availableDays.includes(d)
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-stone-200 text-[#52665a]'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
        <button
          type="submit"
          className="rounded-xl bg-[#0f3d2e] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Save NGO Configuration
        </button>
      </form>
    </div>
  );
}
