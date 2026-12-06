# M60.6.15 — Preflight and Container Inventory

- **Handover SHA-256**: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (`PROJECT_CONTEXT_HANDOVER.md`) — intact
- **`.env.staging` mode**: `600`; `BACKUP_INTERNAL_TOKEN` count: `0`
- **`git diff --check`**: exit code `0`
- **Pre-recreation containers**:
  - `paperless-server`: `da61dd0d7f8d189e6bfc45751b3f6910b0a2856af458c5b75bfe9fd9a183d341`
  - `paperless-backup-1`: `04af656cc8d530d017223a3259b35dff55b1e9b9eaa98f9895705fc597b28c16`
  - `paperless-mongo-1`: `5a24e6c7ca7b675799df31f7ea587f1610a8d945339715cb71b23aabcfe56423`
  - `paperless-minio-1`: `199c4da4cb33a3bd09d60d08a01b734d551fd7790698d0e5c7fbc68919ce126f`
  - `paperless-client-1`: `338253734cdbcac413a5ad6231bb9fba4a5a035c9f13af67a9a53fe772fd6339`
- **Pre-recreation DB & spool**: `users: 1`, `forms: 1`, `questions: 3`, `responses: 1`; `/backup/spool` empty.
