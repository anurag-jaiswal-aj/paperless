# M60.6.7 — Phase 4: Rebuild and Verification (FAILED)

- **Timestamp**: 2026-12-02T17:19:21Z
- **Command executed**: `docker compose --env-file .env.staging up -d --build --no-deps server`
- **Build result**: `paperless-server:latest` built (`sha256:1366acf086c7a89be51e17b49b9e262212ef956dc3c5b948faf15d73dabf5d6e`) and container `05e0797591defb8108fc42f3fb7caad6acbc202a8e405a2982683aa643a1da8f` recreated.
- **`--no-deps` isolation**: `paperless-mongo-1` and `paperless-minio-1` remained `running` and `healthy`, untouched.

## Startup Failure

After the 30-second single-instance lease quarantine cooldown expired, `paperless-server` acquired the lease and immediately crashed with:

```text
FATAL: Schema compatibility gate failed: Failed to read migrations directory /app/migrations: ENOENT: no such file or directory, scandir '/app/migrations'
```

- `http://127.0.0.1:5000/api/health/ready` returned `HTTP 502` (`502 Bad Gateway` from nginx).
- `docker exec paperless-server grep -n "quiescence" /app/src/server.js` could not run because the container is in a `restarting` state.

## Root Cause

The `Dockerfile` for `server` copies `package*.json`, `node_modules`, and `src`, but does not copy `migrations` into `/app/migrations`. The current repository source requires `/app/migrations` at startup for the schema compatibility gate.
