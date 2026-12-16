# Google Developer Tools Utilized

ZeroWaste AI honestly documents only the Google developer tools integrated into this codebase:

1. **Google Antigravity**
   - Used as the primary agentic engineering environment for full-stack architecture, TypeScript implementation, test authoring, and documentation.
2. **Google AI Studio & Gemini API (`@google/genai`)**
   - Powers multi-step function calling in `server/src/services/geminiAgentService.ts` and plain-language forecast explanations (`explainForecastWithAi`).
   - Model is configured dynamically via `GEMINI_MODEL` in `server/.env` (default `gemini-2.5-flash`).
3. **Firebase Authentication**
   - Client SDK (`client/src/lib/firebase.ts`) and Admin SDK token verification (`server/src/middleware/auth.ts`) support email/password login, registration, password reset, and persistent sessions when Firebase config is supplied.
4. **Cloud Firestore**
   - Production repository (`FirestoreDataStore` in `server/src/db/dataStore.ts`) using `firebase-admin/firestore` transactions, composite indexes (`firestore.indexes.json`), and organization-isolated security rules (`firestore.rules`).
5. **Google Apps Script**
   - Optional webhook script (`scripts/apps-script-webhook.gs`) supporting email alerts via `MailApp` and impact exports via `SpreadsheetApp` when `APPS_SCRIPT_WEBHOOK_URL` is configured.
