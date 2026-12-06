# M53 — Query & Correctness Dependencies

- **Correctness-Essential Indexes:**
  - Unique constraints (`User.email`, `Response.{formId, idempotencyKey}`, `StorageJournal.operationId`, `SubmissionReservation.leaseId`, `DeletionCleanupJob.formId`, `LoginAccount.key`, `LoginPair.key`).
  - TTL indexes (`expireAfterSeconds: 0` on `StorageJournal.vacuumAt`, `SubmissionReservation.vacuumAt`, `DeletionCleanupJob.vacuumAt`, `LoginAccount.expiresAt`, `LoginPair.expiresAt`).
- **Impact of `autoIndex: false` Without Initial Index Migration:**
  - Fresh deployments would lose unique-constraint enforcement (allowing duplicate emails, duplicate idempotent responses, duplicate cleanup jobs) and TTL expiration, and all queries would degrade to `COLLSCAN`.
