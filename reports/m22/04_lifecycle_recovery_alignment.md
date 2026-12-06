# M22 Lifecycle Recovery Alignment

## `server/src/controllers/lifecycleRecovery.test.js`

- **`TS-LR-04` (`initialize preserves ttlMonitorDisabled for unexpired QUIESCED/CAPTURING backup sessions`):**
  - Updated `doc.status` expectation to `BACKUP_LEASE_STATUS.RECOVERY_REQUIRED` while preserving `ttlMonitorDisabled: true` and `leaseId: 'crash-session-123'`.
- **`TS-LR-05` (`initialize auto-recovers expired lease and re-enables TTLMonitor`):**
  - Updated expectations to `doc.status === BACKUP_LEASE_STATUS.RECOVERY_REQUIRED`, `doc.ttlMonitorDisabled === true`, and `doc.leaseId === 'dead-session-456'` (fail-closed until explicit `recover()`).
- **Verification:** `6/6` tests passed in `lifecycleRecovery.test.js` (included in Stage A+B `8/8` files, `84/84` tests, exit code `0`).
