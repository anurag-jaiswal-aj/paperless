# Effective Compose Validation

- `docker compose -f docker-compose.yml config --quiet` -> Exit Code `0`.
- `docker compose -f docker-compose.staging.yml config --quiet` -> Exit Code `0`.
Both resolve identical `server` security, memory, tmpfs, and admission defaults.
