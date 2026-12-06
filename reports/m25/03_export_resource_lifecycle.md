# M25 Export Resource Lifecycle

- **`Responses.jsx` (`handleExport`):**
  - Tracked `{ url, timerId }` in `exportCleanupRef.current`.
  - Scheduled `window.URL.revokeObjectURL(url)` via `setTimeout(..., 1000)` after download trigger, removing the entry when the timer fires.
  - Revoked `objectUrl` immediately in `catch` if an error occurs after creation.
  - Added a `useEffect` unmount cleanup that clears all pending timers and revokes all remaining URLs in `exportCleanupRef.current`.
