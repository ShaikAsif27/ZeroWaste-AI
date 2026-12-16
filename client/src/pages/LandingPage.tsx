import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  HeartHandshake,
  Leaf,
  LineChart,
  ShieldCheck,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LandingPage() {
  const { user } = useAuth();

  const dashboardHref =
    user?.role === 'ngo' ? '/ngo' : user?.role === 'admin' ? '/admin' : '/provider';

  return (
    <div className="min-h-screen bg-[#faf9f6] text-[#14241b]">
      {/* Navbar */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0f3d2e] text-emerald-400">
              <Leaf className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight">ZeroWaste AI</span>
              <span className="ml-2 hidden rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 sm:inline-block">
                Predict Better. Waste Less. Feed More.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to={dashboardHref}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0f3d2e] px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
              >
                Open Dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-[#14241b] hover:bg-stone-50"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Get Started <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-22">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-800">
              <Sparkles className="h-3.5 w-3.5" />
              AI Agents & Intelligent Automation • Food Sustainability Platform
            </div>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-[#0f3d2e] sm:text-5xl lg:text-6xl">
              Predict Better. <span className="text-emerald-600">Waste Less.</span> Feed More.
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[#52665a]">
              ZeroWaste AI prevents avoidable kitchen waste through statistical demand forecasting
              and FEFO inventory planning, then coordinates safe, human-approved surplus
              redistribution to verified NGO partners.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-[#0f3d2e] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-900"
              >
                Launch Interactive Demo <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-6 py-3 text-sm font-semibold text-[#14241b] hover:bg-stone-50"
              >
                Register Organization or NGO
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-stone-100 pb-4">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Live Workflow Architecture
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                  Human-in-the-Loop
                </span>
              </div>
              <div className="mt-5 space-y-4 text-sm">
                {[
                  {
                    step: '01',
                    title: 'Statistical Demand Forecasting',
                    desc: 'Day-of-week patterns, 14-day WMA, exam/holiday/event adjustments & WAPE tracking.',
                  },
                  {
                    step: '02',
                    title: 'FEFO Inventory & Recipe Planning',
                    desc: 'Detects ingredient shortages, expiring batches, and calculates purchasing needs.',
                  },
                  {
                    step: '03',
                    title: 'Autonomous Surplus Detection',
                    desc: 'Monitors prepared − sold − remaining demand to flag surplus early.',
                  },
                  {
                    step: '04',
                    title: 'Safety Gate & NGO Reassignment',
                    desc: 'Blocks unsafe food, matches verified NGOs via Haversine scoring, auto-reassigns on rejection.',
                  },
                ].map((item) => (
                  <div key={item.step} className="flex gap-3.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-xs font-bold text-emerald-800">
                      {item.step}
                    </div>
                    <div>
                      <div className="font-semibold text-[#14241b]">{item.title}</div>
                      <div className="text-xs text-[#52665a]">{item.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem & Pillars */}
      <section className="border-y border-stone-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-[#0f3d2e] sm:text-3xl">
              Solving Food Waste Across Kitchens & Communities
            </h2>
            <p className="mt-2 text-sm text-[#52665a]">
              Built for restaurants, college canteens, hostels, supermarkets, and event organizers
              working alongside verified food rescue NGOs.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: <TrendingDown className="h-5 w-5 text-emerald-600" />,
                title: 'Food Waste Prevention',
                desc: 'Replace guesswork with historical day-of-week forecasts and safety buffers to cut over-preparation.',
              },
              {
                icon: <ShieldCheck className="h-5 w-5 text-emerald-600" />,
                title: 'Mandatory Food Safety',
                desc: 'Enforces temperature, storage, packaging, and staff confirmation rules before any donation is allowed.',
              },
              {
                icon: <HeartHandshake className="h-5 w-5 text-emerald-600" />,
                title: 'Intelligent Redistribution',
                desc: 'Ranks verified NGOs by approximate distance, capacity, feasibility, and reliability with auto-reassignment.',
              },
              {
                icon: <Bot className="h-5 w-5 text-emerald-600" />,
                title: 'Gemini Tool-Calling Agent',
                desc: 'Executes authorized backend tools with strict policy guards and seamless deterministic fallback.',
              },
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-2xl border border-stone-200 bg-[#faf9f6] p-6"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100/70">
                  {card.icon}
                </div>
                <h3 className="mt-4 text-base font-bold text-[#14241b]">{card.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#52665a]">{card.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Sustainability Impact & Trust */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-8 rounded-3xl bg-[#0f3d2e] p-8 text-white lg:grid-cols-2 lg:p-12">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-800/80 px-3 py-1 text-xs font-medium text-emerald-200">
              <LineChart className="h-3.5 w-3.5" /> Measurable Impact & Accountability
            </div>
            <h2 className="mt-4 text-2xl font-bold sm:text-3xl">
              Every Meal Tracked From Kitchen Plan to Verified Collection
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-emerald-100/85">
              ZeroWaste AI separates potential surplus from confirmed donations, logs every AI
              agent tool invocation, and provides audit-ready CSV and printable PDF impact reports.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              'Role-based Provider, NGO & Admin portals',
              'Organization-level Firestore isolation',
              'Transactional inventory & reservation locks',
              'Quota-safe Gemini function calling + fallback',
              '60–90 day isolated demonstration workspace',
              'Optional Google Apps Script Sheets & Email hook',
            ].map((point) => (
              <div
                key={point}
                className="flex items-start gap-2.5 rounded-xl bg-emerald-950/60 p-3.5 text-sm"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span className="text-emerald-50">{point}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-stone-200 bg-white py-6 text-center text-xs text-[#52665a]">
        ZeroWaste AI — Intelligent Food Waste Prevention & Autonomous Surplus Redistribution System •
        GitHub Owner: <span className="font-medium text-[#14241b]">ShaikAsif27</span>
      </footer>
    </div>
  );
}
