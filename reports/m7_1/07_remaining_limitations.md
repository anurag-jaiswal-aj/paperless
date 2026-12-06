# M7.1 — Remaining Limitations

- Date-only `YYYY-MM-DD` filters operate in UTC rather than browser-local timezone; users in non-UTC timezones must account for UTC day boundaries (now explicitly labeled `(UTC)`).
- Real MongoDB replica-set / MinIO integration was not run (MongoMemoryServer used).
