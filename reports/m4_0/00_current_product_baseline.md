# 00 — Current Product Baseline (M4.0)

**Date:** 2026-11-28  
**HEAD:** `2e30fe43eb79c3373475dbf78040690533d94845` (`main`)  
**Protected Handover:** `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`

- **M1 & M1.1:** Pending response exclusion (`commitStatus: { $ne: 'pending' }`), public `validation` metadata in `getForm`, `DELETE` response UI wiring, `file`/`file_upload` normalization, debug log removal.
- **M2 & M2.1:** `ToastContext`, `ConfirmDialog`, `NotFound` (404), `PublicForm` `htmlFor`/`aria-pressed`, and all 14 native `alert`/`confirm` calls in `FormBuilder.jsx` replaced.
- **M3, M3.1, M3.1.1, M3.1.2:** Inline document/file preview (`?inline=1`, `INLINE_PREVIEW_MIME_TYPES`, `FilePreviewModal`), `req.query?.inline` fix, `Batch C` timer isolation (`139/139` `responseController.test.js` passing twice; `13/13` client test files / `134/134` tests passing; `vite build` exit `0`).
