# M60.6.6 — Backup Quiescence Request Contract (Agent A)

- **URL**: `POST http://server:5000/api/admin/quiescence/acquire` (`backup.mjs:229-232`).
- **Headers**: `'Content-Type': 'application/json'`, `Authorization: Bearer ${config.adminToken}` (if set).
- **Payload**: None.
- **Drain / Release**: `POST /api/admin/quiescence/drain` (`L255-259`), `POST /api/admin/quiescence/release` (`L355-359`).
