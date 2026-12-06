# M60.6.16 — Invocation and Alias Verification

- Executed inside `paperless-backup-1` via `node -e` deriving `MC_HOST_paperless` in memory from `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` (`encodeURIComponent`), passed only to `spawnSync("node", ["/backup/scripts/backup.mjs"])`. No credentials printed or persisted.
