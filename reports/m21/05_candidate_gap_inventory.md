# M21 Candidate Gap Inventory

| ID | Candidate Milestone | Area | Summary |
|---|---|---|---|
| **C1** | **Quiescence & Lifecycle Test Alignment + Full-Backend CI Gate** | Testing / CI / Reliability | Align the 7 legacy quiescence suites and `lifecycleRecovery.test.js` (`TS-LR-04`, `TS-LR-05`) to the verified `RECOVERY_REQUIRED` contract, exclude `storageLifecycleMinioE2E.test.js` from default non-MinIO runs, and promote CI from 9 explicit suites to `npm run test:server`. |
| **C2** | **AI Insights & Keyword Search Alignment + Table Detail UX** | Product / Frontend UX | Align `Responses.jsx` AI insight actions (`handleGenerateSummary`, `handleExtractThemes`, `handleCategorize`) with `appliedSearch` (or add explicit scope banner) and address the 4-column Table View cap. |
| **C3** | **PublicForm Grouped Control Accessibility & Focus Fix** | Accessibility / Frontend | Fix `<fieldset>`/`<legend>`/`role="radiogroup"`/`role="group"` semantics and `handleSubmit` error focus for `single_choice`, `multiple_choice`, and `rating` in `PublicForm.jsx`. |
| **C4** | **Background Email Dispatch & Graceful Shutdown Tracking** | Backend Reliability | Track post-commit `setImmediate` email dispatch in `submitResponse` with `trackMutationOperation` or a dedicated shutdown/drain tracker. |
| **C5** | **CI Supply-Chain Hardening (`format:check`, `npm audit`, SHA pinning)** | Security / DX | Pin `actions/checkout` and `actions/setup-node` to immutable commit SHAs and add `format:check` + `npm audit` to `.github/workflows/ci.yml`. |
