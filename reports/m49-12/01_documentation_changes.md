# M49.12 — Documentation Changes

- Updated [docs/operations/self-hosting-runbook.md](file:///Users/anurag/Developer/paperless/docs/operations/self-hosting-runbook.md) (`### Off-Host Replication & Remote Locking (replicate.mjs)`):
  - Documented `conditional-put-only` default, `IfNoneMatch: '*'`, lock retention, `LOCK_CONFLICT` (`8`) on same-ID retry, and absence of age-based auto-deletion.
  - Documented M49.5 tested MinIO finding (`DeleteObject.IfMatch` ignored) without generalizing to all S3 providers.
  - Documented `s3-if-match` (`REMOTE_S3_PROVIDER=aws-s3` + HTTPS non-local/non-MinIO endpoint) as operator-asserted trust with unverified live AWS S3 conditional deletion.
  - Documented 7-step cautious operator recovery guidance without destructive command examples.
  - Summarized M49.10/M49.11 live MinIO evidence vs mocked unit tests, and deferred `paperless-m49-lock-test` cleanup (15 objects, 1,794 bytes).
