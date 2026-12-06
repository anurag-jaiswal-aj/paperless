# M57 — Compatibility Metadata

- `phase`: `'baseline' | 'expand' | 'transition' | 'contract'` (default `'baseline'`).
- `backwardCompatible`: `boolean` (default `false`). `contract` migrations are forbidden from setting `backwardCompatible: true` (`INVALID_DEFINITION`).
- `schemaCompatibilityGate.js` permits an unknown applied migration **only** when `doc.phase === 'expand' && doc.backwardCompatible === true`; all other unknown migrations remain fail-closed (`UNKNOWN_MIGRATION`).
- **Historical Binary Limitation**: Pre-M57 binaries do not understand `phase`/`backwardCompatible` and will still fail closed with `UNKNOWN_MIGRATION`, requiring `restore.mjs`.
