# M6.2 — Validation Policy

- **Supported:** Anchors (`^`, `$`), character classes (`[...]`), escaped characters (`\d`, `\w`, `\s`, etc.), non-repeated groups (`(yes|no)`), and single-atom quantifiers (`*`, `+`, `?`, `{m,n}`).
- **Rejected:** Patterns `> 256` chars, lookarounds (`(?=`, `(?!`, `(?<=`, `(?<!`), backreferences (`\1`–`\9`), quantified groups (`(...)+`, `(...)*`, `(...)?`, `(...){m,n}`), adjacent quantifiers, and invalid `RegExp` syntax.
- **Fail-Closed:** Rejected before persistence (`addQuestion`, `updateQuestion`) and failed closed during submission (`submitResponse` -> HTTP `400`, `PublicForm.jsx` -> `'Invalid validation pattern configured.'`).
