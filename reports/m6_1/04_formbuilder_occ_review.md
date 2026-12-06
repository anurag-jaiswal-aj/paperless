# M6.1 — FormBuilder OCC Review

- **Zero & Clearing:** `?? ''` preserves `0`; clearing an input sets `undefined` (stripped on `JSON.stringify`).
- **Type Switching:** Switching between `number`, text/email, and non-validated types now clears `validation: {}` via `handleImmediateQuestionUpdate`.
- **OCC & Debounce:** `handleDebouncedQuestionUpdate`, `flushQuestionUpdate` on blur, and 409 conflict recovery preserve `validation` updates without losing the latest user edit.
