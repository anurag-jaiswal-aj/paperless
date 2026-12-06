# Deployment Documentation Review

- **Created:** `docs/deployment/resource-requirements.md`
- **Verified:** No pre-existing `docs/` directory or duplicate deployment guide existed.
- **Coverage:** Server container limits, `/tmp` tmpfs volatility and 500 MiB payload / 268 MiB headroom, corrected memory accounting model, 10-item host verification checklist, qualified 4 GB RAM target, optional MongoDB/swap notes, and safe read-only verification commands (`free -h`, `swapon --show`, `docker stats`, `docker inspect`, cgroup v2 paths).
