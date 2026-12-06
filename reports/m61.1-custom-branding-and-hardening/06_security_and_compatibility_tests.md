# M61.1 — Security and Compatibility Tests

- **`server/src/controllers/formTheme.test.js` (5/5 passed):** Covers valid theme creation, CSS injection rejection in `accentColor`, `javascript:`/`data:`/`http:`/`//` rejection in `logoUrl`, `403` unauthorized `updateFormSettings`, and `getForm` public sanitization of malformed persisted theme data.
- **`client/src/utils/formTheme.test.jsx` (4/4 passed):** Covers strict hex/https validation, `getPublicFormThemeStyle` defensive sanitization, `loadUserFromStorage` corrupted-JSON recovery, and `Loader` `role="status"` semantics.
