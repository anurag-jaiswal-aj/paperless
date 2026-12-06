# M60.8.0 — Gate 6 Requirements Matrix

| Requirement | Authoritative source | Current implementation | Existing test evidence | Gap | Proposed action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `INDEX_MANAGEMENT_MODE=managed` disables `autoIndex` & forces `enforce` | `reports/m60.0/04_gated_execution_plan.md` | **SATISFIED** (`server.js`, `schemaCompatibilityGate.js`) | `schemaCompatibilityGate.test.js` (6/6) | None in code | Enable in staging (`.env.staging` or Compose) after authorization |
| `checkSchemaCompatibility` passes `COMPATIBLE` under `enforce` | `reports/m60.0/04_gated_execution_plan.md` | **SATISFIED** (`000001_baseline_indexes` applied) | `schemaCompatibilityGate.test.js` (6/6) | Not yet exercised on live staging | Recreate `server` with `--no-deps` and verify startup logs |
| `/api/health/ready` returns `HTTP 200` | `reports/m60.0/04_gated_execution_plan.md` | **SATISFIED** | Verified in M60.7.3 | Not yet verified under `managed`/`enforce` | Verify `HTTP 200` after `server` recreation |
