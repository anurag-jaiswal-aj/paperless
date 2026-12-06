# M60.4 — Gate 3 Plan Extraction

- **Source**: `reports/m60.0/04_gated_execution_plan.md` (Gate 3).
- **Objective**: Seed synthetic forms/users/responses in staging `<db_name>` (non-destructive) so Gate 4 (pre-migration backup) and Gate 5 (`000001_baseline_indexes` migration) have realistic synthetic data.
- **Dependent Gates**: Gate 4 (Coordinated pre-migration backup) and Gate 5 (Managed-index migration).
