# M60.6.3 — Alias Derivation & Authorization Checkpoint

- **Source Alias**: `MC_HOST_paperless` derived in-memory inside `paperless-backup-1` from `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_ENDPOINT` (`http://<encoded_key>:<encoded_secret>@<host>`), passed only to `node /backup/scripts/backup.mjs` (never persisted or printed).
- **Exact Redacted Invocation**:
  ```bash
  docker compose --env-file .env.staging exec -T -e MINIO_BUCKET=paperless-staging backup node -e '
    const { spawnSync } = require("node:child_process");
    const u = new URL(process.env.S3_ENDPOINT || "http://minio:9000");
    const mcHost = `${u.protocol}//${encodeURIComponent(process.env.S3_ACCESS_KEY_ID)}:${encodeURIComponent(process.env.S3_SECRET_ACCESS_KEY)}@${u.host}`;
    const r = spawnSync("node", ["/backup/scripts/backup.mjs"], {
      stdio: "inherit",
      env: { ...process.env, MC_HOST_paperless: mcHost }
    });
    process.exit(r.status ?? 1);
  '
  ```
- **Status**: Paused at Phase 3 awaiting explicit operator authorization.
