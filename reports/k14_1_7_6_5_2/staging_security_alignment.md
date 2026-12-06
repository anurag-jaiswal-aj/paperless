# Staging Security Alignment

- **File:** `docker-compose.staging.yml` (`services.server`, lines 99–108)
- **Added:** `user: "1000:1000"`, `security_opt: [no-new-privileges:true]`, `cap_drop: [ALL]`.
- **Preserved:** `read_only: true`, `/tmp:mode=1777,size=768M`, `mem_limit: 1024m`, `256M` reservation, `NODE_OPTIONS=--max-old-space-size=256`, `UPLOAD_ADMISSION_*` defaults, networks, volumes, `depends_on`.
