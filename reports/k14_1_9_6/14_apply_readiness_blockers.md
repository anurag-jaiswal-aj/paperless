# 14 — Apply Readiness Blockers

**Phase:** K.14.1.9.6

---

**Decision:** `BLOCKED`

Apply cannot be authorized until:
1. Read-only preflight completes with verified production identity, `rs.status()`, indexes, and K.14.1.7+ app/worker versions.
2. Verified pre-migration backup/snapshot is confirmed.
3. Separately authorized `--dry-run` is executed and reviewed.
4. Separate explicit `--apply` authorization is granted.
