# Idempotency and Batching

- **Idempotency:** Proven on MongoDB 8.2.6 (`run1Modified: 4`, `run2Matched: 0`, `run2Modified: 0`).
- **Batching:** Bounded `_id` batching (500–1,000 `_id`s per batch) is recommended over unbounded `updateMany`.
