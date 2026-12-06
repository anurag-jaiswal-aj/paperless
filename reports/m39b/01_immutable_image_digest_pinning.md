# M39B — Immutable Docker Image Digest Pinning

## Executive Summary
- **Verdict:** **PASS**
- **Inventoried:** `13` image references across `docker-compose.yml`, `docker-compose.staging.yml`, `backup/Dockerfile`, `server/Dockerfile`, and `client/Dockerfile`.
- **Pinned:** `11` upstream base/service image references using verified multi-platform OCI index (`application/vnd.oci.image.index.v1+json`) `@sha256` digests resolved via `docker buildx imagetools inspect`.
- **Intentionally Unchanged:** `2` references to `paperless-backup:latest` in `docker-compose.yml` and `docker-compose.staging.yml`, which are local `build: ./backup` tags.

## Image Inventory & Pinned Digests

| Original Reference | Pinned Reference | Locations |
|---|---|---|
| `alpine:3.20` | `alpine:3.20@sha256:d9e853e87e55526f6b2917df91a2115c36dd7c696a35be12163d44e6e2a4b6bc` | `backup/Dockerfile` |
| `node:20-alpine` | `node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293` | `server/Dockerfile` (2), `client/Dockerfile` (1) |
| `nginx:alpine` | `nginx:alpine@sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31ae` | `client/Dockerfile` |
| `mongo:7.0` | `mongo:7.0@sha256:41e8195b2791692695e1dc9bd21cd51d0a3af05fff8ace9304a5c1acf94f1ae1` | `docker-compose.yml`, `docker-compose.staging.yml` |
| `cgr.dev/chainguard/minio:latest` | `cgr.dev/chainguard/minio:latest@sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4` | `docker-compose.yml` (2), `docker-compose.staging.yml` (2) |

## Validation & Preservation
- `docker compose -f docker-compose.staging.yml --env-file .env.m34-staging config --quiet`: **PASSED** (exit code `0`)
- `npx vitest run --project server server/src/config/dockerNetworkConnectivity.test.js`: **47/47 passed** (`0` skipped, exit code `0`)
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**)
- M39A (`restore.mjs` / `restoreTooling.test.js`) was not modified; no Compose deployment or Git state-mutating commands were run.
