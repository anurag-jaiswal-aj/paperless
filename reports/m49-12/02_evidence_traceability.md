# M49.12 — Evidence Traceability

| Documentation Claim | Source Evidence |
|---|---|
| `conditional-put-only` default & `LOCK_CONFLICT` (`8`) | `backup/scripts/remoteLock.mjs`, `backup/scripts/replicate.mjs`, M49.7/M49.8 |
| Tested MinIO ignores `DeleteObject.IfMatch` | M49.5 Case 5 (`reports/m49-5/02_provider_semantics_and_test_results.md`) |
| `aws-s3` endpoint policy & operator-asserted trust | M49.8 (`reports/m49-8/02_provider_identity_and_configuration_audit.md`) |
| Live MinIO lock + replication + hash verification | M49.10 (`reports/m49-10/01_live_validation_results.md`), M49.11 (`reports/m49-11/03_replication_and_lock_integrity.md`) |
| `paperless-m49-lock-test` (15 objects, 1,794 B) deferred | M49.11 (`reports/m49-11/02_complete_bucket_inventory.md`, `04_cleanup_manifest_and_risk_assessment.md`) |
