# 00. Existing Implementation Audit

M11.1 audited `searchQuery.js`, `responseController.js`, `response.js`, `question.js`, `Responses.jsx`, and all M11 reports.
Confirmed:
- Server-side keyword search targets `answers.value` with case-insensitive literal `$regex`.
- Empty-state card in `Responses.jsx` was updated in M11 to include `appliedSearch`.
- Unresolved issue confirmed: `parseSearchParam` did not reject null bytes (`\0`), which MongoDB PCRE would reject as a 500 error.
