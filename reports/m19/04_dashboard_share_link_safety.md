# 04 — Dashboard Share-Link Safety

- `Dashboard.jsx:152-169, 329`: `copyShareLink(form)` now checks `form.status !== 'published'`, displaying `toast.error` (`'Form is currently a draft. Publish it before sharing.'` for `draft`, `'Form is closed and not accepting responses.'` for `closed`) and returning early without copying.
- Clipboard writes are wrapped in `async`/`try-catch`.
