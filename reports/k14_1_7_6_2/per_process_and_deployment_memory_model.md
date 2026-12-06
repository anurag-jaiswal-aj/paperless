# Phase 2D.1K.14.1.7.6.2: Deliverable 09 — Per-Process & Deployment Memory Model

## 1. Mathematical Memory Model

The active heap buffer allocated to uploads is governed by the two operational regimes:

### Regime 1: Ingress Load within Socket Capacity ($R \le 50$)
Every admitted upload is assigned an active socket immediately:
$$M_{\text{active}}(R) = R \times M_{\text{stream}} \le R \times 232\text{ KiB}$$
For $R = 50$:
$$M_{\text{active}}(50) \le 50 \times 232\text{ KiB} = 11.6\text{ MiB} \le 12.8\text{ MiB}$$
This rigorously confirms the 12.5 MiB estimate for active sockets.

### Regime 2: Over-Capacity Ingress Load ($R > 50$)
Active sockets remain capped at 50, while excess requests $R - 50$ queue in `agent.requests`:
$$\text{Heap}_{\text{upload}}(R) \approx (50 \times 232\text{ KiB}) + ((R - 50) \times 216\text{ KiB}) \approx 11.6\text{ MiB} + (R - 50) \times 216\text{ KiB}$$

## 2. Deployment-Wide Guarantee

Because Paperless enforces a **single-instance singleton deployment lease** (`INSTANCE_LEASE_SINGLETON_ID` in `instanceLeaseService.js`), there is exactly **one** active mutating instance in the cluster.
- Deployment multiplier = 1.
- Global active network upload concurrency = **50**.
- Global active socket payload memory = **$\le 12.8\text{ MiB}$**.

## 3. Classification Refinement

- **Transport Stream Layer**: **Category A** (Genuine Bounded Streaming, $O(1)$ relative to file size $S$).
- **Socket Pool Layer**: **Category A** (Enforced 50-socket ceiling, $\le 12.8\text{ MiB}$).
- **Deployment Ingress Layer**: **Conditional Category A (Admission-Dependent)**. Memory is strictly bounded to 12.5 MiB under ingress loads $R \le 50$. Under unthrottled burst arrivals ($R \gg 50$), heap grows linearly with queued request count at $\approx 216\text{ KiB}$ per queued request.
