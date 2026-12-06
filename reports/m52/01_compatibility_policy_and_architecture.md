# M52 — Compatibility Policy & Architecture

- **Configuration (`SCHEMA_COMPATIBILITY_MODE`):** `legacy` (default) or `enforce`; invalid values fail closed with `COMPATIBILITY_CONFIGURATION_INVALID`.
- **`legacy` mode:** Allows startup with a structured warning (`LEGACY_UNMANAGED`) when `schema_migrations` is absent, while still **blocking** on active locks (`MIGRATION_LOCKED`), `running`/`failed` migrations (`MIGRATION_RUNNING`/`MIGRATION_FAILED`), checksum mismatches (`CHECKSUM_MISMATCH`), or unknown applied migrations (`UNKNOWN_MIGRATION`).
- **`enforce` mode:** Blocks startup if `schema_migrations` is absent or any required migration is pending (`MIGRATION_REQUIRED`).
