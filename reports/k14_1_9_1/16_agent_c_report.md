# Agent C Report — Migration Engine & CLI Security

**Agent ID:** `123d6d9d-61cb-4d9a-a88d-44d263b240ca`
**Mode:** Strictly Read-Only Inspection

- Dry-run performs zero writes and creates no ledger/lease collections.
- Apply-mode requires `apply: true`, `mode: 'APPLY'`, matching `databaseName`, `migrationId`, `targetCollection: 'storage_operations'`, and `allowProduction: true` for production.
