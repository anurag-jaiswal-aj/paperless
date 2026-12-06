# Reversibility and Rollback

- **Not Reversible Without Pre-Migration Ledger:** Overwriting `vacuumAt` to `null` destroys the original `Date`.
- **Ledger Requirement:** If rollback is required, record `{ _id, operationId, previousVacuumAt, status, migrationId }` in a controlled migration ledger prior to mutation.
