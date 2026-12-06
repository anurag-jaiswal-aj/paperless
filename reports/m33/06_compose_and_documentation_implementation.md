# M33 Compose and Documentation Implementation

## Changes Made
1. **`docker-compose.yml` (`backup` service):**
   - Added `MC_CONFIG_DIR=/tmp/mc-config` to `backup.environment` so `mc` writes its configuration/alias state to the writable `/tmp` `tmpfs` mount while keeping `read_only: true` and `user: "10001:10001"` intact.
   - Verified alignment of `BACKUP_DIR=/backup/spool`, `backup_spool:/backup/spool`, and `tmpfs: /tmp:mode=1777,size=128M`.
2. **`docs/operations/self-hosting-runbook.md`:**
   - Added `MC_CONFIG_DIR` to the environment variables table and clarified `BACKUP_DIR`.
   - Added a `Runtime Storage & Security Contract (backup Service)` subsection under Section 5 documenting:
     - Persistent backup artifact storage (`backup_spool` → `/backup/spool`)
     - Temporary working storage (`tmpfs` → `/tmp`)
     - `MC_CONFIG_DIR` (`/tmp/mc-config`)
     - Restore target data (`mongo_data` & `minio_data`)

## Verification
- Inspected `docker-compose.yml` and `docs/operations/self-hosting-runbook.md` after edits.
- Did not start Compose services or containers, per instructions.
