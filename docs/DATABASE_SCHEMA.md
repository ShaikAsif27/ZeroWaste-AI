# ZeroWaste AI — Firestore Database Schema

All operational records share standard metadata fields:
`id`, `organizationId`, `createdBy`, `createdAt`, `updatedAt`, `status`, and optional `isDemo`.

## Collections

| Collection | Purpose | Key Isolation Field |
|---|---|---|
| `users` | User accounts, roles (`provider`, `ngo`, `admin`), verification status | `id` (UID) / `organizationId` |
| `organizations` | Food provider profiles, capacities, coordinates, operating hours | `organizationId` |
| `ngoProfiles` | NGO coordinates, collection capacities, active reservations, categories, availability | `organizationId` (NGO ID) |
| `foodItems` | Menu/food catalog items, units, shelf life, allergens | `organizationId` |
| `recipes` | Per-serving ingredient requirements mapped to food items | `organizationId` |
| `inventoryItems` | Ingredient batches, purchase/expiry dates, cost, minimum stock | `organizationId` |
| `inventoryTransactions` | Immutable stock-in, stock-out, and adjustment audit trail | `organizationId` |
| `historicalSales` | Dated prepared/sold/price/event records (manual, CSV, demo seed) | `organizationId` |
| `demandForecasts` | Statistical demand predictions, factors, confidence, AI explanations, MAE/WAPE | `organizationId` |
| `preparationPlans` | Manager-approved daily production targets & shortage estimates | `organizationId` |
| `dailyOperations` | Live prepared, sold, reserved, collected, discarded quantities & session state | `organizationId` |
| `salesTransactions` | Individual intraday sales events linked to `dailyOperationId` | `organizationId` |
| `surplusWorkflows` | 14-state surplus lifecycle, safety link, manager approval, matched NGOs, retries | `organizationId` |
| `foodSafetyDeclarations` | Mandatory storage, temperature, packaging, allergen & staff confirmations | `organizationId` |
| `donationRequests` | Dispatched NGO offers, idempotency keys, deadlines, pickup & completion records | `providerOrganizationId` & `ngoId` |
| `donationEvents` | State-transition audit history per `surplusWorkflowId` | `organizationId` |
| `agentWorkflows` | AI agent objectives, mode (`gemini_function_calling` / `deterministic_fallback`), traces | `organizationId` |
| `agentActions` | Individual tool execution logs (tool name, args, output, duration, success) | `organizationId` |
| `notifications` | Persistent in-app notifications & external webhook delivery status | `targetOrganizationId` |
| `auditLogs` | Security & administrative audit trail | `organizationId` |
| `systemSettings` | Global buffer, timeout, retry, safety rules, NGO scoring weights, `demoModeEnabled` | `id: "default"` |
| `aiUsageLogs` | Gemini call telemetry (model, cache hit, fallback, quota exhaustion, latency) | `organizationId` |
| `aiResponseCache` | TTL cache keyed by SHA-256 data-version hash | `key` |

## Security Rules & Indexes
- Defined in [firestore.rules](../firestore.rules) and [firestore.indexes.json](../firestore.indexes.json).
- Client writes to sensitive operational collections are blocked (`allow write: if false`) so all transactional integrity, safety gates, and capacity locks run exclusively through the verified Express backend using Firebase Admin SDK.
