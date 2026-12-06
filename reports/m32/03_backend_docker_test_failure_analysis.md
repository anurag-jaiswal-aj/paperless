# M32 Backend Docker Test Failure Analysis

## Summary

The failure in `server/src/config/dockerNetworkConnectivity.test.js` at line 357 (`Error: Command failed: docker build -t paperless-backup-verify:test -f backup/Dockerfile backup/`) is **an actual Dockerfile defect** in `backup/Dockerfile` (stale Alpine package revision pin), **not** a Docker CLI failure, daemon failure, network/download failure, checksum failure, or architecture mismatch.

## Reproduction

Running the exact build command from the test:

```sh
docker build -t paperless-backup-verify:test -f backup/Dockerfile backup/
```

Exit code: `1`

Relevant output:

```text
 => CACHED [1/7] FROM docker.io/library/alpine:3.20@sha256:d9e853e87e55526f6b291...
 => [2/7] RUN apk add --no-cache         bash         curl         ca-certificates         tzdata         nodejs         "mongodb-tools=100.9.4-r0"
0.246 fetch https://dl-cdn.alpinelinux.org/alpine/v3.20/main/aarch64/APKINDEX.tar.gz
0.372 fetch https://dl-cdn.alpinelinux.org/alpine/v3.20/community/aarch64/APKINDEX.tar.gz
0.734 ERROR: unable to select packages:
0.735   mongodb-tools-100.9.4-r5:
0.735     breaks: world[mongodb-tools=100.9.4-r0]
------
Dockerfile:8
--------------------
   7 |     ARG MONGODB_TOOLS_VERSION=100.9.4-r0
   8 | >>> RUN apk add --no-cache \
   9 | >>>         bash \
  10 | >>>         curl \
  11 | >>>         ca-certificates \
  12 | >>>         tzdata \
  13 | >>>         nodejs \
  14 | >>>         "mongodb-tools=${MONGODB_TOOLS_VERSION}"
  15 |     
--------------------
ERROR: failed to build: failed to solve: process "/bin/sh -c apk add --no-cache         bash         curl         ca-certificates         tzdata         nodejs         \"mongodb-tools=${MONGODB_TOOLS_VERSION}\"" did not complete successfully: exit code: 1
```

## Root Cause

1. **Docker CLI & Daemon**: Both `/usr/local/bin/docker` and Docker daemon (`29.9.2`, `desktop-linux`) are running and functional.
2. **Network / Package Index**: `apk` successfully fetched `APKINDEX.tar.gz` from both `alpine/v3.20/main/aarch64` and `alpine/v3.20/community/aarch64`.
3. **Dockerfile Defect (`backup/Dockerfile:7-14`)**: `backup/Dockerfile` pins `ARG MONGODB_TOOLS_VERSION=100.9.4-r0`, but Alpine v3.20's `community` repository now serves `mongodb-tools-100.9.4-r5` and no longer hosts `-r0`. Because `apk` cannot satisfy `mongodb-tools=100.9.4-r0`, the image build fails with exit code `1`.
4. **Why the test hid the details**: `server/src/config/dockerNetworkConnectivity.test.js:357-360` invokes `execSync` with `stdio: 'ignore'`, suppressing `docker build`'s stderr.
