# M60.6.13 — Deployment Logs and Failure Analysis

No deployment or startup failure occurred.

- `paperless-server` started cleanly on first attempt (`RestartCount=0`), passed the schema compatibility gate (`LEGACY_UNMANAGED`), and reached `running healthy`.
- Previous `ENOENT: scandir '/app/migrations'` failure is resolved.
