# 10 — Recommended Next Milestone: M19 — PublicForm Accessibility, Validation & UX Polish

- **Objective:** Fix all confirmed high-impact respondent accessibility, validation consistency, and frontend UX defects.
- **Scope:**
  1. Add `id`, `aria-invalid`, and `aria-describedby` to `dropdown`, `date`, and `file` inputs in `PublicForm.jsx`.
  2. Route `PublicForm.jsx` `file` 5MB size errors to `fieldErrors[questionId]` instead of global `error`.
  3. Guard `Dashboard.jsx` `copyShareLink` against `draft`/`closed` forms (matching `FormBuilder.jsx`).
  4. Fix `FormBuilder.jsx:1522` dark-mode `text-black` contrast on the visibility rule input.
  5. Add regression tests in `PublicForm.test.jsx` and `Dashboard.test.jsx`.
- **Exclusions:** AI search-filter changes, root `vitest.config.js` modernization, CI setup, backend changes.
- **Alternative Milestone:** Root Vitest v5 Modernization & GitHub Actions CI Pipeline.
