# M61.1 — Public Form Theme Rendering

- **`client/src/pages/PublicForm.jsx`:**
  - Applies `getPublicFormThemeStyle(form?.theme)` using scoped CSS custom properties (`--form-accent`, `--form-on-accent`, `--form-bg`) on the root container.
  - Renders `safeTheme.logoUrl` (`https://` only) and `safeTheme.headerText` as plain JSX text (no `dangerouslySetInnerHTML`).
  - Falls back to default styling for legacy forms without `theme` or malformed values.
  - Preserves submission workflow, accessibility, and contrast.
