# M60.6.18 — Mock Filesystem Failure Root Cause

- `accepts a valid empty-bucket backup manifest with matching emptyInventorySha256` failed with `ENOENT` because `filesMap` used relative keys (`'manifest.json'`) instead of `path.resolve(VALID_TARGET_DIR, 'manifest.json')`.
- Fixed both empty-bucket tests in `server/src/services/restoreTooling.test.js` to use `path.resolve(VALID_TARGET_DIR, ...)`.
