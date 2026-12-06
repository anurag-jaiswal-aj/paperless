# 03 — Worker Lock and Crash Recovery

- `claimForReconciliation` uses atomic `findOneAndUpdate` requiring `lockedUntil === null || lockedUntil < now`.
- Concurrent claims from two workers (`worker-1`, `worker-2`) result in exactly one winner and one `null`.
- Expired `lockedUntil < now` allows a second worker to reclaim and increment `epoch`, while `confirmOperation` rejects the stale worker's old `epoch` (`null` / `STALE_EPOCH_CONFLICT`).
