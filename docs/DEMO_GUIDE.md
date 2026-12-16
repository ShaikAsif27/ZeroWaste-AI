# ZeroWaste AI — Guided Demonstration Guide

All demonstration actions execute real backend business logic on isolated `isDemo: true` records.

## Demo Accounts
*(Available on the `/login` page when `ALLOW_DEMO_MODE=true`)*
1. **Food Provider:** `provider@demo.zerowaste.ai` (`GreenCampus Dining Hall (Demo)`)
2. **NGO A:** `ngoa@demo.zerowaste.ai` (`Demo Food Rescue NGO`)
3. **NGO B:** `ngob@demo.zerowaste.ai` (`Asha Community Kitchen (NGO B)`)
4. **Administrator:** `admin@demo.zerowaste.ai` (`System Administrator (Demo)`)

*(Local dev password for all demo accounts: `DemoPass@123`, or use the one-click Demo buttons on `/login`.)*

---

## 22-Step End-to-End Walkthrough

1. Sign in as **Food Provider** (`provider@demo.zerowaste.ai`).
2. Open **Sales History** (`/provider/sales-history`): inspect the 75-day seeded dataset (normal, weekend, exam, holiday, college events) or import additional CSV rows.
3. Open **Demand Forecast** (`/provider/forecast`): generate a forecast for `Veg Biryani Meal` (e.g. `85%` attendance, `8%` safety buffer).
4. Review predicted demand, recommended quantity (~210 meals), confidence level, factors, and AI/fallback explanation.
5. Click **Approve Preparation Plan**.
6. Open **Preparation Plans** (`/provider/plans`) and click **Calculate Ingredient Requirements** to inspect the `Basmati Rice` shortage (`20 kg` available vs `31.5 kg` required for 210 meals) and FEFO expiring vegetables/paneer alerts.
7. Open **Daily Operations** (`/provider/operations`): inspect today's seeded session (`210` prepared, `165` sold, `15` expected remaining demand).
8. Click **Evaluate Surplus** → confirms **30 meals** potential surplus (`210 - 165 - 15 = 30`).
9. Click **Initiate Redistribution Workflow** (or open **AI Agent** `/provider/agent` and click **Run Agent Workflow** with objective `"Analyse today's food operations, identify potential surplus and prepare a redistribution plan."`).
10. Open **Surplus Detection** (`/provider/surplus`) and click **Complete Food Safety Declaration**.
11. Confirm storage (`Hot Holding >= 60°C`, `66°C`), `Sealed Food-Grade`, `previouslyServed = false`, staff confirmation, and `30` confirmed meals.
12. Inspect the matched NGO (`Demo Food Rescue NGO` / NGO A) with approximate Haversine distance and matching score breakdown.
13. Click **Approve & Dispatch to Demo Food Rescue NGO**.
14. Open **Donations** (`/provider/donations`) to verify `REQUEST_SENT` state and audit timeline.
15. Sign out and sign in as **NGO A** (`ngoa@demo.zerowaste.ai`).
16. Open **Incoming Requests** (`/ngo/requests`) and click **Reject** with reason `"Collection vehicle unavailable"`.
17. Observe automatic backend reassignment to **NGO B** (`Asha Community Kitchen`).
18. Sign out and sign in as **NGO B** (`ngob@demo.zerowaste.ai`).
19. Open **Incoming Requests**, click **Accept & Schedule** pickup.
20. Open **Pickup Schedule** (`/ngo/pickups`), confirm collection of `30` portions (`COLLECTED`), then in **Accepted Donations** confirm distribution completion (`COMPLETED`).
21. Sign back in as **Food Provider** and open **Analytics** (`/provider/analytics`) to verify `30` meals redistributed, cost savings, and CSV/PDF export.
22. Open **AI Agent** (`/provider/agent`) or sign in as **Administrator** (`/admin`) to inspect real `agentWorkflows`, `agentActions`, `auditLogs`, and pending NGO verifications (`Hope Shelter Initiative`).

To reset the demo workspace at any time without affecting real organizations, click **Reset Demo Workspace** in Provider Settings or Admin System Settings.
