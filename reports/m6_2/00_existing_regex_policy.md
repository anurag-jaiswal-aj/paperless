# M6.2 — Existing Regex Policy

Prior to M6.2, `formController.js` and `responseController.js` only checked `pattern.length <= 256`, `new RegExp(pattern)` syntax, and a narrow nested-quantifier heuristic `/\([^)]*[+*][^)]*\)[+*{]/`. Overlapping quantified alternations (`(a|a)+`), lookarounds, backreferences, and adjacent quantifiers were not rejected, and `PublicForm.jsx` silently ignored malformed regexes.
