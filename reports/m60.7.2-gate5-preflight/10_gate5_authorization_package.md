# M60.7.2 — Gate 5 Authorization Package

**M60.7.2-GATE5-PREFLIGHT — PASS**

- **Migration**: `000001_baseline_indexes`
- **Target DB**: `paperless_staging`
- **Command**:
  ```sh
  docker compose --env-file .env.staging exec -T server node scripts/migrate.js apply --target-db paperless_staging --confirm-migrate=YES
  ```
- **Authorization Required**:
  ```text
  Authorize M60 Gate 5: execute the verified staging migration plan described in reports/m60.7.0/08_proposed_gate5_execution_plan.md.
  ```
