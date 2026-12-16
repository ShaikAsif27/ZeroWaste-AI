# ZeroWaste AI — Hackathon Submission & Presentation Materials

**Project Title:** ZeroWaste AI — Intelligent Food Waste Prevention and Autonomous Surplus Redistribution System  
**Tagline:** *Predict Better. Waste Less. Feed More.*  
**GitHub Owner:** `https://github.com/ShaikAsif27` (Repository: `ZeroWaste-AI`)

---

## 1. Academic Mini-Project Abstract

Institutional food operations—such as college canteens, hostels, restaurants, supermarkets, and event dining halls—experience substantial avoidable waste due to inaccurate manual demand estimation, unmonitored ingredient expiry, late surplus detection, and slow ad-hoc coordination with food rescue charities. **ZeroWaste AI** presents a full-stack intelligent workflow execution system that addresses food waste both upstream and downstream. Upstream, a deterministic statistical forecasting engine combines day-of-week patterns, 14-day weighted moving averages, short-term demand trends, calendar/event multipliers, and expected attendance adjustments to recommend preparation quantities and compute recipe-level ingredient shortages using First-Expiring-First-Out (FEFO) inventory tracking. Downstream, real-time daily operations evaluate unreserved surplus and trigger an authorized AI agent built with Google Gemini function calling (paired with a deterministic fallback orchestrator). Strict policy guards block unsafe food donations and enforce explicit human manager approval prior to dispatching offers to administrator-verified NGO partners ranked by approximate Haversine distance, capacity, feasibility, and historical reliability. Rejected or expired requests automatically release capacity reservations and reassign to the next eligible partner within safe collection deadlines.

---

## 2. Hackathon Requirements Coverage (Evidence Matrix)

| # | Requirement | Implementation Evidence |
|---|---|---|
| 1 | Addresses a clearly defined real-world problem | Upstream over-preparation + downstream uncoordinated surplus across canteens, hostels, restaurants & NGOs (`README.md`). |
| 2 | Identifies intended beneficiaries | Dedicated RBAC portals for Food Providers (`/provider`), Verified NGOs (`/ngo`), and Administrators (`/admin`). |
| 3 | Understands user objectives | `AgentActivityPage` accepts manager objectives and runs multi-step tool workflows via `runAgentWorkflow`. |
| 4 | Plans appropriate actions | Gemini function calling or deterministic orchestrator produces structured `planSteps` and tool sequences. |
| 5 | Uses permitted software tools | 18 Zod-validated, role-restricted backend tools in `server/src/services/agentToolRegistry.ts`. |
| 6 | Works with structured data | 23 typed Firestore/local collections (`server/src/types/domain.ts`), CSV import/export, recipe BOMs. |
| 7 | Executes a complete workflow | 14-state machine (`DETECTED` → `AWAITING_SAFETY_REVIEW` → `AWAITING_MANAGER_APPROVAL` → `REQUEST_SENT` → `ACCEPTED` → `PICKUP_SCHEDULED` → `COLLECTED` → `COMPLETED`). |
| 8 | Includes error handling | Negative inventory prevention, invalid CSV row reporting, food safety blocking, expired deadline handling, NGO rejection reassignment, 429 Gemini fallback. |
| 9 | Includes human oversight | Mandatory `foodSafetyDeclarations` + explicit `managerApproval` before any `create_donation_request` dispatch. |
| 10 | Measurable potential to reduce manual effort | `AnalyticsPage` Workflow Efficiency Comparison table measuring automated actions, steps eliminated, partner assignments, and completion time. |
| 11 | Uses meaningful Google developer tools | Google Antigravity, Google AI Studio / Gemini API (`@google/genai`), Firebase Authentication, Cloud Firestore, Google Apps Script (`scripts/apps-script-webhook.gs`). |
| 12 | More than a conversational chatbot | Persistent operational workflow engine with transactional locks, safety gates, NGO matching, and tool audit logs. |
| 13 | Provides a functional prototype | Verified end-to-end across backend unit/HTTP tests and 16-step real Chrome Playwright browser execution. |
| 14 | Supports mandatory submission requirements | Complete documentation, architecture, schema, demo guide, pitch deck content, and test results under `docs/`. |

---

## 3. Concise 10-Slide Hackathon PPT Content

- **Slide 1 — Title:** ZeroWaste AI (*Predict Better. Waste Less. Feed More.*) — Domain: AI Agents & Intelligent Automation.
- **Slide 2 — The Problem:** Kitchens over-prepare 10–20% due to guesswork; surplus is noticed too late; calling NGOs manually wastes safe-food hours.
- **Slide 3 — Target Beneficiaries:** College canteens, hostels, restaurants, supermarkets, event organizers, verified food rescue NGOs, and sustainability admins.
- **Slide 4 — Proposed Solution:** Two-stage defense: (1) Predict & plan upstream to prevent waste; (2) Autonomously match & redistribute unavoidable safe surplus.
- **Slide 5 — System Architecture:** React + TypeScript + Vite UI → Express + TypeScript API & Deterministic Engines → Gemini Function Calling Agent → Cloud Firestore / Firebase Auth (+ Local Fallback).
- **Slide 6 — AI Agent & Human Oversight:** 18 schema-validated tools; AI **never** fabricates forecast numbers, **never** certifies food safety, and **never** bypasses manager approval.
- **Slide 7 — Autonomous NGO Redistribution:** Haversine matching + capacity locking + automatic reassignment if NGO A rejects or times out before the safe collection deadline.
- **Slide 8 — Google Tools Used:** Google Antigravity (engineering), Google AI Studio & Gemini (`@google/genai` function calling), Firebase Auth, Cloud Firestore, Google Apps Script (optional email/Sheets).
- **Slide 9 — Verified Results & Efficiency:** Separates potential surplus from verified collected meals; tracks MAE/WAPE forecast error and manual coordination steps eliminated.
- **Slide 10 — Limitations & Future Scope:** Straight-line Haversine distance (next: live traffic routing), internal purchase planning (next: ERP/POS webhooks), free-tier cold starts.

---

## 4. 3–5 Minute Live Demonstration Script

1. **0:00–0:45 (Problem & Landing):** Open `/` — introduce the dual problem (upstream over-preparation + downstream redistribution delays). Click **Launch Interactive Demo** → `/login`.
2. **0:45–1:30 (Forecasting & Inventory):** Sign in as **Food Provider**. Show 75-day historical sales, open **Demand Forecast**, generate a forecast (`85%` attendance, `8%` buffer), approve the preparation plan, and inspect **Preparation Plans** → `Calculate Ingredient Requirements` showing the `Basmati Rice` shortage and FEFO alerts.
3. **1:30–2:30 (Surplus Detection & AI Agent):** Open **Daily Operations** (`210` prepared, `165` sold, `15` expected remaining = `30` surplus meals). Run **AI Agent** (`/provider/agent`) with the objective to analyze operations and prepare a redistribution plan; highlight the **Workflow Execution Trace**, **Safety Gate**, and **Human Approval** indicators.
4. **2:30–3:30 (Safety Gate & NGO Reassignment):** Open **Surplus Detection** → submit **Food Safety Declaration** (hot holding `66°C`, sealed packaging, staff confirmation) → approve dispatch to **NGO A**. Switch to **NGO A**, reject with `"Collection vehicle unavailable"`. Switch to **NGO B**, show the automatically reassigned request, accept, confirm collection (`30` portions), and complete distribution.
5. **3:30–4:15 (Analytics & Governance):** Return to **Provider Analytics** (`/provider/analytics`) to show `30` meals redistributed, Workflow Efficiency Comparison, and CSV/PDF export. Briefly open **Admin** (`/admin`) to show NGO verification requests and audit logs.
