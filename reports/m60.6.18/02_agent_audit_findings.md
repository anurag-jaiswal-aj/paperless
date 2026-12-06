# M60.6.18 — Agent Audit Findings

- `createMockFs` in `restoreTooling.test.js` resolves paths with `path.resolve(filePath)`, so `filesMap` keys must be `path.resolve(VALID_TARGET_DIR, ...)`.
- `backup/scripts/backup.mjs` distinguishes empty buckets from failed/missing buckets via `mc ls --recursive --json` (`MC_MIRROR_FAILED` on nonzero exit or malformed JSON).
