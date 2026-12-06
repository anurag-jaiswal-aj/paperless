# M27 Risk & Limitation Register

1. **No Live Docker / `mongodump` / `mc` Execution:** Backup and restore scripts were verified with mocked command adapters and temporary fixtures only; `mongodump` and `mc` binaries must be present in the operator's `backup` image/environment.
2. **Untracked `setImmediate` Email (`responseController.js:1164`):** Best-effort post-commit notification emails are not drained during graceful shutdown; carried forward to M28.
3. **Mutable `:latest` Tags:** Documented in `docs/operations/self-hosting-runbook.md` for operator pinning during upgrades.
