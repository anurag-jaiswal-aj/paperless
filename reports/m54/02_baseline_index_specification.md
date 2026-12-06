# M54 — Baseline Index Specification

- Created [000001_baseline_indexes.mjs](file:///Users/anurag/Developer/paperless/server/migrations/000001_baseline_indexes.mjs) (`id: '000001_baseline_indexes'`, `version: 1`, `requiresTransaction: false`) defining 25 explicit indexes across `users`, `forms`, `questions`, `responses`, `storage_operations`, `submissionreservations`, `deletioncleanupjobs`, `loginaccounts`, `loginpairs`, `backup_leases`, `app_instance_leases`, and `app_instance_lease_slots`.
- Includes all correctness-essential unique constraints and TTL indexes (`expireAfterSeconds: 0`).
