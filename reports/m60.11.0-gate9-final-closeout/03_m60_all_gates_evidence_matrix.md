# M60.11.0 — M60 All Gates Evidence Matrix

| Gate | Objective | Evidence | Agent D | Status |
| :--- | :--- | :--- | :--- | :--- |
| Gate 1–3 | Staging env, startup, synthetic seed | M60.5.5 | PASS | CLOSED |
| Gate 4 | Coordinated pre-migration backup | `backup-2026-12-05T10-25-07-671Z-bf9aaf3e` | PASS | CLOSED |
| Gate 5 | Managed-index migration | `000001_baseline_indexes` applied (`reports/m60.7.4-gate5-closeout/`) | PASS | CLOSED |
| Gate 6 | Startup compatibility enforcement | `managed` + `enforce` (`COMPATIBLE`, `200`) (`reports/m60.8.2-managed-index-startup-fix/`) | PASS | CLOSED |
| Gate 7 | Application behavior & 25 indexes | 25 baseline indexes + `67/67` tests (`reports/m60.9.0-gate7-application-index-verification/`) | PASS | CLOSED |
| Gate 8 | Migration-aware backup & restore | `backup-2026-12-06T05-31-43-372Z-73a0d68d` + isolated restore (`reports/m60.10.0-gate8-backup-restore-validation/`) | PASS | CLOSED |
| Gate 9 | Teardown & final evidence review | `reports/m60.11.0-gate9-final-closeout/` | Pending | IN PROGRESS |
