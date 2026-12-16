import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Building2,
  CalendarClock,
  CheckSquare,
  ChefHat,
  ClipboardList,
  Database,
  FileSpreadsheet,
  HeartHandshake,
  History,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldAlert,
  TrendingUp,
  UserCheck,
  Utensils,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

const PROVIDER_NAV: NavItem[] = [
  { to: '/provider', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
  { to: '/provider/sales-history', label: 'Sales History', icon: <FileSpreadsheet className="h-4 w-4" /> },
  { to: '/provider/forecast', label: 'Demand Forecast', icon: <TrendingUp className="h-4 w-4" /> },
  { to: '/provider/plans', label: 'Preparation Plans', icon: <ClipboardList className="h-4 w-4" /> },
  { to: '/provider/inventory', label: 'Inventory', icon: <Package className="h-4 w-4" /> },
  { to: '/provider/recipes', label: 'Recipes', icon: <ChefHat className="h-4 w-4" /> },
  { to: '/provider/operations', label: 'Daily Operations', icon: <Utensils className="h-4 w-4" /> },
  { to: '/provider/surplus', label: 'Surplus Detection', icon: <ShieldAlert className="h-4 w-4" /> },
  { to: '/provider/donations', label: 'Donations', icon: <HeartHandshake className="h-4 w-4" /> },
  { to: '/provider/agent', label: 'AI Agent', icon: <Bot className="h-4 w-4" /> },
  { to: '/provider/analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
  { to: '/provider/notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
  { to: '/provider/settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
];

const NGO_NAV: NavItem[] = [
  { to: '/ngo', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
  { to: '/ngo/requests', label: 'Incoming Requests', icon: <HeartHandshake className="h-4 w-4" /> },
  { to: '/ngo/accepted', label: 'Accepted Donations', icon: <CheckSquare className="h-4 w-4" /> },
  { to: '/ngo/pickups', label: 'Pickup Schedule', icon: <CalendarClock className="h-4 w-4" /> },
  { to: '/ngo/history', label: 'Donation History', icon: <History className="h-4 w-4" /> },
  { to: '/ngo/availability', label: 'Availability', icon: <Activity className="h-4 w-4" /> },
  { to: '/ngo/notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
  { to: '/ngo/profile', label: 'Profile', icon: <Building2 className="h-4 w-4" /> },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
  { to: '/admin/organizations', label: 'Organizations', icon: <Building2 className="h-4 w-4" /> },
  { to: '/admin/verifications', label: 'Verification Requests', icon: <UserCheck className="h-4 w-4" /> },
  { to: '/admin/donations', label: 'Donation Monitoring', icon: <HeartHandshake className="h-4 w-4" /> },
  { to: '/admin/agent', label: 'Agent Activity', icon: <Bot className="h-4 w-4" /> },
  { to: '/admin/audit-logs', label: 'Audit Logs', icon: <Database className="h-4 w-4" /> },
  { to: '/admin/reports', label: 'Reports', icon: <BarChart3 className="h-4 w-4" /> },
  { to: '/admin/settings', label: 'System Settings', icon: <Settings className="h-4 w-4" /> },
];

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, organization, config, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const navItems =
    user?.role === 'ngo' ? NGO_NAV : user?.role === 'admin' ? ADMIN_NAV : PROVIDER_NAV;

  useEffect(() => {
    let active = true;
    apiRequest<{ unreadCount: number }>('/notifications')
      .then((res) => {
        if (active) setUnreadCount(res.unreadCount);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen bg-[#faf9f6]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 flex-col bg-[#0f3d2e] text-white lg:flex">
        <div className="flex items-center gap-2.5 border-b border-emerald-900/80 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white">
            <Leaf className="h-5 w-5" />
          </div>
          <div>
            <Link to="/" className="text-base font-bold tracking-tight text-white">
              ZeroWaste AI
            </Link>
            <p className="text-[11px] text-emerald-200/80">Predict. Prevent. Redistribute.</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/provider' || item.to === '/ngo' || item.to === '/admin'}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-emerald-100/80 hover:bg-emerald-900/60 hover:text-white'
                }`
              }
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                {item.label}
              </span>
              {item.label === 'Notifications' && unreadCount > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-stone-950">
                  {unreadCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-emerald-900/80 p-4 text-xs">
          <div className="mb-3 rounded-xl bg-emerald-950/60 p-3">
            <div className="font-semibold text-white">{user?.displayName}</div>
            <div className="mt-0.5 truncate text-emerald-200/80">{organization?.name || user?.role}</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {user?.isDemo && (
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  DEMO WORKSPACE
                </span>
              )}
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-200">
                {config?.geminiConfigured ? 'Gemini Ready' : 'Deterministic Fallback'}
              </span>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-800 py-2 text-xs font-medium text-emerald-100 hover:bg-emerald-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 flex w-64 flex-col bg-[#0f3d2e] text-white">
            <div className="flex items-center justify-between border-b border-emerald-900 px-4 py-3">
              <span className="font-bold">ZeroWaste AI</span>
              <button onClick={() => setMobileOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/provider' || item.to === '/ngo' || item.to === '/admin'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium ${
                      isActive ? 'bg-emerald-600 text-white' : 'text-emerald-100/80'
                    }`
                  }
                >
                  {item.icon}
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="border-t border-emerald-900 p-3">
              <button
                onClick={handleLogout}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-800 py-2 text-xs text-emerald-100"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-stone-200 bg-white/95 px-4 py-3 backdrop-blur-xs lg:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-stone-200 p-1.5 text-stone-700 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#14241b]">
                <span>{organization?.name || 'ZeroWaste AI'}</span>
                {user?.isDemo ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    DEMO DATA
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    LIVE ORG
                  </span>
                )}
              </div>
              <p className="text-xs text-[#52665a]">
                Role: {user?.role.toUpperCase()} • Storage: {config?.storageMode || 'local'} • AI:{' '}
                {config?.geminiConfigured ? config.geminiModel : 'Deterministic Fallback'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user?.verificationStatus !== 'verified' && user?.role !== 'admin' && (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                Verification: {user?.verificationStatus}
              </span>
            )}
            <Link
              to={
                user?.role === 'ngo'
                  ? '/ngo/notifications'
                  : user?.role === 'admin'
                  ? '/admin/audit-logs'
                  : '/provider/notifications'
              }
              className="relative rounded-xl border border-stone-200 p-2 text-stone-600 hover:bg-stone-50"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
