# Lease Acquisition, Renewal, and Release Audit

- `acquireMigrationLease`: Conditional `findOneAndUpdate` incrementing `fenceEpoch`.
- `renewMigrationLease`: Conditional `findOneAndUpdate` matching `ownerId`, `fenceEpoch`, `expiresAt > now`.
- `releaseMigrationLease`: Conditional `deleteOne` matching `ownerId`, `fenceEpoch`.
