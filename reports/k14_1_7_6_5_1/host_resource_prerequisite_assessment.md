# Host Resource Prerequisite Assessment

- **4 GB Physical RAM Target:** Properly qualified in `docs/deployment/resource-requirements.md` as a minimum planning target, not a universal guarantee.
- **Stack Accounting:** `server` (`1024M`) and `backup` (`512M`) are capped; `mongo`, `minio`, and `client` have no `mem_limit` in Compose.
- **Operator Checks:** Read-only commands (`free -h`, `swapon --show`, `docker stats`, `docker inspect`, cgroup v2 files) are documented.
