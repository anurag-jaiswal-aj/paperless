# M60.7.1 — Prechange Integrity and Gate 5 Failure

- **Gate 5 failure**: `node scripts/migrate.js apply --target-db paperless_staging --confirm-migrate=YES` exited `1` (`MODULE_NOT_FOUND: Cannot find module '/app/scripts/migrate.js'`).
- **Handover SHA-256**: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` — intact.
- **`.env.staging` mode**: `600`; **`git diff --check`**: exit `0`.
