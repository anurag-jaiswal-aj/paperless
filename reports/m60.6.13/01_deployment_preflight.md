# M60.6.13 — Deployment Preflight

- **Handover SHA-256**: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (`PROJECT_CONTEXT_HANDOVER.md`) — intact
- **`.env.staging` mode**: `600`
- **`git diff --check`**: exit code `0`
- **Validated M60.6.12 image**: `paperless-server:m60-6-12-validate` (`sha256:4473c673511b16cc88c146b0ff18c6b8f31e689b43016a8539fe612f88894a1d`, `User=node`, `WorkingDir=/app`)
- **Backup spool (`/backup/spool`)**: empty

## Pre-Deployment Container & Data State
- `/paperless-server` (`05e0797591defb8108fc42f3fb7caad6acbc202a8e405a2982683aa643a1da8f`, `sha256:1366acf086c7a89be51e17b49b9e262212ef956dc3c5b948faf15d73dabf5d6e`): `running starting`, `RestartCount=38`, readiness `HTTP 502`.
- `/paperless-mongo-1` (`5a24e6c7ca7b675799df31f7ea587f1610a8d945339715cb71b23aabcfe56423`): `running healthy`, `RestartCount=0`, volume `paperless_mongo_data`.
- `/paperless-minio-1` (`199c4da4cb33a3bd09d60d08a01b734d551fd7790698d0e5c7fbc68919ce126f`): `running healthy`, `RestartCount=0`, volume `paperless_minio_data`.
- **`paperless_staging` counts**: `users: 1`, `forms: 1`, `questions: 3`, `responses: 1`.
