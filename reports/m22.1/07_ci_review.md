# M22.1 CI Review

- `.github/workflows/ci.yml` continues to run `npm run test:server` as the backend gate on Node 20 and 22.
- No test exclusions, skips, or retries were added.
- Client tests (`npm run test:client`), lint, client build, and live-MinIO isolation (`vitest.config.mjs`) remain intact.
- Note: No live GitHub Actions workflow was executed locally.
