# 00 — Architecture and Baseline (M5.0)

`Dashboard.jsx` fetches all user forms in one `api.get('/api/forms')` call into Redux `forms`. Genuine form statuses are `draft`, `published`, and `closed`. No backend changes were required.
