# Offline Validation Guide (K.14.1.9.7)

Run the offline validator locally (zero DB/network/secret access):

```bash
node scripts/validateStorageJournalProductionEvidence.js --evidence <path-to-sanitized-evidence.json> --json
```

Exit codes:
- `0`: Structurally valid, internally consistent, provenance verified, and operationally ready.
- `1`: Structural or internal consistency failure.
- `2`: Provenance verification failure.
- `3`: Operational readiness failure (stale evidence, failed backup/restore, or blocking limitation).
