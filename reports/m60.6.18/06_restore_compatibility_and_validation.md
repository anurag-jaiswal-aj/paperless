# M60.6.18 — Restore Compatibility and Validation

- `restoreTooling.test.js` (`32/32` passed) verifies:
  - Valid empty-bucket manifest with matching `emptyInventorySha256` is accepted.
  - Tampered `emptyInventorySha256` is rejected with `MANIFEST_INVALID`.
  - Historical manifests missing `objects/` without `artifacts.objects` remain rejected (`MANIFEST_INVALID`).
