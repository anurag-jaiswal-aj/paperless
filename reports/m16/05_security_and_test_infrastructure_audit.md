# 05 — Security and Test Infrastructure Audit

## Verified Facts
- All private response/form routes enforce `protect`, `validateObjectId`, rate limiters, and `ownerId` checks.
- `csrfProtection.js` enforces strict `Origin` / cookie / `Bearer` checks on all state-changing routes except public `POST /api/responses/:formId`.
- File uploads enforce MIME allowlist, 5MB limit, magic-byte inspection, `.docx` zip validation, UUID storage keys, and `classifyStorageKey` Category A enforcement.

## Confirmed Defects
1. `vitest.config.js:1` uses ESM `import` in a CommonJS package (no `"type": "module"`).
2. `vitest.config.js:8-11` uses `environmentMatchGlobs`, which is removed/deprecated in Vitest v5 (`^5.0.3`).
3. No CI/CD pipeline (`.github/workflows` absent).
