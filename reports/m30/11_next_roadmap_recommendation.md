# M30 Next Roadmap Recommendation

**M31 — Release Blocker Closure (`format:check`, `storageJournalIntegration.test.js:1051`, and `backup/Dockerfile` Tooling)**
1. Resolve `storageJournalIntegration.test.js:1051` (`503` vs `200`).
2. Run `npm run format` (or align Prettier formatting) so `npm run format:check` passes cleanly.
3. Install/bundle `mongodump`, `mongorestore`, and `mc` in `backup/Dockerfile` and align `S3_BUCKET` / `:?` guards in `docker-compose.yml`.
