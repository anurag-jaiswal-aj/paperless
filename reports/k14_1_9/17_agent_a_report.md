# Agent A Report — Migration Architecture & Database Safety

**Agent ID:** `272b404a-b0ce-441e-886b-86019dd129a3`
**Mode:** Strictly Read-Only Inspection

Recommended durable `StorageJournalMigrationLedger`, atomic `withRequiredTransaction` commit of ledger + `StorageJournal` update, durable `StorageJournalMigrationLease` with monotonic `fenceEpoch`, and `TTLMonitor` coordination without dropping `idx_storage_journal_ttl_vacuum`.
