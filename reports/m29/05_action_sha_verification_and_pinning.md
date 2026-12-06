# M29 Action SHA Verification & Pinning

- Verified upstream `v4` tag SHAs via `git ls-remote`:
  - `git ls-remote https://github.com/actions/checkout refs/tags/v4 'refs/tags/v4^{}'` -> `11d5960a326750d5838078e36cf38b85af677262`
  - `git ls-remote https://github.com/actions/setup-node refs/tags/v4 'refs/tags/v4^{}'` -> `49933ea5288caeca8642d1e84afbd3f7d6820020`
- Pinned all 6 action references across `.github/workflows/ci.yml` and `.github/workflows/dependency-audit.yml`, and updated `docs/TESTING.md`.
