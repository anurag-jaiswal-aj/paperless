# M60.6.12 — Image Build Results

- **Command**: `docker build --pull=false -t paperless-server:m60-6-12-validate ./server`
- **Exit code**: `0`
- **Image ID**: `sha256:4473c673511b16cc88c146b0ff18c6b8f31e689b43016a8539fe612f88894a1d`
- **Created**: `2026-12-05T09:34:50.384185136Z`
- **Size**: `277585748` bytes (~277.6 MB)
- **Config**:
  - `User`: `node`
  - `WorkingDir`: `/app`
  - `Entrypoint`: `[docker-entrypoint.sh]`
  - `Cmd`: `[node src/server.js]`
  - `ExposedPorts`: `5000/tcp`
  - `Layers`: `9`
