# M60.7.1-STAGING-RECOVERY — MongoDB Recovery

- Command: `docker start paperless-mongo-1`
- Verify: `docker inspect --format '{{.State.Status}} {{.State.Health.Status}}' paperless-mongo-1` (`running healthy`), `rs.status()`, and `paperless_staging` counts (`1/1/3/1`, `migrations: 0, locks: 0`).
