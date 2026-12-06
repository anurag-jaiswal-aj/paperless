# M60.6.13 — Startup and Migration Verification

- **Command**: `docker compose --env-file .env.staging up -d --no-deps --build server` (exit code `0`)
- **Previous container ID**: `05e0797591defb8108fc42f3fb7caad6acbc202a8e405a2982683aa643a1da8f`
- **New container ID**: `da61dd0d7f8d189e6bfc45751b3f6910b0a2856af458c5b75bfe9fd9a183d341`
- **New image ID**: `sha256:d6b5b12b2b187b37047d4267ab299906d9a1480acf11b92d194e0c635841d9b5`
- **Created**: `2026-12-05T09:41:47.692475843Z`
- **State**: `running healthy`, `RestartCount=0`

## Migration & Startup Behavior
- `db.connected`: `✅ MongoDB Connected: mongo (topology=ReplicaSetWithPrimary, replicaSet=rs0)`
- `instance_lease.acquired`: acquired single-instance deployment lease
- `startup.schema_compatibility_checked`: `Schema compatibility gate: LEGACY_UNMANAGED` (`mode=legacy`, `appliedCount=0`) — read-only compatibility check passed with no `ENOENT` on `/app/migrations`.
- `server.started`: `Server running in production mode on port 5000`
