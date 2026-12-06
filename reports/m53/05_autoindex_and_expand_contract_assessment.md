# M53 — `autoIndex: false` & Expand-and-Contract Assessment

- **Transitioning to `autoIndex: false`:**
  - Existing installations retain their already-created indexes.
  - Fresh deployments **must** run an initial baseline index migration before `server.js` starts (with `SCHEMA_COMPATIBILITY_MODE=enforce` or explicit `migrate.js migrate`).
  - Tests using `replSetHelper.js` already call `Model.createIndexes()` explicitly.
- **Expand-and-Contract:** Add new indexes/optional fields before code depends on them; backfill batched; switch reads/writes; drop obsolete indexes/fields only after old app versions are retired.
