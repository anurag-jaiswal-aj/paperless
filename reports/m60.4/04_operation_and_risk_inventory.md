# M60.4 — Operation & Risk Inventory

| Field | Detail |
| :--- | :--- |
| **Operation** | Seed synthetic user, form, question, and response via authenticated staging HTTP API (`http://127.0.0.1:5000/api/...` with `X-Paperless-Ingress-Secret` via `curl --config -` / Python) |
| **Target** | Staging `paperless-server` -> staging `mongo` (`users`, `forms`, `questions`, `responses`) |
| **Mutation** | Inserts synthetic test documents only (non-destructive) |
| **Preconditions** | Gate 2 closed (`PASS`), staging stack healthy, `.env.staging` mode `600` |
| **Evidence** | HTTP `201`/`200` responses and synthetic IDs recorded (no secrets/tokens logged) |
| **Failure behavior** | Stop on non-2xx; do not retry destructively or restart containers |
| **Reversibility** | Reversible (synthetic documents can be deleted or wiped on staging teardown) |
| **Approval** | Requires separate explicit operator authorization for Gate 3 |
