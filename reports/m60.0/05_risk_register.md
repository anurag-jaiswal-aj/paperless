# M60.0 — Risk Register

| ID | Severity | Description | Mitigation |
| :--- | :--- | :--- | :--- |
| **R-M60-01** | **HIGH** | Running `migrate.js migrate` while `server` is running risks startup/migration race. | Gate 5 explicitly stops `server` and `client` before `migrate.js migrate`. |
| **R-M60-02** | **MEDIUM** | Taking a backup mid-migration could capture stale locks/checkpoints. | Gate 4 runs only before Gate 5 (clean state) and Gate 8 runs only after Gate 6/7 (clean `applied` state). |
| **R-M60-03** | **LOW** | `paperless-m49-lock-test` bucket retains 15 M49 objects. | Keep staging bucket isolated from M60 synthetic bucket. |
