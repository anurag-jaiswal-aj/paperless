# M6.1 — Regex Safety Assessment

- **Write-time (`formController.js` `updateQuestion`):** Rejects non-string `pattern`, patterns `> 256` chars, nested-quantifier patterns (`/\([^)]*[+*][^)]*\)[+*{]/`), and invalid `RegExp` syntax with HTTP `400`.
- **Read/Submit-time (`responseController.js` `submitResponse`):** Enforces `pattern.length <= 256`, nested-quantifier guard, and `try/catch` around `new RegExp(v.pattern)` — failing closed with HTTP `400` rather than silently bypassing invalid/unsafe stored patterns.
- **Limitation:** Synchronous JS `RegExp` has no hard execution timeout; bounding length (`<= 256`) and rejecting nested quantifiers mitigates catastrophic backtracking without adding external dependencies.
