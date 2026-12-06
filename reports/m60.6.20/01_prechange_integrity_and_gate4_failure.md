# M60.6.20 — Prechange Integrity and Gate 4 Failure

- **Handover SHA-256**: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` — intact.
- **`.env.staging` mode**: `600`.
- **`git diff --check`**: exit code `0`.
- **Gate 4 failure**: `backup.mjs` exited `2` (`DESTINATION_EXISTS`) because `/backup/spool` contained the preserved M60.6.16 directory `backup-2026-12-05T09-55-03-830Z-d2660608`.
