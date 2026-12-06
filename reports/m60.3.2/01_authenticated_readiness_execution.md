# M60.3.2 — Authenticated Readiness Execution

- **Endpoint**: `http://localhost:5000/api/health/ready`
- **Method**: Python `subprocess.run` passing `X-Paperless-Ingress-Secret` via `curl --config -` (stdin), without exposing the secret in CLI args, logs, or reports.
- **Result**: `curl_exit=22`, `http_status=403`.
- **Action**: Stopped per failure-handling rules without retrying, restarting containers, or modifying configuration.
