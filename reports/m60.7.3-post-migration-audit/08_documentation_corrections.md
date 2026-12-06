# M60.7.3 — Documentation Corrections

- `reports/m60.7.0/08_proposed_gate5_execution_plan.md` and `reports/m60.7.2-gate5-preflight/06_exact_migration_command_contract.md` referenced `apply --target-db paperless_staging --confirm-migrate=YES`.
- Canonical CLI syntax is `node scripts/migrate.js migrate --db-uri="$MONGO_URI" --db-name=paperless_staging --confirm-migrate`.
