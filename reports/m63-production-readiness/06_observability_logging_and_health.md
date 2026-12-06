# M63.1 Observability, Logging & Health Report

## Health & Readiness
- Readiness and health endpoints are covered by `server/src/services/readiness.test.js` and `server/src/controllers/quiescenceController.js`.
- Worker lease, heartbeat, and drain timeouts are configurable via `INITIAL_LEASE_MS`, `HEARTBEAT_INTERVAL_MS`, `HEARTBEAT_EXTEND_MS`, `DRAIN_TIMEOUT_MS`, and `MAX_WATCHDOG_LEASE_MS` in `docker-compose.yml`.

## Logging & Redaction
- Structured logger (`server/src/utils/logger.js`) with redaction policy (`server/src/utils/redactionPolicy.js`) prevents secret/token leakage in application logs.
- Security audit trail (`server/src/services/SecurityAuditService.js`) records security-relevant events.
