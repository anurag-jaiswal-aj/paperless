# M32 Backend Docker Test Remediation

## Findings

- `server/src/config/dockerNetworkConnectivity.test.js` is functioning as intended: it builds `backup/Dockerfile` to run runtime container and network isolation checks, and the build legitimately failed because `backup/Dockerfile` has a broken package pin (`MONGODB_TOOLS_VERSION=100.9.4-r0` vs. `100.9.4-r5` in Alpine v3.20).
- No edits were made to `server/src/config/dockerNetworkConnectivity.test.js` (no test-harness defect; skipping, mocking, or weakening assertions would mask a real build failure).

## Recommended Remediation (for `backup/Dockerfile` owner)

1. Update `backup/Dockerfile` line 7 from:
   ```dockerfile
   ARG MONGODB_TOOLS_VERSION=100.9.4-r0
   ```
   to either:
   - `ARG MONGODB_TOOLS_VERSION=100.9.4-r5` (if exact revision pinning is required), or
   - relax the pin (e.g., `mongodb-tools=~100.9.4` or unpinned `mongodb-tools`) so Alpine security/patch rebuilds (`-rN`) do not break image builds.
2. Re-run `docker build -t paperless-backup-verify:test -f backup/Dockerfile backup/` and `server/src/config/dockerNetworkConnectivity.test.js` after updating `backup/Dockerfile`.
