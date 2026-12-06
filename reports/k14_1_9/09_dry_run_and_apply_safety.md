# Dry-Run and Apply Safety

- **Dry-Run:** Default mode; performs zero writes and creates no collections/indexes.
- **Apply Safeguards:** Requires `apply: true`, `mode: 'APPLY'`, matching `databaseName`, non-empty `migrationId`, `targetCollection: 'storage_operations'`, and rejects production targets unless `allowProduction: true`.
