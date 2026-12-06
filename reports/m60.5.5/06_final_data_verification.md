# M60.5.5 — Final Data Verification

- `paperless_staging` counts:
  - `users` (`m60-gate3-46861882@example.invalid`, `_id: 6b103c55104fe7f1d2d452dd`): `1`
  - `forms` (`_id: 6b103c55104fe7f1d2d452e3`, `ownerId: 6b103c55104fe7f1d2d452dd`, `status: 'published'`): `1`
  - `questions` (`formId: 6b103c55104fe7f1d2d452e3`): `3`
  - `responses` (`formId: 6b103c55104fe7f1d2d452e3`): `1`
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256 unchanged (`38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`); `.env.staging` mode `600`; `git diff --check` exited `0`.
