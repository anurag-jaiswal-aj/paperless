# M60.2 — Exact Proposed Commands for Gate 2 (Not Executed)

Once `PAPERLESS_INGRESS_SECRET` is configured and Gate 2 is explicitly authorized:

```bash
# 1. Verify Compose config/state
docker compose --env-file .env.staging ps -a

# 2. Start staging services (preserving existing volumes and healthy MinIO)
docker compose --env-file .env.staging up -d

# 3. Verify readiness endpoint
curl -fsS http://localhost:8080/api/health/ready
```
