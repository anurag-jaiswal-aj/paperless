# M24 Roadmap Candidates

| Rank | Candidate Milestone | Problem Solved | Complexity | Risk |
|---|---|---|---|---|
| **1** | **M25 — Frontend UX, Double-Submit Guards & Modal Accessibility** | Fixes all 3 High + 6 Medium frontend findings (`creatingForm`, `addingQuestion`, `exporting` + `URL.revokeObjectURL`, accessible `role="dialog"` modals in `Dashboard.jsx`/`FormBuilder.jsx`, `aria-label`s, mobile `flex-wrap` headers, `PublicForm.jsx` `sr-only` `(required)` & `role="alert"`). | Medium | Low |
| **2** | **M26 — Backend Email Drain Tracking & Rate-Limit/Secret Hardening** | Tracks `setImmediate` email in `submitResponse`, sanitizes email `subject`, standardizes `429` JSON shapes, removes weak `.env.example`/`docker-compose.yml` defaults. | Low | Low |
| **3** | **M27 — CI Formatting & Supply-Chain Hardening** | Adds `npm run format:check`, `npm audit`, and SHA-pinned GitHub Actions. | Low | Low |
