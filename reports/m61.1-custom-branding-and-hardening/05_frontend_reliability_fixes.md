# M61.1 — Frontend Reliability Fixes

1. **`client/src/store/authSlice.js`:** Added `loadUserFromStorage()` with `try/catch` and corrupted-key cleanup.
2. **`client/src/components/Navbar.jsx`:** Removed dead `Documentation` `<span>` and added responsive mobile menu toggle (`md:hidden`) + mobile `<nav>`.
3. **`client/src/components/Loader.jsx`:** Added `role="status"`, `aria-live="polite"`, `aria-hidden="true"` on spinner, and `<span className="sr-only">Loading...</span>`.
4. **`client/src/pages/Dashboard.jsx`:** Replaced duplicate `FiCopy` on Share with `FiShare2`, added `type="button"` and `aria-label`s on Share and Delete buttons.
5. **`client/src/pages/Responses.jsx`:** Added `focus-visible:ring-2 focus-visible:ring-stitch-primary` on filter inputs and `toast.error(...)` on `fetchResponses` / `refreshAnalytics` failures.
6. **`client/src/pages/PublicForm.jsx`:** Added `<Link to="/">Go Home</Link>` recovery action on `error && !form` state.
