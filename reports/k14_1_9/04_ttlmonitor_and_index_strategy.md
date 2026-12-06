# TTLMonitor and Index Strategy

- Keep `idx_storage_journal_ttl_vacuum` (`{ vacuumAt: 1 }, expireAfterSeconds: 0`) intact.
- Upgrade all app instances to K.14.1.7+ before running `--apply`.
- Setting `vacuumAt: null` inside `withRequiredTransaction` immediately removes `COMMITTED` records from `TTLMonitor` eligibility.
