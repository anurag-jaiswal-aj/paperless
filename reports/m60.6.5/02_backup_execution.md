# M60.6.5 — Backup Execution

- **Command**: M60.6.4-validated `spawnSync` wrapper deriving `MC_HOST_paperless` in-memory and invoking `node /backup/scripts/backup.mjs` once.
- **Exit Code**: `4`
- **Output**:
  ```
  Checking service readiness at http://server:5000/api/health/ready
  Acquiring system quiescence...
  Failed to acquire quiescence: status 404
  ```
- **Action**: Stopped immediately per failure policy without retrying or modifying configuration.
