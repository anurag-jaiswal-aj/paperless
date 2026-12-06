# 06 — CI Security and Action Pinning

- `permissions: contents: read`, `persist-credentials: false`, `npm ci`, Node `20`/`22` matrix, zero `secrets.*`, zero `pull_request_target`.
- `actions/checkout@v4` and `actions/setup-node@v4` use `@v4` major version tags (commit SHAs not pinned without upstream lookup).
