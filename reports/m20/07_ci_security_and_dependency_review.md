# 07 — CI Security and Dependency Review

- Least-privilege `permissions: contents: read`.
- `persist-credentials: false` on `actions/checkout@v4`.
- Zero `secrets.*`, zero production credentials, zero `pull_request_target`, and lockfile-enforced `npm ci`.
