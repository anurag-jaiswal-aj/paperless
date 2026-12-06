# 04 — CI Security Review

- `permissions: contents: read` at workflow level.
- `persist-credentials: false` on `actions/checkout@v4`.
- Zero `secrets.*`, zero `pull_request_target`, zero production credentials, and lockfile-enforced `npm ci`.
- **Note:** `actions/checkout@v4` and `actions/setup-node@v4` use major version tags (`@v4`) rather than immutable commit SHAs.
