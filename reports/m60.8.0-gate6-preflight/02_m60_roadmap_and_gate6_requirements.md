# M60.8.0 — M60 Roadmap and Gate 6 Requirements (Agent A)

- **Authoritative Source**: `reports/m60.0/04_gated_execution_plan.md` (line 9).
- **Gate 6 Purpose**: Startup compatibility verification — start `server` with `INDEX_MANAGEMENT_MODE=managed` (which sets `autoIndex: false` and forces `SCHEMA_COMPATIBILITY_MODE=enforce`), verify `checkSchemaCompatibility` passes with `COMPATIBLE` under `enforce`, and verify `/api/health/ready` returns `HTTP 200`.
- **Gate 5 Prerequisite**: Satisfied (`000001_baseline_indexes` applied, `M60 Gate 5 — CLOSED`).
