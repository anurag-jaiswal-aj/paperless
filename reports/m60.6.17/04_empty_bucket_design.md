# M60.6.17 — Empty Bucket Design

- Query source bucket inventory via `mc ls --recursive --json` (`parseMcLsJson`).
- Record `manifest.artifacts.objects` (`bucket`, `dirPresent`, `empty`, `objectCount`, `totalBytes`, `emptyInventorySha256`) in `manifest.json` without creating fake payload files.
- Accept empty `objects/` only when `objects/` directory exists on disk, `mc mirror` succeeded, and `sourceInventory.objectCount === 0`.
- Reject when `sourceInventory.objectCount > 0` and `objectFiles.length !== sourceInventory.objectCount`.
