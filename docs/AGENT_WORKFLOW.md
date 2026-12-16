# ZeroWaste AI — AI Agent Architecture & Workflow

## 1. Execution Pipeline

```
User Objective / System Event
  → Context Retrieval (org-scoped operations, inventory, NGOs)
  → Intelligent Planning (Gemini Function Calling or Deterministic Orchestrator)
  → Tool Selection & Zod Schema Validation
  → Policy & Permission Validation (role check, org isolation, safety/approval gates)
  → Tool Execution (persistent DataStore + transactions)
  → Result Verification & Audit Logging (agentActions)
  → Human Approval Gate (AWAITING_SAFETY_REVIEW / AWAITING_MANAGER_APPROVAL)
  → Workflow State Update & Monitoring (timeouts, rejections, NGO reassignment)
```

## 2. Registered Backend Tools (`server/src/services/agentToolRegistry.ts`)

1. `get_historical_sales`
2. `calculate_demand_forecast`
3. `get_inventory`
4. `calculate_ingredient_requirements`
5. `create_purchase_recommendation`
6. `get_daily_operations`
7. `detect_potential_surplus`
8. `create_surplus_workflow`
9. `check_food_safety_declaration`
10. `find_eligible_ngos`
11. `rank_ngos`
12. `request_manager_approval`
13. `create_donation_request` *(enforces `safetyApproved` and `managerApproval.approved`)*
14. `check_donation_status`
15. `reassign_donation`
16. `create_notification`
17. `record_agent_action`
18. `generate_impact_report`

## 3. Quota Optimization & Prompt Injection Safeguards

- **Prompt Injection Defense:** Even if Gemini proposes an arbitrary `organizationId` or attempts to invoke `create_donation_request`, `executeAgentTool` overrides scope using the authenticated `ctx.user.organizationId`, verifies `allowedRoles`, validates inputs via Zod, and blocks donation creation unless `safetyApproved === true` and `managerApproval.approved === true` in persistent storage.
- **Free-Tier Safeguards:**
  - Concurrency cap (`GEMINI_MAX_CONCURRENT_REQUESTS=2`).
  - Bounded tool loop (`GEMINI_MAX_TOOL_ITERATIONS=6`).
  - Exponential backoff for transient failures; immediate stop & fallback on `429 / RESOURCE_EXHAUSTED`.
  - SHA-256 data-version caching in `aiResponseCache`.
  - Complete `aiUsageLogs` tracking.
