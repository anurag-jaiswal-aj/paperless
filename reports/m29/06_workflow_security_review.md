# M29 Workflow Security Review

- Least-privilege `permissions: contents: read` enforced in both `ci.yml` and `dependency-audit.yml`.
- `persist-credentials: false` set on all `actions/checkout` steps.
- `pull_request` (not `pull_request_target`) used; no secrets exposed to fork PRs.
- All CI gates preserved (`lint`, `format:check`, `build:client`, `test:client`, `test:server`).
- `dependency-audit.yml` runs read-only `npm audit --audit-level=high` on weekly schedule and `workflow_dispatch`.
