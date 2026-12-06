# 03 — Remaining Limitations

- New dedicated unit tests for `Responses.jsx` delete confirmation/error states and `aiController.js` `commitStatus` filtering were not added in this pass; existing `11/11` client test files and `npm run lint` provide regression coverage.
- Full backend `vitest` suite remains environment-dependent (`15/89` server files require local MongoDB/MinIO).
