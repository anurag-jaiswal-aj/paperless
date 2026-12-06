# M54 — Documentation & Deferred Rollout Risks

- Updated [server/migrations/README.md](file:///Users/anurag/Developer/paperless/server/migrations/README.md) with non-transactional index migration behavior, duplicate preflight, conflict detection, and `autoIndex` status.
- **`autoIndex` Unchanged:** `autoIndex` remains `true` by default in M54; `server.js` startup does not run migrations automatically.
