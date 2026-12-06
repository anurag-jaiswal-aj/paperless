# M60.6.14 — Current Staging Integrity

- **Handover SHA-256**: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (`PROJECT_CONTEXT_HANDOVER.md`) — intact
- **`.env.staging` mode**: `600`
- **`git diff --check`**: exit code `0`
- **Containers**:
  - `paperless-server` (`da61dd0d7f8d189e6bfc45751b3f6910b0a2856af458c5b75bfe9fd9a183d341`): `running healthy`, `RestartCount=0`
  - `paperless-mongo-1` (`5a24e6c7ca7b675799df31f7ea587f1610a8d945339715cb71b23aabcfe56423`): `running healthy`, `RestartCount=0`
  - `paperless-minio-1` (`199c4da4cb33a3bd09d60d08a01b734d551fd7790698d0e5c7fbc68919ce126f`): `running healthy`, `RestartCount=0`
  - `paperless-client-1` (`338253734cdbcac413a5ad6231bb9fba4a5a035c9f13af67a9a53fe772fd6339`): `running healthy`, `RestartCount=0`
- **Readiness (`http://127.0.0.1:5000/api/health/ready`)**: `HTTP 200` (`database: connected`, `storage: connected`)
- **`paperless_staging` counts**: `users: 1`, `forms: 1`, `questions: 3`, `responses: 1`
- **`/backup/spool`**: empty
