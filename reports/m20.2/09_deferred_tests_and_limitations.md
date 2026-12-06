# 09 — Deferred Tests and Limitations

- **Legacy Spec-Drift Quiescence Suites (6 files, 20 failed / 30 passed):** Require updating assertions to match `RECOVERY_REQUIRED` fail-closed semantics in a dedicated quiescence-test alignment milestone.
- **Live MinIO/S3 Suites (2 files):** `minioIntegration.test.js`, `S3StorageProviderMinioConformance.test.js`.
- **GitHub Actions Pinning:** `@v4` tags used instead of commit SHAs.
