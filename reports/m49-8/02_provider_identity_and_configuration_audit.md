# M49.8 — Provider Identity & Configuration Audit

- **Operator-Asserted Trust:** `REMOTE_S3_PROVIDER=aws-s3` is an operator-asserted configuration, not cryptographic or behavioral proof.
- **Endpoint Hardening (`resolveRemoteLockPolicy` in `remoteLock.mjs`):**
  - When `REMOTE_LOCK_MODE='s3-if-match'` and `provider='aws-s3'`, `resolveRemoteLockPolicy` now validates `endpoint`: plaintext `http:` and local/MinIO hostnames (`localhost`, `127.0.0.1`, `::1`, `minio`, `*.minio`) are rejected with `LOCK_UNSUPPORTED_PROVIDER` (`exitCode: 8`).
  - HTTPS AWS regional, partition, and VPC endpoints (`https://s3.us-east-1.amazonaws.com`, etc.) are supported.
