# 06 — Deferred Roadmap Comparison

| Category | Candidate | Value | Readiness | Precedence |
| :--- | :--- | :--- | :--- | :--- |
| Reliability | **StorageJournal TTL & Bounded Reconciliation** | High (prevents unbounded `storage_operations` growth & infinite retry loops) | High | **Recommended Next (M17)** |
| UX / A11y | PublicForm A11y & AI Search Filter Alignment | High | High | Candidate after M17 |
| DX / Infra | Root `vitest.config.mjs` (`projects`) + GitHub Actions CI | Medium-High | High | Candidate after M17 |
| Product | AI Insight Persistence / History | Medium | Medium | Deferred |
| Product | Webhooks & Event Delivery | Medium | Low | Deferred |
| Product | Form Templates / Question Duplication | Low-Medium | Medium | Deferred |
| Product | Collaboration & Team Permissions | Medium | Low (requires RBAC) | Deferred |
