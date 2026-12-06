# M60.5.5 — Account Recreation & Authentication

- `POST /api/auth/register` (`m60-gate3-46861882@example.invalid`, random in-memory password): `status=201`, `user_id=6b103c55104fe7f1d2d452dd`.
- Extracted `token` from `Set-Cookie` in memory and verified `GET /api/auth/me` with `Authorization: Bearer <token>`: `me_status=200`.
- No passwords, cookies, or bearer tokens printed or persisted.
