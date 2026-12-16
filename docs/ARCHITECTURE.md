# ZeroWaste AI — System Architecture

## 1. High-Level Architecture

ZeroWaste AI uses a cleanly separated three-tier architecture:

1. **Presentation Tier (`client/` — React + TypeScript + Vite + Tailwind CSS)**
   - Public landing page, registration/onboarding, and sign-in/demo workspace launcher.
   - Role-protected dashboards for **Food Provider / Manager**, **NGO Partner**, and **Administrator**.
   - Recharts visualizations, CSV import/export, and print-friendly PDF report layout.

2. **Application & AI Agent Tier (`server/` — Node.js + Express + TypeScript)**
   - **REST API & Validation:** Express routers with Zod input validation, rate limiting, Helmet security headers, and Firebase ID token / local signed session authentication.
   - **Deterministic Engines:**
     - `forecastingService.ts`: Day-of-week + 14-day WMA + trend + event/attendance forecast & MAE/WAPE metrics.
     - `inventoryService.ts`: FEFO alerts, unit conversion validation, negative-stock prevention, recipe shortage calculations.
     - `surplusService.ts`: Real-time unsold/unreserved surplus detection.
     - `foodSafetyService.ts`: Mandatory rule-based safety declaration enforcement.
     - `ngoMatchingService.ts`: Eligibility filtering + weighted Haversine NGO ranking.
     - `donationWorkflowService.ts`: 14-state machine with atomic transactions, idempotency keys, and automatic reassignment.
   - **Agentic AI Layer:**
     - `agentToolRegistry.ts`: 18 schema-validated, role-restricted backend tools.
     - `geminiAgentService.ts`: Gemini function-calling loop (`@google/genai`) with concurrency guards, response cache, quota detection, and deterministic fallback orchestrator.

3. **Persistence & External Integration Tier**
   - **Cloud Firestore (`FirestoreDataStore`)**: Production persistence with `db.runTransaction`, composite indexes, and `firestore.rules`.
   - **Local Persistent Store (`LocalDataStore`)**: Atomic JSON-backed store (`server/data/store.json`) + in-memory mode for credential-free local development and isolated Vitest execution.
   - **Google Apps Script (`scripts/apps-script-webhook.gs`)**: Optional webhook for external email alerts and Google Sheets row appending.

## 2. Security Boundaries

- **No Frontend Secrets:** `GEMINI_API_KEY` and Firebase Admin credentials live strictly in `server/.env`.
- **Organization Isolation:** Every API endpoint scopes queries and mutations by `req.user.organizationId` (except verified `admin` routes).
- **Human-in-the-Loop Invariants:** Neither Gemini nor the deterministic orchestrator can mark food safe or dispatch a donation without persisted `safetyApproved === true` and `managerApproval.approved === true`.
