# M60.3.4 — IPv4 Readiness Execution

- **URL**: `http://127.0.0.1:5000/api/health/ready`
- **Method**: Single GET request via Python `subprocess.run` passing `X-Paperless-Ingress-Secret` to `curl --config -` (stdin), suppressing body and never exposing the secret.
- **Result**: **`curl_exit=0`**, **`http_status=200`**.
