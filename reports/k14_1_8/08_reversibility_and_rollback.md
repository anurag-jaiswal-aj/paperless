# Reversibility and Rollback

- **Not Reversible Without Pre-Migration Export:** Setting `vacuumAt: null` permanently overwrites the original `Date` value.
- **Cannot Reconstruct:** Original `vacuumAt` timestamps cannot be reliably reconstructed from `createdAt` or `updatedAt`.
- **Mitigation:** Before executing the migration in a future authorized phase, export a metadata ledger (`{ _id, operationId, vacuumAt }`) of all matching documents if rollback capability is required.
