# Lint and Format Evidence

- **Root Lint Command:** `npm run lint` (`eslint client/src server/src`) -> Exit Code `0` (0 errors, 0 warnings).
- **Compose Validation:**
  - `docker compose -f docker-compose.yml config --quiet` -> Exit Code `0`
  - `docker compose -f docker-compose.staging.yml config --quiet` -> Exit Code `0`
