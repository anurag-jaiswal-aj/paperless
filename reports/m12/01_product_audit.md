# 01. Product Audit

| Product Area | Classification | Evidence & Key Findings |
|---|---|---|
| **Auth & Ownership** | Implemented and verified | `authController.js`, `authMiddleware.js`, `Form.ownerId` checks across all owner endpoints. |
| **Form Creation & Editing** | Implemented with limitations | `Dashboard.jsx` & `FormBuilder.jsx` (OCC autosave, drag-drop, AI suggest). Missing templates, auto-open builder on create, and `Question.description` persistence. |
| **Publishing, Closing, Duplication** | Implemented with limitations | `draft`/`published`/`closed` + `duplicateForm` (M9). Missing in-builder Preview/Share/Responses bar, draft-share warning, and scheduled/capped collection. |
| **Question Types & Validation** | Implemented and verified | 11 types, client/server `min`/`max`/`minLength`/`maxLength`/`pattern` (ReDoS-safe). Minor a11y `id`/`aria-*` gaps on `dropdown`/`date`/`file` in `PublicForm.jsx`. |
| **Public Submission & Lifecycle** | Implemented with limitations | `PublicForm.jsx` + `submitResponse` (idempotent, transactional). Hardcoded thank-you screen; no custom confirmation or submission limits. |
| **Response Listing, Search, Date Filter, Export** | Implemented with limitations | Pagination, UTC date range, literal keyword search, streaming CSV/JSON exports. **Bug:** `Responses.jsx:949` delete calls `/responses/...` missing `/api` prefix. |
| **Analytics & AI Insights** | Implemented with limitations | Backend computes `summary` & `timeline`, but `Responses.jsx` ignores them. AI insights are ephemeral and do not expose `allowedCategories` in UI. |
| **File Uploads, Previews & Storage** | Implemented and verified | `StorageService.js`, `FilePreviewModal.jsx`, `StorageJournal`, MinIO/S3 abstraction. |
