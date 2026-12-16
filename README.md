# ZeroWaste AI

**Tagline:** *Predict Better. Waste Less. Feed More.*

**Intelligent Food Waste Prevention and Autonomous Surplus Redistribution System**  
GitHub Owner: [ShaikAsif27](https://github.com/ShaikAsif27) • Suggested Repository: `ZeroWaste-AI`

---

## 1. Problem Statement

Restaurants, college canteens, hostels, supermarkets, and event organizers generate avoidable food waste due to:
- Inaccurate demand estimation and over-preparation.
- Inefficient ingredient inventory and expiry tracking.
- Late detection of unsold surplus food.
- Manual, slow coordination with NGOs during tight food safety windows.
- Lack of verifiable metrics separating potential surplus from confirmed redistribution outcomes.

## 2. Proposed Solution

**ZeroWaste AI** is an end-to-end operational workflow execution platform that:
1. **Prevents food waste upstream** using deterministic statistical demand forecasting (day-of-week patterns, 14-day weighted moving averages, trend detection, exam/holiday/event multipliers, attendance adjustments, and MAE/WAPE accuracy tracking).
2. **Optimizes kitchen inventory** with recipe bill-of-materials calculations, shortage detection, low-stock alerts, expiry warnings, and First-Expiring-First-Out (FEFO) batch queues.
3. **Detects surplus early** during daily production (`availableUnsold - reserved - expectedRemainingDemand`).
4. **Enforces mandatory food safety & human approval** before any donation is created (AI never certifies food safety or bypasses manager authorization).
5. **Autonomously coordinates verified NGOs** via Haversine straight-line distance matching, capacity reservation transactions, and automatic reassignment on rejection or timeout.
6. **Executes authorized Gemini function-calling workflows** with strict Zod validation, quota-exhaustion detection, response caching, and automatic deterministic fallback.

---

## 3. Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS v4, React Router v7, Lucide Icons, Recharts
- **Backend:** Node.js, Express, TypeScript, Zod, Helmet, Express Rate Limit
- **Database & Auth:** Firebase Authentication, Cloud Firestore + Firebase Admin SDK (with an explicit persistent local file fallback for offline/credential-free development)
- **AI Agent:** Google Gemini API (`@google/genai`) with function calling, response caching, and deterministic fallback orchestrator
- **Optional Automation:** Google Apps Script webhook (`scripts/apps-script-webhook.gs`) for email alerts and Google Sheets export

---

## 4. Google Developer Tools Actually Utilized

| Tool | Purpose in ZeroWaste AI |
|---|---|
| **Google Antigravity** | Agentic IDE & engineering environment used to architect, build, test, and document the project. |
| **Google AI Studio & Gemini API** | Function calling (`@google/genai`) over 18 authorized backend tools and plain-language forecast explanations (`GEMINI_MODEL` configurable via env). |
| **Firebase Authentication** | Email/password sign-up, sign-in, password reset, persistent sessions, and server-side ID token verification. |
| **Cloud Firestore** | Persistent, organization-isolated storage with atomic transactions (`runTransaction`), composite indexes (`firestore.indexes.json`), and strict security rules (`firestore.rules`). |
| **Google Apps Script** | Optional Web App webhook (`scripts/apps-script-webhook.gs`) for external email notifications and Google Sheets impact exports. |

*(Note: Google Stitch and Colab are not claimed because they were not run in this repository.)*

---

## 5. Local Setup Instructions

### Prerequisites
- Node.js 20+ (LTS) and npm
- Optional for cloud mode: Firebase project + Google AI Studio Gemini API key

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Configure Environment Variables
Copy the example files:
- `client/.env.example` → `client/.env`
- `server/.env.example` → `server/.env`

**Running in Free Local Mode (Zero Cloud Credentials Required):**
Leave `GOOGLE_APPLICATION_CREDENTIALS` and `GEMINI_API_KEY` blank in `server/.env` and leave `VITE_FIREBASE_*` blank in `client/.env`. The backend automatically uses local file persistence (`server/data/store.json`), local signed sessions, and the deterministic agent fallback orchestrator.

**Running with Cloud Firestore, Firebase Auth & Gemini:**
1. Create a Firebase project, enable **Email/Password** in Firebase Authentication, and create a **Cloud Firestore** database.
2. Download a Firebase Admin service account JSON key to `server/credentials/firebase-service-account.json` (excluded from Git).
3. Populate `FIREBASE_PROJECT_ID` and `GOOGLE_APPLICATION_CREDENTIALS` in `server/.env`, and `VITE_FIREBASE_*` in `client/.env`.
4. Generate a free-tier API key in **Google AI Studio** and set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-2.5-flash` in `server/.env`.

### Step 3: Start Development Servers
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000/api/health`

---

## 6. Testing & Verification

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

See [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) for actual recorded test execution outputs.

---

## 7. Demonstration Workspace

When `ALLOW_DEMO_MODE=true`, the application seeds an isolated demo workspace (`isDemo: true`) with:
- 75 days of historical sales across normal days, weekends, exam periods, holidays, and college events
- Food items, recipes, and inventory (including low-stock and expiring batches)
- Today's daily operation (`210` prepared, `165` sold, `15` expected remaining → `30` surplus meals)
- Pre-configured demo accounts for **Food Provider**, **NGO A**, **NGO B**, and **Administrator**

See [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) for the complete 22-step walkthrough.

---

## 8. Live Deployment & Hosting Details

- **Public Frontend (Vercel):** https://zerowaste-ai-ten.vercel.app
- **Public Backend API (Render):** https://zerowaste-ai-backend-jfv3.onrender.com
- **Backend Health Endpoint:** https://zerowaste-ai-backend-jfv3.onrender.com/api/health
- **GitHub Repository:** https://github.com/ShaikAsif27/ZeroWaste-AI

### Deployment Setup Reference

- **Backend (`server/`):** Deploy as a Node.js web service (e.g., Render using `render.yaml`, Railway, or Cloud Run) with environment variables from `server/.env.example`.
- **Frontend (`client/`):** Deploy `client/dist` to Firebase Hosting (`firebase.json`) or Vercel using the root `vercel.json` (`framework: "vite"`, `installCommand: "npm install"`, `buildCommand: "npm run build --workspace=client"`, `outputDirectory: "client/dist"`) with `VITE_API_BASE_URL` pointing to your deployed backend `/api`.
- **Firestore Rules & Indexes:** Security rules (`firestore.rules`) are deployed to `zerowaste-ai-b9cef` (ruleset `3b02ee9d-9dc4-4d0b-a11a-2041f3429015`). To re-deploy rules and composite indexes via Firebase CLI, run `npx firebase login` then `npx firebase deploy --only firestore:rules,firestore:indexes --project zerowaste-ai-b9cef`.
- **Cloud Demo Seeding:** Once `FIREBASE_PROJECT_ID` and `GOOGLE_APPLICATION_CREDENTIALS` are configured in `server/.env`, run `npm run seed:demo --workspace=server` to seed the isolated cloud demo workspace and Firebase Auth demo users.

### Free-Tier Hosting & Background Monitoring Limitations
- Free-tier Node.js services (such as Render free web services) spin down after ~15 minutes of inactivity, pausing the in-process 60-second donation expiration monitor (`server/src/index.ts`).
- When awake, managers/admins can also trigger `POST /api/donations/check-expirations` via the **Check Timeouts & Deadlines** button on the Donations page.
- Never deploy the Express backend as a static-only site; use a Node.js web runtime.

---

## 9. Security, Limitations & Future Scope

- **Security:** Helmet headers, rate limiting on API & AI endpoints, server-side Zod validation, Firebase ID token verification, organization-level isolation, atomic capacity/inventory locks, and prompt-injection protection (AI tool arguments cannot alter `organizationId`, `role`, safety rules, or approval gates).
- **Limitations:** Straight-line Haversine distance is an approximation rather than live road routing; external supplier ordering is intentionally disabled pending authorized procurement APIs; local file fallback is intended for single-instance dev/demo rather than multi-instance production.
- **Future Scope:** Live route-matrix integration, POS webhook ingestion, multi-branch kitchen transfers, and optional Python `scikit-learn` seasonal forecasting microservice.
