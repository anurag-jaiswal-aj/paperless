# M60.6.17 — Restore and Historical Compatibility Audit (Agent B)

- `verifyManifest()` in `backup/scripts/restore.mjs` required `hasObjects === true`, rejecting valid empty-bucket backups.
- Historical backups remain 100% compatible with `version: 1` manifests.
