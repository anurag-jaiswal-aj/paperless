# M60.6.14 — Authorization Plan

## Authorization A — Staging `BACKUP_INTERNAL_TOKEN` Enablement
> `Authorize M60.6.14-A: add BACKUP_INTERNAL_TOKEN to .env.staging (0600) and recreate only staging server and backup containers with Compose --no-deps.`

## Authorization B — Gate 4 Coordinated Staging Backup
> `Authorize M60.6.14-B: execute one M60 Gate 4 coordinated staging backup using the enabled BACKUP_INTERNAL_TOKEN and in-memory MC_HOST_paperless alias.`
