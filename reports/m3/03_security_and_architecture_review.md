# 03 — Security and Architecture Review (M3)

- **XSS Prevention:** `INLINE_PREVIEW_MIME_TYPES` strictly excludes `text/html` and `image/svg+xml`; `X-Content-Type-Options: nosniff` is preserved.
- **Authorization:** `downloadResponseFile` continues to enforce `ownerId`, `commitStatus: { $ne: 'pending' }`, and `classifyStorageKey` Category A validation.
