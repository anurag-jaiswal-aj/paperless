# M60.6.18 — MinIO Inventory and Empty Bucket Contract

- `mc ls --recursive --json <alias>/<bucket>` must exit `0` and parse cleanly (`parseMcLsJson`).
- Missing/inaccessible buckets or malformed JSON fail closed with `MC_MIRROR_FAILED` (exit `6`) and never publish `BACKUP_COMPLETE.json`.
- Empty buckets (`objectCount === 0`) are recorded in `manifest.artifacts.objects` with `emptyInventorySha256`.
