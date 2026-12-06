# M61.1 — Backend Theme Implementation

- **`server/src/models/form.js`:** Added optional, backward-compatible `theme` subdocument (`accentColor`, `backgroundColor`, `headerText`, `logoUrl`) with `''` defaults and `maxlength` bounds. No new indexes added (100% compatible with `INDEX_MANAGEMENT_MODE=managed` and `SCHEMA_COMPATIBILITY_MODE=enforce`).
- **`server/src/controllers/formController.js`:**
  - Added `validateAndMergeTheme`, `sanitizePublicTheme`, `isValidHttpsUrl`, and `hasControlChars`.
  - Enforced strict 6-digit hex (`/^#[0-9a-fA-F]{6}$/`), `https://` URLs via `new URL()`, bounded `headerText` (<=200 chars, no control chars), and whitelisted keys.
  - Integrated into `createForm`, `updateForm`, `updateFormSettings` (`ALLOWED_SETTINGS_KEYS`), `getForm` (public sanitization), and `duplicateForm`.
