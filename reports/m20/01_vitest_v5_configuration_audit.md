# 01 — Vitest v5 Configuration Audit

- Root `vitest.config.js` used ESM `import`/`export default` in a CommonJS `package.json` (no `"type": "module"`), triggering Node's ESM/CommonJS reparsing warning.
- Root `vitest.config.js` used `environmentMatchGlobs`, which is deprecated/removed in Vitest v5 (`^5.0.3`) in favor of `test.projects`.
