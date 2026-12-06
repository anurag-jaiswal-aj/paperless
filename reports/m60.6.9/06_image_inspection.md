# M60.6.9 — Image Inspection

- **Command attempted**: `docker build -t paperless-server:m60-6-9-test ./server`
- **Exit code**: `1`
- **Output**: `ERROR: Cannot connect to the Docker daemon at unix:///Users/anurag/.docker/run/docker.sock. Is the docker daemon running?`
- **Limitation**: Because the local Docker daemon is not running, a real image build and `/app/migrations` filesystem inspection could not be performed in this milestone. Static Dockerfile assertions passed (`48/48` in `dockerNetworkConnectivity.test.js`), but runtime-image verification remains pending until Docker is available.
