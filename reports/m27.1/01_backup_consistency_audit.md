# M27.1 Backup Consistency Audit

Inspected `backup/scripts/backup.mjs`, `server/src/routes/quiescenceRoutes.js`, `server/src/controllers/quiescenceController.js`.

## Concrete Defects Found
1. **Auth Token Mismatch:** `backup.mjs:99` read `ADMIN_TOKEN`, whereas `quiescenceController.js:111-191` validates `Bearer <BACKUP_INTERNAL_TOKEN>`.
2. **Missing `leaseId` on Release:** `backup.mjs:183-191` never parsed `leaseId` from `acquire` response, and `release` (`241-244`) sent no `{ leaseId }` body (`400 Bad Request`).
3. **Missing Drain Step:** `backup.mjs` never called `POST /api/admin/quiescence/drain` with `{ leaseId }` before `mongodump`.
4. **Incomplete Manifest & No Completion Marker:** `buildManifest` (`106-136`) did not verify `files.length > 0` or `mongo/` + `objects/` presence, and no completion marker was written.
5. **No `SIGINT`/`SIGTERM` Handler:** Interruption after `acquire` exited without releasing quiescence.
