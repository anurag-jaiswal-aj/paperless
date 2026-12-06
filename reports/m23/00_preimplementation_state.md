# M23 Pre-Implementation State

- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (verified before any edits).
- Git working-tree state recorded via `git status --porcelain` (preserved from M22.1).
- Baseline `npx vitest run client/src/pages/PublicForm.test.jsx`: **12/12 tests passed**.
- Identified gaps in `client/src/pages/PublicForm.jsx`:
  1. `single_choice`, `multiple_choice`/`checkbox`, and `rating` render `<label htmlFor="question-...">` pointing to a non-existent `id`, and lack `<fieldset>`/`<legend>` grouping.
  2. `aria-invalid` and `aria-describedby` are not bound to grouped controls.
  3. `handleSubmit` calls `document.getElementById(\`question-${firstInvalidId}\`)?.focus()`, which is a silent no-op for grouped controls.
