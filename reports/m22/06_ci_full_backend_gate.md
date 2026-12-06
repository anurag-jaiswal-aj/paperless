# M22 CI Full-Backend Gate

## `.github/workflows/ci.yml`

- Replaced the 9-suite explicit `npx vitest run --project server ...` command in the `test` job with `npm run test:server` (step: `Run server tests`).
- Preserved:
  - Node.js matrix `['20', '22']` (`fail-fast: false`)
  - `npm ci` + `npm ci --prefix client` + `npm ci --prefix server`
  - `lint-and-build` job (`npm run lint`, `npm run build:client`)
  - `npm run test:client`
  - Least-privilege `permissions: contents: read` and `persist-credentials: false` on `actions/checkout@v4`.
- Note: No live GitHub Actions workflow was executed in this local session; CI behavior is verified via local `npm run test:server` and YAML inspection.
