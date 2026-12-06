# Byte Identity Proof & Formal Invariant — Phase 2D.1K.14.1.7.5

## 1. Mathematical Statement of Proof Obligation PO-02

Let $\mathcal{B}_{\text{source}} = \langle c_1, c_2, \dots, c_n \rangle$ be the sequence of byte chunks emitted by the single underlying filesystem read stream $\mathcal{S}$.
Let $\mathcal{H}$ be the SHA-256 cryptographic hash function, and $\mathcal{L}$ be the byte length function:
$$\mathcal{L}(\mathcal{B}) = \sum_{i=1}^n |c_i|, \quad \mathcal{H}(\mathcal{B}) = \text{SHA256}\left(\bigoplus_{i=1}^n c_i\right)$$

Let $\mathcal{B}_{\text{consumed}}$ be the byte sequence received by the network socket connected to S3/MinIO.

**Proof Goal:**
Prove that:
$$\mathcal{B}_{\text{consumed}} \equiv \mathcal{B}_{\text{source}}$$
and that the recorded journal metadata satisfies:
$$\text{payloadSize} = \mathcal{L}(\mathcal{B}_{\text{consumed}}), \quad \text{payloadHash} = \mathcal{H}(\mathcal{B}_{\text{consumed}})$$

## 2. Proof via Stream Transform Invariants

1. **Identity Transform Property:**
   The `SinglePassStreamHasher` inherits from Node.js `stream.Transform`. In its `_transform(chunk, encoding, callback)` method:
   $$\text{push}(c_i)$$
   is invoked with the exact chunk $c_i$ without modification, slicing, concatenation, or re-encoding. Therefore:
   $$\mathcal{B}_{\text{consumed}} = \bigcup_{i=1}^n c_i = \mathcal{B}_{\text{source}}$$
2. **Incremental State Invariance:**
   For every chunk $c_i$ passed to `push(c_i)`:
   - `_bytesObserved` is incremented by $|c_i|$.
   - `_hasher.update(c_i)` incorporates $c_i$ into the internal SHA-256 state machine.
   Therefore, at `_flush()`, the accumulated length is:
   $$\sum_{i=1}^n |c_i| = \mathcal{L}(\mathcal{B}_{\text{consumed}})$$
   and the digest output is:
   $$\text{digest} = \mathcal{H}(\mathcal{B}_{\text{consumed}})$$
3. **Impossibility of TOCTOU:**
   Because there is only **one** `fs.createReadStream` call:
   - The filesystem inode and file descriptor are opened exactly once.
   - Any external modification to the disk file after chunk $c_k$ is read either alters subsequent chunks $c_{k+1}$ (which are simultaneously hashed and uploaded) or causes an I/O error (`EIO`, `EBADF`).
   - In either case, the hash computed by the transform stream strictly and unconditionally describes the exact bytes transmitted over the network to S3.
   - A discrepancy between the recorded hash and the uploaded bytes is mathematically impossible:
   $$\text{Pr}\left(\mathcal{H}_{\text{recorded}} \neq \mathcal{H}(\mathcal{B}_{\text{uploaded}})\right) = 0$$
