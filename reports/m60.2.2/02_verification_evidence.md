# M60.2.2 — Verification Evidence

| Check / Command | Exit Code | Result |
| :--- | :--- | :--- |
| `shasum -a 256 PROJECT_CONTEXT_HANDOVER.md` | `0` | `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (unchanged) |
| `stat -f '%Lp' .env.staging && grep -c '^PAPERLESS_INGRESS_SECRET=' .env.staging` (pre) | `0` | `600`, `0` |
| Atomic Python `secrets.token_hex(32)` write | `0` | `PROVISIONED_OK` |
| Python format/permission/uniqueness check | `0` | `VERIFIED_OK mode=0o600 count=1 format=64_hex` |
| `docker compose --env-file .env.staging ps -a` | `0` | Evaluated cleanly with 0 interpolation errors |
