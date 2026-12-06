# Phase 2D.1K.14.1.7: Fence Slot Mapping & OCC Analysis

**Phase:** Phase 2D.1K.14.1.7 (Causal Write Fence & Transaction Atomicity Implementation)  
**Execution Timestamp:** 2026-11-24T22:35:15+05:30  
**Authority:** Principal Implementation Engineer  

---

## 1. 16-Slot Allocation Formula & Mechanics

The system partitions transactional fencing across 16 documents in the `instanceleaseslots` collection:
`slot_0`, `slot_1`, `slot_2`, ..., `slot_15`.

In `server/src/utils/dbTransaction.js:142-151`:
```javascript
const SLOT_COUNT = 16;
export const computeDesignatedSlotId = (partitionKey) => {
  if (!partitionKey || typeof partitionKey !== 'string') {
    return 'slot_0';
  }
  let hash = 0;
  for (let i = 0; i < partitionKey.length; i++) {
    hash = (hash << 5) - hash + partitionKey.charCodeAt(i);
    hash |= 0;
  }
  const slotIndex = Math.abs(hash) % SLOT_COUNT;
  return `slot_${slotIndex}`;
};
```

---

## 2. Collision Domain Mapping: Publication vs Barriers

1. **Publication Transaction:**
   $T_{\text{pub}}$ uses `partitionKey: String(formId)` to deterministically derive $S_{\text{pub}} = \text{computeDesignatedSlotId}(\text{String}(formId))$.
   $S_{\text{pub}} \in \{\text{'slot\_0'}, \dots, \text{'slot\_15'}\}$.
2. **Standby Leader Takeover Barrier:**
   In `server/src/services/instanceLeaseService.js:476-489`, the takeover barrier updates:
   `{ _id: { $in: ALL_16_SLOT_IDS } }`
   where `ALL_16_SLOT_IDS` contains all 16 slots.
3. **Collision Guarantee:**
   Because $S_{\text{pub}} \in \text{ALL\_16\_SLOT\_IDS}$, the takeover barrier is mathematically guaranteed to mutate the exact document that $T_{\text{pub}}$ mutates, enforcing a WiredTiger write-write conflict.
4. **Vulnerability Remediated in Phase B:**
   `dbTransaction.js:195` previously had `txOptions.partitionKey || txOptions.requestId || crypto.randomUUID()`.
   If `partitionKey` was omitted, the random UUID mapped to a random slot, with a 93.75% probability of missing the designated slot. Phase B removes this fallback and mandates a valid string `partitionKey`.
