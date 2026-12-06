# 01 — Product and Frontend Audit

## Confirmed Defects
1. **`PublicForm.jsx:367-382, 405-434`**: `dropdown`, `date`, and `file` inputs omit `id={\`question-${questionId}\`}`, `aria-invalid`, and `aria-describedby`, breaking `<label htmlFor>`, focus-on-error (`line 184`), and screen-reader error announcements.
2. **`PublicForm.jsx:422-430`**: `file` `onChange` writes 5MB size errors to global `error` instead of `fieldErrors[questionId]`.
3. **`Dashboard.jsx:152-156, 315-320`**: `copyShareLink` copies `/form/${formId}` for `draft` and `closed` forms without warning or disabling.
4. **`Responses.jsx:369-427`**: AI endpoints (`summary`, `themes`, `categorize`) only pass `buildDateQuery(appliedRange)` and omit `appliedSearch`, with no UI disclosure.
5. **`FormBuilder.jsx:1522`**: Conditional visibility value `<input>` hardcodes `text-black`, reducing contrast in dark mode.
