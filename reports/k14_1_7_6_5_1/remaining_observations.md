# Remaining Observations

1. **OBS-01 (Queue Max 500):** `UPLOAD_ADMISSION_BOUNDS.MAX_QUEUE = 500` is outside the documented `50`-waiter resource profile in `docs/deployment/resource-requirements.md` (non-blocking).
2. **OBS-02 (Staging Security Parity):** `docker-compose.staging.yml` omits `user`, `security_opt`, and `cap_drop` on `server` (non-blocking).
3. **OBS-03 (Live Host Telemetry):** `180 MiB` RSS and `15 MiB` kernel memory are analytical estimates; operators must verify `docker stats` and `memory.events` on the target host.
4. **OBS-04 (F-04):** `scripts/migrateHistoricalStorageJournalRetention.js` remains `BLOCKED BY EXTERNAL MIGRATION REQUIREMENT`.
