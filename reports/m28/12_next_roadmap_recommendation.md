# M28 Next Roadmap Recommendation

**M29 — Full-Suite Flake Closure (`quiescenceDisconnectDrain.test.js:723`) & GitHub Actions SHA Pinning**
1. Replace `await sleep(250)` in `quiescenceDisconnectDrain.test.js:723` (Scenario 10) with deterministic promise gating (matching M22.1's Scenario 2 fix).
2. Pin `actions/checkout` and `actions/setup-node` in `.github/workflows/ci.yml` and `dependency-audit.yml` to verified immutable commit SHAs.
