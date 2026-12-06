# M27.1 Risk & Limitation Register

1. **`mongodump`, `mongorestore`, and `mc` Binaries:** Not installed in `backup/Dockerfile` (documented as runtime prerequisites); must be present in extended runtime images or host PATH.
2. **No Live Infrastructure Execution:** Live Docker Compose, MongoDB, and MinIO backup/restore were not executed in M27.1.
3. **Non-Atomic Cross-System Restore:** If `mongorestore --drop` succeeds and `mc mirror --overwrite` fails, the target is left in a partial state requiring manual operator recovery.
4. **Untracked `setImmediate` Email (`responseController.js:1164`):** Carried forward to M28.
