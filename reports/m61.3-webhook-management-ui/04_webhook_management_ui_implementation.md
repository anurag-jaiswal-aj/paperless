# M61.3 — Webhook Management UI, Secret Lifecycle & Delivery History

- **`client/src/utils/webhookApi.js`:** Centralized API client wrapping all 7 `/api/forms/:formId/webhooks` endpoints.
- **`client/src/components/WebhookSecretDialog.jsx`:** Accessible `role="dialog"` (`aria-modal="true"`, Escape close), one-time secret display, clipboard copy with `aria-live="polite"` feedback, cleared on close/unmount.
- **`client/src/components/WebhookDeliveryHistory.jsx`:** Displays `delivered`, `retrying`, `failed`, `cancelled`, `pending`, `processing` statuses, HTTP status, attempt count, `nextAttemptAt`, and sanitized `failureReason`.
- **`client/src/components/WebhookManager.jsx`:** Full CRUD, optimistic enable/disable toggle with rollback, `ConfirmDialog` for delete & secret regeneration, `testWebhook`, and HMAC-SHA256 receiver verification docs.
- **`client/src/pages/FormBuilder.jsx`:** Added `showWebhooks` state, toolbar toggle (`aria-expanded={showWebhooks}`), and `{showWebhooks && <WebhookManager formId={id} />}`.
