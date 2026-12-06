# M60.2.2 — Secret Provisioning Execution

- **Method**: Python `secrets.token_hex(32)` (32 OS-random bytes -> 64 lowercase hex characters), written via a `0o600` temporary file in `.`, flushed/fsynced, and atomically replaced onto `.env.staging`.
- **Pre-change state**: `.env.staging` permissions `0600`, `PAPERLESS_INGRESS_SECRET` count `0`.
- **Post-change state**: `.env.staging` permissions `0600`, `PAPERLESS_INGRESS_SECRET` count `1`, 64-char hex format, all existing entries/comments preserved.
- **No secret exposure**: Secret value was never printed, logged, or committed.
