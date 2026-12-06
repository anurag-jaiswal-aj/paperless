# M60.7.1-STAGING-RECOVERY — Recovery Preflight

- **Handover SHA-256**: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` — intact.
- **`.env.staging` mode**: `600`; **`git diff --check`**: exit `0`.
- **Volumes**: `paperless_mongo_data`, `paperless_minio_data`, `paperless_backup_spool` intact.
- **Containers**: All stopped (`exited`); no containers started in preflight.
