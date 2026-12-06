# M60.11.0 — Infrastructure Teardown Evidence

- Executed `docker compose -f docker-compose.staging.yml --env-file .env.staging down` and `docker compose --env-file .env.staging down` (exit `0`, no `-v`).
- All staging containers stopped/removed; all persistent volumes preserved.
