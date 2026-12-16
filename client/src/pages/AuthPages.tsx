import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Leaf, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../lib/api';
import type { FoodCategory, OrganizationType } from '../types/domain';

const FOOD_CATEGORY_OPTIONS: Array<{ value: FoodCategory; label: string }> = [
  { value: 'cooked_meals', label: 'Cooked Meals' },
  { value: 'bakery', label: 'Bakery' },
  { value: 'produce', label: 'Fresh Produce' },
  { value: 'packaged_food', label: 'Packaged Food' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'beverages', label: 'Beverages' },
];

export function LoginPage() {
  const { login, demoLogin, resetPassword, config } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [showReset, setShowReset] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<
    Array<{ role: string; label: string; email: string }>
  >([]);

  useEffect(() => {
    apiRequest<{ demoModeEnabled: boolean; accounts: Array<{ role: string; label: string; email: string }> }>(
      '/demo/status'
    )
      .then((res) => {
        if (res.demoModeEnabled) setDemoAccounts(res.accounts);
      })
      .catch(() => {});
  }, []);

  const redirectByRole = (role: string) => {
    if (role === 'ngo') navigate('/ngo');
    else if (role === 'admin') navigate('/admin');
    else navigate('/provider');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email, password);
      pushToast({ type: 'success', title: `Welcome back, ${user.displayName}` });
      redirectByRole(user.role);
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (demoEmail: string) => {
    setError('');
    setEmail(demoEmail);
    setSubmitting(true);
    try {
      const user = await demoLogin(demoEmail);
      pushToast({
        type: 'info',
        title: `Entered Demo Workspace as ${user.displayName}`,
        message: 'All actions execute real backend logic on isolated demo records.',
      });
      redirectByRole(user.role);
    } catch (err: any) {
      setError(err.message || 'Demo sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const msg = await resetPassword(resetEmail, resetNewPassword || undefined);
      pushToast({ type: 'success', title: 'Password Reset', message: msg });
      setShowReset(false);
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Reset failed', message: err.message });
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#faf9f6] px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-[#52665a] hover:text-[#14241b]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to ZeroWaste AI
        </Link>

        <div className="rounded-3xl border border-stone-200 bg-white p-8 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0f3d2e] text-emerald-400">
              <Leaf className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#14241b]">Sign in to ZeroWaste AI</h1>
              <p className="text-xs text-[#52665a]">
                Auth mode: {config?.authMode === 'firebase' ? 'Firebase Auth' : 'Local Dev Session'}
              </p>
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          )}

          {!showReset ? (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#14241b]">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="manager@kitchen.org"
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#14241b]">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(email);
                    setShowReset(true);
                  }}
                  className="font-medium text-emerald-700 hover:underline"
                >
                  Forgot password?
                </button>
                <Link to="/register" className="font-medium text-[#52665a] hover:text-[#14241b]">
                  Create account
                </Link>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#0f3d2e] py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleReset} className="mt-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#14241b]">
                <KeyRound className="h-4 w-4 text-emerald-700" /> Reset Password
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#14241b]">Email</label>
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
                />
              </div>
              {config?.authMode !== 'firebase' && (
                <div>
                  <label className="block text-xs font-semibold text-[#14241b]">
                    New Password (Local Dev Mode)
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm"
                  />
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowReset(false)}
                  className="flex-1 rounded-xl border border-stone-300 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white"
                >
                  Submit Reset
                </button>
              </div>
            </form>
          )}

          {demoAccounts.length > 0 && (
            <div className="mt-8 border-t border-stone-200 pt-6">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800">
                <Sparkles className="h-3.5 w-3.5" /> Isolated Demonstration Accounts
              </div>
              <p className="mt-1 text-xs text-[#52665a]">
                Explore the guided workflow using pre-seeded demo organizations (never mixed with
                real data).
              </p>
              <div className="mt-3 grid gap-2">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDemoLogin(acc.email)}
                    className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-left text-xs transition hover:bg-amber-100/70"
                  >
                    <div>
                      <div className="font-semibold text-[#14241b]">{acc.label}</div>
                      <div className="text-[11px] text-[#52665a]">{acc.email}</div>
                    </div>
                    <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                      {acc.role}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [role, setRole] = useState<'provider' | 'ngo'>('provider');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [organizationType, setOrganizationType] = useState<OrganizationType>('college_canteen');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('12.9716');
  const [longitude, setLongitude] = useState('77.5946');
  const [operatingHours, setOperatingHours] = useState('08:00-21:30');
  const [averageDailyCustomers, setAverageDailyCustomers] = useState('200');
  const [maxPreparationCapacity, setMaxPreparationCapacity] = useState('350');
  const [maxCollectionCapacity, setMaxCollectionCapacity] = useState('100');
  const [verificationReference, setVerificationReference] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<FoodCategory[]>(['cooked_meals']);
  const [availableDays, setAvailableDays] = useState<string[]>([
    'Mon',
    'Tue',
    'Wed',
    'Thu',
    'Fri',
    'Sat',
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const toggleCategory = (cat: FoodCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? (prev.length > 1 ? prev.filter((c) => c !== cat) : prev) : [...prev, cat]
    );
  };

  const toggleDay = (day: string) => {
    setAvailableDays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload: Record<string, any> = {
        role,
        displayName,
        email,
        password,
        phone,
        organizationName,
        address,
        latitude: latitude ? Number(latitude) : undefined,
        longitude: longitude ? Number(longitude) : undefined,
        operatingHours,
      };
      if (role === 'provider') {
        payload.organizationType = organizationType;
        payload.averageDailyCustomers = Number(averageDailyCustomers);
        payload.maxPreparationCapacity = Number(maxPreparationCapacity);
        payload.preferredFoodCategories = selectedCategories;
      } else {
        payload.maxCollectionCapacity = Number(maxCollectionCapacity);
        payload.acceptedFoodCategories = selectedCategories;
        payload.availableDays = availableDays;
        payload.verificationReference = verificationReference || 'PENDING-DOC';
      }

      const user = await register(payload);
      pushToast({
        type: 'success',
        title: 'Registration complete',
        message:
          role === 'ngo'
            ? 'Your NGO account is pending administrator verification before receiving requests.'
            : 'Organization workspace created.',
      });
      navigate(user.role === 'ngo' ? '/ngo' : '/provider');
    } catch (err: any) {
      setError(err.message || 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#faf9f6] px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <Link
          to="/login"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#52665a] hover:text-[#14241b]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
        </Link>

        <div className="rounded-3xl border border-stone-200 bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-bold text-[#0f3d2e]">Register Organization</h1>
          <p className="mt-1 text-sm text-[#52665a]">
            Onboard your kitchen or food rescue NGO. Administrator privileges cannot be
            self-assigned.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setRole('provider')}
              className={`rounded-xl border p-3 text-left text-sm font-semibold transition ${
                role === 'provider'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                  : 'border-stone-200 text-[#52665a]'
              }`}
            >
              Food Provider / Manager
              <span className="mt-0.5 block text-xs font-normal">
                Canteen, restaurant, hostel, supermarket
              </span>
            </button>
            <button
              type="button"
              onClick={() => setRole('ngo')}
              className={`rounded-xl border p-3 text-left text-sm font-semibold transition ${
                role === 'ngo'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                  : 'border-stone-200 text-[#52665a]'
              }`}
            >
              NGO Collection Partner
              <span className="mt-0.5 block text-xs font-normal">
                Verified rescue & community distribution
              </span>
            </button>
          </div>

          {role === 'ngo' && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              New NGO accounts remain in <strong>pending</strong> status until verified by an
              administrator.
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Organization Name</label>
              <input
                required
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Contact Person</label>
              <input
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Password (min 6 chars)</label>
              <input
                type="password"
                minLength={6}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Phone</label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Operating Hours (HH:MM-HH:MM)</label>
              <input
                required
                value={operatingHours}
                onChange={(e) => setOperatingHours(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Street Address</label>
              <input
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">
                Latitude {role === 'ngo' ? '(Required)' : '(Optional)'}
              </label>
              <input
                type="number"
                step="any"
                required={role === 'ngo'}
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">
                Longitude {role === 'ngo' ? '(Required)' : '(Optional)'}
              </label>
              <input
                type="number"
                step="any"
                required={role === 'ngo'}
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            {role === 'provider' ? (
              <>
                <div>
                  <label className="block text-xs font-semibold">Organization Type</label>
                  <select
                    value={organizationType}
                    onChange={(e) => setOrganizationType(e.target.value as OrganizationType)}
                    className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  >
                    <option value="college_canteen">College Canteen</option>
                    <option value="restaurant">Restaurant</option>
                    <option value="hostel">Hostel Dining</option>
                    <option value="supermarket">Supermarket</option>
                    <option value="event_organizer">Event Organizer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Avg Daily Customers</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={averageDailyCustomers}
                    onChange={(e) => setAverageDailyCustomers(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Max Preparation Capacity</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={maxPreparationCapacity}
                    onChange={(e) => setMaxPreparationCapacity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold">
                    Max Collection Capacity (portions)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={maxCollectionCapacity}
                    onChange={(e) => setMaxCollectionCapacity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">
                    Verification Document / Registration ID
                  </label>
                  <input
                    required
                    value={verificationReference}
                    onChange={(e) => setVerificationReference(e.target.value)}
                    placeholder="NGO-REG-2026-001"
                    className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold">Available Collection Days</label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                      <button
                        type="button"
                        key={d}
                        onClick={() => toggleDay(d)}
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
              </>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">
                {role === 'provider' ? 'Preferred Food Categories' : 'Accepted Food Categories'}
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {FOOD_CATEGORY_OPTIONS.map((c) => (
                  <button
                    type="button"
                    key={c.value}
                    onClick={() => toggleCategory(c.value)}
                    className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                      selectedCategories.includes(c.value)
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                        : 'border-stone-200 text-[#52665a]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#0f3d2e] py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {submitting ? 'Creating Account...' : 'Complete Registration'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
