# M30 Remediation Decisions

| Finding | Classification | Action |
|---|---|---|
| `docker-compose.yml` circular `server` `depends_on` | Required pre-release remediation | **Fixed in M30** |
| `README.md` port (`5001`->`8080`) & env var drift | Required pre-release remediation | **Fixed in M30** |
| `backup/Dockerfile` missing `mongodump`/`mc` | **Release Blocker** | Deferred to M31 (requires Docker build verification) |
| `npm run format:check` failing on 118 files | **Release Blocker** | Deferred to M31 (CI `lint-and-build` fails) |
| `storageJournalIntegration.test.js:1051` (`503` vs `200`) | **Release Blocker** | Deferred to M31 (CI `test` fails) |
| `csrfProtection.js` / `aiController.js` Low items | Acceptable documented limitation | Future improvement |
