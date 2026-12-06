# 09 — Deferred Tests and Limitations

- Live MinIO/S3 suites (`minioIntegration.test.js`, `S3StorageProviderMinioConformance.test.js`) remain excluded from default CI and require a local MinIO instance.
- `actions/checkout@v4` and `actions/setup-node@v4` use major version tags rather than pinned commit SHAs.
