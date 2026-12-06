# M32 Integrated Verification Results

## Summary

All integrated verification checks passed after updating `backup/Dockerfile` to pin `mongodb-tools=100.9.4-r5` and `minio-client=0.20240524.090849-r2`.

## Verification Matrix

| Check | Command | Exit Code | Result | Duration |
| :--- | :--- | :--- | :--- | :--- |
| Docker Image Build | `docker build -t paperless-backup-verify:test -f backup/Dockerfile backup/` | `0` | **PASSED** (`11/11` steps) | `10.8s` |
| Docker Image Inspect | `docker image inspect paperless-backup-verify:test --format '{{.Config.User}} \| {{.Config.Entrypoint}} \| {{.Config.Cmd}} \| {{.Architecture}}'` | `0` | `10001:10001 \| [/bin/sh -c] \| [trap 'exit 0' TERM INT; sleep infinity & wait] \| arm64` | `<1s` |
| Targeted Docker Test | `npx vitest run --project server server/src/config/dockerNetworkConnectivity.test.js` | `0` | **47/47 passed** (`0` skipped) | `4.45s` |
| Full Backend Suite | `npm run test:server` | `0` | **94/94 files, 2,089/2,089 tests passed** (`0` skipped) | `184.90s` |
| Formatting Gate | `npm run format:check` | `0` | **PASSED** | — |
| Lint | `npm run lint` | `0` | **PASSED** (`0` errors, `4` pre-existing warnings) | — |
| Client Tests | `npm run test:client` | `0` | **14/14 files, 169/169 tests passed** | — |
| Reconciliation Tests | `npm run test:reconciliation` | `0` | **2/2 files, 18/18 tests passed** | — |
| Client Build | `npm run build:client` | `0` | **PASSED** | `3.29s` |
