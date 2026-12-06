# M31 Next Roadmap Recommendation

## Recommended Next Step

**M31.1 / Pre-Release Docker Verification:**

1. Run `docker build -t paperless-backup-verify:test -f backup/Dockerfile backup/` in an environment with a running Docker daemon and network access to verify `mongodb-tools=100.9.4-r0` and `mc` (`RELEASE.2024-11-21T17-21-54Z`) install and pass `sha256sum -c -`.
2. Re-run `npx vitest run --project server server/src/config/dockerNetworkConnectivity.test.js` and `npm run test:server` to confirm `94/94` backend test files pass.
3. Once `dockerNetworkConnectivity.test.js` passes, re-evaluate M30 release-candidate sign-off.
