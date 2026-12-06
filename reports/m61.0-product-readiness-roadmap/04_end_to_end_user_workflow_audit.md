# M61.0 — End-to-End User Workflow Audit

## 1. Core Workflow Architecture

```mermaid
flowchart LR
    A["1. Auth (Login / Register)"] --> B["2. Dashboard (Create / Manage Forms)"]
    B --> C["3. FormBuilder (Questions, Validation, AI Assist)"]
    C --> D["4. Publish (Status, Schedule, Max Responses)"]
    D --> E["5. PublicForm (Collect Responses & Files)"]
    E --> F["6. Responses (Analytics, Export, AI Intelligence)"]
```

## 2. Workflow Findings

1. **Registration & Authentication (`Login.jsx`, `Register.jsx`, `authController.js`, `authMiddleware.js`):**
   - Complete end-to-end with HttpOnly cookies, refresh token rotation (`api.js`), and progressive login protection.
   - *Friction:* Auth error banners lack `role="alert"`; `ResetPassword.jsx` does not immediately flag a missing `token` param before submit.
2. **Form Creation & Editing (`Dashboard.jsx` → `FormBuilder.jsx` → `formController.js`):**
   - Complete with OCC autosave, 11 question types, drag-and-drop, and AI Creation Intelligence.
   - *Friction:* New users land in an empty builder without a quick-start AI/template prompt; `Dashboard.jsx` uses identical `FiCopy` icons for both Duplicate and Share.
3. **Publishing & Public Collection (`PublicForm.jsx` → `responseController.js`):**
   - Complete with schedule windows, `maxResponses`, conditional visibility, and durable S3/MinIO uploads.
   - *Friction:* `PublicForm.jsx:473-485` ("Form not found or not available") has no link back to `/` or retry action.
4. **Response Management & AI Intelligence (`Responses.jsx` → `responseController.js` / `aiController.js`):**
   - Complete with keyword/date filters, Recharts analytics, CSV/JSON export, `FilePreviewModal.jsx`, and AI Summary/Themes/Categorize.
   - *Friction:* Pagination and analytics refresh errors (`Responses.jsx:223, 245`) only log to `console.error` without user-visible feedback.
5. **Account & Profile Settings:**
   - *Missing Workflow:* No `/settings` or `/profile` route exists for updating profile details, changing password while logged in, or deleting an account.
