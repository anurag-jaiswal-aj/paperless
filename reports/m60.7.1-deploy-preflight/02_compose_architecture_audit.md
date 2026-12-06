# M60.7.1-DEPLOY-PREFLIGHT — Compose Architecture Audit

- `docker-compose.staging.yml` targets `server` (`paperless-server-staging`, `build.context: ./server`, `server/Dockerfile`).
- `--no-deps` prevents recreating `mongo`, `minio`, or `minio-init`, but assumes `mongo` and `minio` are already running and healthy.
