# M60.6.17 — Restore Implementation

- Updated `backup/scripts/restore.mjs` (`verifyManifest`):
  - Preserved `hasMongo` requirement and `objects/` directory existence/symlink/containment checks.
  - When `!hasObjects`, accepts only explicit `manifest.artifacts.objects` with `empty: true`, `dirPresent: true`, `objectCount: 0`, `totalBytes: 0`, and matching `emptyInventorySha256`. Historical manifests missing `objects/` still fail closed.
