# Old Application Compatibility

- Pre-K.14.1.7 app instances can write `COMMITTED` records with finite `vacuumAt`; runbook (`docs/operations/storage-journal-retention-migration.md`) requires upgrading all instances to K.14.1.7+ before `--apply`.
