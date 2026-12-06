# M49 — Operation & Approval Gates

All mutating operations below are **BLOCKED** pending explicit user authorization.

| Gate | Operation | Scope / Target | Risk & Rollback | Approval Required |
|---|---|---|---|---|
| G1 | `docker compose -f docker-compose.staging.yml build backup` | Local `paperless-backup:latest` image | Low; rebuilds backup image only. | **Yes** |
| G2 | `docker compose -f docker-compose.staging.yml up -d minio minio-init` | Staging `minio` container | Low; starts staging MinIO only (no MongoDB/app). | **Yes** |
| G3 | Create dedicated test bucket `paperless-m49-lock-test` | Staging MinIO | Low; isolated from `paperless-staging`. | **Yes** |
| G4 | Create/delete test lock objects (`_locks/m49-lock-test-{1,2}.lock.json`) | `paperless-m49-lock-test` | Low; synthetic lock objects only. | **Yes** |
| G5 | Execute synthetic replication (`replicate.mjs` on `m49-rep-test-<ts>`) | `paperless-m49-lock-test` | Low; synthetic payload only. | **Yes** |
| G6 | Remove test-created objects & `paperless-m49-lock-test` bucket | `paperless-m49-lock-test` | Low; never touches `paperless-staging` or volumes. | **Yes** |
