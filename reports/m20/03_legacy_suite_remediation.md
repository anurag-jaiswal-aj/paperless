# 03 — Legacy Suite Remediation

- Replaced `vitest.config.js` with `vitest.config.mjs` using Vitest v5 `test.projects` (`server` in `node` + `./client/vitest.config.js` in `jsdom`).
- Excluded live-MinIO suites (`minioIntegration.test.js`, `S3StorageProviderMinioConformance.test.js`) from the default `server` project so CI and local `npm test` do not fail on missing external MinIO.
