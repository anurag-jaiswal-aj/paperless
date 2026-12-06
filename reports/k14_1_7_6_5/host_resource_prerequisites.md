# Host Resource Prerequisites

- **Canonical Document:** `docs/deployment/resource-requirements.md`
- **Planning Target:** At least **4 GB physical RAM** for the full multi-container stack (`server`, `mongo`, `minio`, `client`, `backup`), qualified as a planning target subject to actual workload validation (not a universal mathematical guarantee).
- **MongoDB & MinIO:** Neither has `mem_limit` in Compose; operators must monitor host RAM, WiredTiger cache, and cgroup memory events.
- **Swap:** Optional host-level operational decision; does not replace physical RAM.
