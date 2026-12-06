# M60.6.13 — Compose and Image Identity Audit (Agent A)

- **Compose command**: `docker compose --env-file .env.staging up -d --no-deps --build server`
- **Scope**: Limited strictly to `server` (`paperless-server-staging`, `build.context: ./server`, `server/Dockerfile`).
- **`--no-deps` guarantee**: `mongo`, `minio`, and `minio-init` are not recreated, restarted, or checked. `client` and `backup` are untouched.
- **Volumes**: `server` has no persistent volumes (`read_only: true`, `tmpfs: /tmp`); `paperless_mongo_data` and `paperless_minio_data` are untouched.
