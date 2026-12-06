# M60.6.21 — Atomic Destination and Collision Safety

- Local `backup.mjs` validates `config.backupDir` via `fs.lstat`, allocates unique `backup-<ISO>-<uuid8>`, and rejects `targetBackupDir` collisions (`DESTINATION_EXISTS`).
