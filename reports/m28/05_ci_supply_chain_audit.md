# M28 CI & Supply-Chain Audit

Inspected `.github/workflows/ci.yml`, `package.json`, `vitest.config.mjs`.

## Findings
- **Permissions & Fork Safety:** `permissions: contents: read` and `persist-credentials: false` are configured; `pull_request` (not `pull_request_target`) is used with no secrets.
- **Action Pinning:** `actions/checkout@v4` and `actions/setup-node@v4` use `@v4` tags; immutable 40-char commit SHAs cannot be verified locally without GitHub network access, so they are recorded as unresolved rather than guessed.
- **Gaps:** `npm run format:check` (defined in `package.json:15`) is not run in `ci.yml`, and no scheduled read-only `npm audit` workflow exists.
