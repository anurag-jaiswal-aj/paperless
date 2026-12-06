# M24 Consolidated Findings & Capability Inventory

## 1. Capability Inventory

- **Forms:** Create/edit/publish/close/duplicate, 11 question types, conditional visibility, validation, scheduling/limits, custom confirmation, preview/sharing — **Verified complete** (UX/a11y polish items noted in M24).
- **Responses:** Public submission, validation, search/date filtering, pagination, analytics & AI insights, CSV/JSON export, file preview/download, individual & bulk deletion, storage cleanup & reconciliation — **Verified complete** (export double-click/URL-revoke & untracked `setImmediate` email noted).
- **Platform:** Auth/ownership, CSRF/origin validation, rate limiting, `StorageJournal` + reconciliation, `RECOVERY_REQUIRED` fail-closed quiescence, `/health/ready`, graceful shutdown, full CI (`npm run test:server` + `test:client`) — **Verified complete**.

## 2. Severity Summary

- **Critical:** 0
- **High:** 3 (all Frontend UX/A11y: `Dashboard.jsx` `creatingForm` double-submit, `Responses.jsx` `exporting` double-click + `URL.revokeObjectURL`, `FormBuilder.jsx` AI modals dialog semantics & error close)
- **Medium:** 8 (6 Frontend UX/A11y, 1 Backend `setImmediate` email tracking, 1 Ops `.env.example`/`docker-compose.yml` default secrets)
- **Low:** 6
