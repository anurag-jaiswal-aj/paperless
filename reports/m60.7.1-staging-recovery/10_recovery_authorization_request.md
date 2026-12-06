# M60.7.1-STAGING-RECOVERY — Recovery Authorization Request

**M60.7.1-STAGING-RECOVERY-PREFLIGHT — PASS**

## Exact Recovery Command
```sh
docker start paperless-mongo-1 paperless-minio-1 paperless-backup-1
```
- `paperless-server` remains stopped until its separate `M60.7.1-deploy` rebuild/recreation.

## Authorization Required
```text
Authorize M60.7.1-STAGING-RECOVERY: start existing paperless-mongo-1, paperless-minio-1, and paperless-backup-1 containers without recreating them, and verify DB and backup integrity.
```
