# M60.3.3 — Staging Secret Wiring Audit (Agent C)

- `PAPERLESS_INGRESS_SECRET` is defined once in `.env.staging` (`0600`), `paperless-server`, and `paperless-client-1`.
- In-memory Python comparison confirmed `staging_matches_server: True` and `staging_matches_client: True` (no secret values printed).
- `curl --config -` header syntax (`header = "X-Paperless-Ingress-Secret: ..."`) is valid.
