# M61.1 — Frontend Theme Editor

- **`client/src/utils/formTheme.js`:** Added shared `DEFAULT_FORM_THEME`, `isValidHexColor`, `isValidHttpsLogoUrl`, `getContrastTextColor`, `sanitizeFormTheme`, and `getPublicFormThemeStyle`.
- **`client/src/pages/FormBuilder.jsx`:** Integrated **Theme & Branding** editor into `showSettings` (`settingsData.theme`), hydrated from `loadedForm.theme`, validated on save, and persisted via `PUT /api/forms/:id/settings` with OCC `version`, Reset Theme button, and live preview card (`data-testid="theme-live-preview"`).
