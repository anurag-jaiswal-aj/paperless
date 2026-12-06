# 05. Roadmap Comparison

| Candidate | User Value | Completeness Gained | Complexity | Security / Integrity Impact | Decision |
|---|---|---|---|---|---|
| **1. Form Settings, Lifecycle Controls & Share/Preview Workflow (+ Delete URL Fix)** | **High** | Closes core Create -> Configure -> Share -> Collect -> Confirm loop | Medium | Low-Medium (atomic `maxResponses` check, bounded `settings` fields) | **PRIORITIZE (M13)** |
| **2. Response Analytics Dashboard & Bulk Management** | High | Surfaces `summary`/`timeline`, adds table view & bulk delete | Medium | Low (reuses existing auth/ownership) | **DEFER (M14)** |
| **3. Webhooks & External Notifications** | Medium-High | Enables external integrations | High | High (SSRF protection, signing secrets, async retry queue) | **DEFER** |
| **4. AI Insights Persistence & Custom Categories UI** | Medium | Saves tokens, exposes `allowedCategories` | Medium | Low | **DEFER** |
| **5. Form Templates Gallery** | Medium | Faster onboarding | Low-Medium | Low | **DEFER** |
| **6. Root Vitest `test.projects` & CI Hygiene** | Low (internal DX) | Fixes `npm test` & adds CI | Low | None | **PARALLEL / DX PASS** |
