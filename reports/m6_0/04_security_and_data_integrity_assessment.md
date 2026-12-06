# 04 — Security and Data Integrity Assessment (M6.0)

- Auth, CSRF, ownership checks, `commitStatus: { $ne: 'pending' }`, and `INLINE_PREVIEW_MIME_TYPES` + `nosniff` are all verified.
- **Gap:** Because `submitResponse` ignores `question.validation`, a direct API caller can bypass client-side `min`/`max`/`minLength`/`maxLength`/`pattern` rules.
