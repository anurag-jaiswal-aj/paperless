# M60.5.3 — Account Recovery Execution

- Deleted target user `6b102765104fe7f1d2d452d0` (`m60-gate3-46861882@example.invalid`) in `paperless_staging.users`: `deletedCount: 1`, `remaining: 0`.
- Re-registered `m60-gate3-46861882@example.invalid` via `POST /api/auth/register`: `status=201`, `user_id=6b103758104fe7f1d2d452d4`.
- Extracted `token` from `Set-Cookie` in memory and verified `GET /api/auth/me` with `Authorization: Bearer <token>`: `me_status=200`.
