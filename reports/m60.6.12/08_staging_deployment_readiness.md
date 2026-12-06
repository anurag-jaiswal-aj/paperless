# M60.6.12 — Staging Deployment Readiness

- **Suitability**: The validated image (`paperless-server:m60-6-12-validate`, `sha256:4473c673511b16cc88c146b0ff18c6b8f31e689b43016a8539fe612f88894a1d`) resolves the `/app/migrations` `ENOENT` startup failure and includes current repository source (including `/api/admin/quiescence` routes).
- **Staging isolation**: `paperless-mongo-1` and `paperless-minio-1` remain `running healthy` and untouched.
- **Proposed next staging command** (requires separate explicit authorization; not executed):
  ```sh
  docker compose --env-file .env.staging up -d --no-deps --build server
  ```
