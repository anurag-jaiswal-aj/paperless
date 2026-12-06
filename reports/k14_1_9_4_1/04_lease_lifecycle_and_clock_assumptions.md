# Lease Lifecycle and Clock Assumptions

- `acquireMigrationLease`, `renewMigrationLease`, and `releaseMigrationLease` are all conditionally fenced by `ownerId` and `fenceEpoch`.
- Expiration uses application-clock `new Date()` (`expiresAt: { $gt: now }`), assuming bounded clock skew relative to `DEFAULT_LEASE_TTL_MS = 60000`.
