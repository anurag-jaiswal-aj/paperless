# M7 — Architecture and Baseline

- **Backend:** `getResponses`, `getResponseAnalytics`, and `exportResponses` in `server/src/controllers/responseController.js` filter on `Response.createdAt` (`commitStatus: { $ne: 'pending' }`).
- **Frontend:** `client/src/pages/Responses.jsx` previously fetched `/api/responses/:id`, `/api/responses/:id/analytics`, and `/api/responses/:id/export` without `startDate` or `endDate`.
