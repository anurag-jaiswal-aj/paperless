# M39B.1 — Final Image Digest Pinning Verification

## 1. Final Verdict
**PASS**

## 2. Final Image-Reference Inventory (13 Total)
- **Pinned Upstream References (11):**
  1. `backup/Dockerfile:3`: `alpine:3.20@sha256:d9e853e87e55526f6b2917df91a2115c36dd7c696a35be12163d44e6e2a4b6bc`
  2. `server/Dockerfile:1`: `node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293 AS builder`
  3. `server/Dockerfile:7`: `node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`
  4. `client/Dockerfile:1`: `node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293 AS builder`
  5. `client/Dockerfile:13`: `nginx:alpine@sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31ae`
  6. `docker-compose.yml:3`: `mongo:7.0@sha256:41e8195b2791692695e1dc9bd21cd51d0a3af05fff8ace9304a5c1acf94f1ae1`
  7. `docker-compose.yml:46`: `cgr.dev/chainguard/minio:latest@sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4`
  8. `docker-compose.yml:69`: `cgr.dev/chainguard/minio:latest@sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4`
  9. `docker-compose.staging.yml:3`: `mongo:7.0@sha256:41e8195b2791692695e1dc9bd21cd51d0a3af05fff8ace9304a5c1acf94f1ae1`
  10. `docker-compose.staging.yml:44`: `cgr.dev/chainguard/minio:latest@sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4`
  11. `docker-compose.staging.yml:65`: `cgr.dev/chainguard/minio:latest@sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4`
- **Local Build Tags Intentionally Unchanged (2):**
  12. `docker-compose.yml:198`: `paperless-backup:latest` (`build: ./backup`)
  13. `docker-compose.staging.yml:177`: `paperless-backup:latest` (`build: ./backup`)

## 3. Duplicate-Digest & Preservation Verification
- Confirmed `server/Dockerfile:1` has no duplicated `@sha256` suffix.
- All 11 digests are valid multi-platform OCI index (`application/vnd.oci.image.index.v1+json`) `@sha256:<64-hex>` references.
- M39A (`backup/scripts/restore.mjs`, `server/src/services/restoreTooling.test.js`) was not modified.
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
- No Docker pulls, builds, container operations, or Git state-mutating commands were executed.
