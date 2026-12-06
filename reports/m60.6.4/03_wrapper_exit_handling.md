# M60.6.4 — Wrapper Exit Handling

Hardened `spawnSync` wrapper:
```bash
docker compose --env-file .env.staging exec -T -e MINIO_BUCKET=paperless-staging backup node -e '
  const { spawnSync } = require("node:child_process");
  const u = new URL(process.env.S3_ENDPOINT || "http://minio:9000");
  const mcHost = `${u.protocol}//${encodeURIComponent(process.env.S3_ACCESS_KEY_ID)}:${encodeURIComponent(process.env.S3_SECRET_ACCESS_KEY)}@${u.host}`;
  const r = spawnSync("node", ["/backup/scripts/backup.mjs"], {
    stdio: "inherit",
    env: { ...process.env, MC_HOST_paperless: mcHost }
  });
  if (r.error) { console.error(r.error.message); process.exit(1); }
  if (r.signal) { console.error(`Terminated by signal: ${r.signal}`); process.exit(1); }
  process.exit(typeof r.status === "number" ? r.status : 1);
'
```
- Explicit `r.error` handling, explicit `r.signal` failure, and `typeof r.status === "number" ? r.status : 1`.
