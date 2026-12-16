# ZeroWaste AI — Project Report

## 1. Abstract
Food waste across institutional kitchens (college canteens, hostels, restaurants, supermarkets) represents both an economic loss and a missed opportunity to address food insecurity. **ZeroWaste AI** combines statistical demand forecasting, recipe-linked FEFO inventory control, deterministic surplus detection, mandatory food safety gates, and an AI-orchestrated NGO redistribution engine.

## 2. Target Beneficiaries
- **Food Providers:** College canteens, hostels, restaurants, supermarkets, event organizers.
- **Food Collection Partners:** Verified local NGOs and community kitchens.
- **Administrators & Sustainability Teams:** Campus/city coordinators overseeing verification, safety compliance, and measurable impact.

## 3. Core Technical Contributions
1. **Hybrid Intelligence Design:** Numerical forecasting, inventory math, surplus formulas, safety checks, and NGO scoring run deterministically so zero hallucinations occur in quantities or safety compliance. Gemini API function calling provides semantic planning and plain-language explanations with SHA-256 caching and automatic deterministic fallback.
2. **Safety & Human-in-the-Loop Enforcement:** Donation dispatch is strictly gated behind `safetyApproved === true` and `managerApproval.approved === true` persisted in the database.
3. **Transactional Reliability:** Atomic `runTransaction` locks prevent negative inventory, overselling, duplicate reservations, and concurrent double-acceptance by NGOs.
4. **Resilient Partner Reassignment:** Rejected or timed-out NGO requests automatically release capacity reservations and reassign to the next highest-scoring verified NGO within safe food deadlines and retry limits.
