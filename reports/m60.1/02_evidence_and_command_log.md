# M60.1 — Evidence & Command Log

| Command | Exit Code | Key Observed Output |
| :--- | :--- | :--- |
| `shasum -a 256 PROJECT_CONTEXT_HANDOVER.md && git status --short \| wc -l && git diff --check` | `0` | SHA `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`; `160` |
| `ls -la .env*` | `0` | `.env.example`, `.env.m34-staging` (`600`), `.env.staging` (`600`), `.env.staging.example` |
| `docker compose ps -a` | `1` | Missing env var interpolation (`PAPERLESS_INGRESS_SECRET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET`) because `.env` is absent |
| `docker volume ls --filter name=paperless && docker network ls --filter name=paperless` | `0` | 6 `paperless*` volumes, 2 `paperless_staging*` networks |
| `docker ps -a --filter name=paperless --format "table {{.Names}}\t{{.Status}}\t{{.Image}}"` | `0` | `paperless-minio-1` Up (healthy); `minio-init`, `client`, `server`, `mongo` Exited |
