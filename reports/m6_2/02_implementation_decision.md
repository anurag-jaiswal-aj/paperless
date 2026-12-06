# M6.2 — Implementation Decision

Selected **Option 4 (Native RegExp with a strict, documented safe subset)** via shared `validateSafeRegexPattern` utilities (`server/src/utils/regexSafety.js` and `client/src/utils/regexSafety.js`):
- **Zero new dependencies** (no native C++ `re2` build or worker-thread overhead).
- **Identical semantics** in Node.js and browser.
- **Structural ReDoS elimination:** Disallowing quantified groups (`\)[*+?{]`), adjacent quantifiers, lookarounds, and backreferences prevents exponential backtracking without requiring a hard execution timeout.
