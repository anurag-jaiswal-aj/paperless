# M60.6.13 — Staging Data and Volume Preservation

- **`paperless-mongo-1`**: `5a24e6c7ca7b675799df31f7ea587f1610a8d945339715cb71b23aabcfe56423` (unchanged, `running healthy`, `RestartCount=0`, volume `paperless_mongo_data`).
- **`paperless-minio-1`**: `199c4da4cb33a3bd09d60d08a01b734d551fd7790698d0e5c7fbc68919ce126f` (unchanged, `running healthy`, `RestartCount=0`, volume `paperless_minio_data`).
- **`paperless_staging` counts**: `users: 1`, `forms: 1`, `questions: 3`, `responses: 1` (unchanged).
- **`/backup/spool`**: empty.
- **`.env.staging` mode**: `600`.
- **Handover SHA-256**: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (unchanged).
- **`git diff --check`**: exit code `0`.
