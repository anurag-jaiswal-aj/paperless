# M50 — Migration Framework Architecture Recommendation

1. **Immutable, Ordered Migrations:** Numbered/timestamped ESM migration files (`server/src/migrations/YYYYMMDDHHMMSS_description.mjs`) with SHA-256 checksums.
2. **Persistent History & Atomic Locking:**
   - `schema_migrations` collection recording `migrationId`, `checksum`, `status` (`RUNNING` | `APPLIED` | `FAILED`), `startedAt`, `appliedAt`, `ownerId`.
   - Atomic claim via `findOneAndUpdate` / unique `migrationId` index (or dedicated migration lease) so concurrent instances cannot run the same migration.
3. **Startup Compatibility Gate:** `server.js` checks `schema_migrations` at startup (after `acquireInstanceLease`) and **fails closed** if pending or `FAILED` migrations exist, or if a checksum mismatch is detected.
4. **Forward-Only + Expand-and-Contract:** Prefer forward-only migrations; never rely on destructive down-migrations in production (use `restore.mjs` pre-upgrade backups for rollback).
5. **MongoDB Transaction Realism:** Multi-document transactions require replica-set topology (already verified by `verifyReplicaSetTopology` in `server.js`), but large backfills and index builds cannot run inside a single transaction and must be idempotent/batched.
6. **Disable `autoIndex` in Production:** Set `autoIndex: false` or manage index creation explicitly through migrations.
