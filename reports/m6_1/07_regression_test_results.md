# M6.1 — Regression Test Results

- **Client Vitest (`cd client && npx vitest run`):** `14/14` test files passed, `143/143` tests passed (`4.63s`).
- **Backend Controller Vitest (`npx vitest run server/src/controllers/formController.test.js server/src/controllers/responseController.test.js`):** `2/2` test files passed, `219/219` tests passed (`23.21s`, MongoMemoryServer).
- **Production Build (`cd client && npm run build`):** `vite build` succeeded (`2.59s`).
- **ESLint (`npm run lint`):** `0` errors (`4` pre-existing `react-hooks/exhaustive-deps` warnings in `FormBuilder.jsx`).
