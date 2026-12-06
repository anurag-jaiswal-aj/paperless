# M50 — Schema Compatibility & Risk Assessment

## 1. High-Impact Models Audited
- `server/src/models/user.js` (`email` unique index)
- `server/src/models/form.js` (`status`, `deletionProgress.stage` enums)
- `server/src/models/question.js` (`type` enum)
- `server/src/models/response.js` (`commitStatus` enum, `{ formId: 1, idempotencyKey: 1 }` partial unique index)
- `server/src/models/storageJournal.js` (`operationId` unique index, `vacuumAt` TTL index, `status`/`type` enums)
- `server/src/models/submissionReservation.js` (`leaseId` unique index, `vacuumAt` TTL index, multiple status enums)
- `server/src/models/backupLease.js` (`_id: 'singleton'`, `status` enum)
- `server/src/models/instanceLease.js` (`_id: 'app_server_instance'`, `status` enum)

None of the 8 schemas set `autoIndex: false`; Mongoose's default `autoIndex: true` runs index builds on startup.

## 2. Classification of 10 Migration Categories

| Category | Safety Posture | Evidence / Rationale |
|---|---|---|
| 1. Additive schema changes (optional/defaulted) | **SAFE** | Old/new versions coexist if new code tolerates missing fields on old docs. |
| 2. Field renaming | **UNSAFE** | Requires expand-and-contract (dual-write, backfill, switch reads, drop). |
| 3. Field removal | **UNSAFE** | Breaks old app versions if still read/written or `required: true`. |
| 4. Type changes | **UNSAFE** | Requires expand-and-contract with new typed field. |
| 5. Required-field additions | **UNSAFE** | Existing docs & old-app writes fail Mongoose `ValidationError`. |
| 6. Enum & validation changes | **UNSAFE** | Narrowing breaks existing docs; widening breaks old-app `save()`. |
| 7. Data backfills | **SAFE WITH CONDITIONS** | Safe only if batched, idempotent, and lease-protected. |
| 8. Index creation & removal | **SAFE WITH CONDITIONS** | `autoIndex: true` can fail on duplicate data or block startup on large collections. |
| 9. Relationship changes | **UNSAFE** | Requires dual-write/sync during transition. |
| 10. Large collection transformations | **UNSAFE** | Inline transforms risk timeouts/OOM; must be batched and respect TTL/lease invariants. |
