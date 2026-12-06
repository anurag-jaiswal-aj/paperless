# M49.1.1 — Gate 1 Retry Evidence (Staging Backup Image Build)

**Status:** **PASS**  
**Scope:** Executed only M49 Gate 1 (`docker compose -f docker-compose.staging.yml --env-file .env.m34-staging build backup`). No containers, volumes, networks, databases, or object-storage resources were created or modified.

---

## 1. Preflight & Build Commands

| Step | Exact Command | Exit Code | Result |
|---|---|---|---|
| Preflight | `docker info --format '{{.ServerVersion}}'` | `0` | `29.9.2` |
| Compose Validation | `docker compose -f docker-compose.staging.yml --env-file .env.m34-staging config --quiet` | `0` | Valid (no secrets printed) |
| Gate 1 Build | `docker compose -f docker-compose.staging.yml --env-file .env.m34-staging build backup` | `0` | `paperless-backup:latest` built (`19.2s`); `npm ci --omit=dev` succeeded |

---

## 2. Image Metadata Verification (No Container Started)

- **Command:** `docker image inspect paperless-backup:latest --format 'Id={{.Id}} RepoTags={{.RepoTags}} Architecture={{.Architecture}} OS={{.Os}} User={{.Config.User}} WorkingDir={{.Config.WorkingDir}}'` (`exit 0`)
- **Result:** `Id=sha256:8f95cbb120e358dbc2f718053fe41af2da1fa07310c5a256181802946367a855 RepoTags=[paperless-backup:latest] Architecture=arm64 OS=linux User=10001:10001 WorkingDir=/backup`

---

## 3. Preservation & Mandatory Stop

- `PROJECT_CONTEXT_HANDOVER.md` SHA-256 unchanged: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`
- Git status count: `156` entries preserved; `git diff --check`: `exit 0`
- Stopped after Gate 1; awaiting separate authorization for Gate 2+.
