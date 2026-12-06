# 01 — Architecture Assessment

- **Frontend (`client/src/`):** React + Vite + Redux Toolkit (`authSlice`, `formSlice`, `themeSlice`), lazy-loaded routes (`App.jsx`), `BroadcastChannel` cross-tab auth sync (`api.js`), Recharts analytics, `react-beautiful-dnd` form builder.
- **Backend (`server/src/`):** Express + Mongoose + MinIO/S3 (`S3StorageProvider`) + `StorageJournal` + `SubmissionReservation` + OpenAI provider (`AIService.js`).
- **Maintainability Risk:** Monolithic files (`formController.js` ~2,987 LOC, `responseController.js` ~2,300+ LOC, `FormBuilder.jsx` 1,471 LOC, `Responses.jsx` 701 LOC).
