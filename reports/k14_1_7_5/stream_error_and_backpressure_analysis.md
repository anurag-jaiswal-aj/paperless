# Stream Error and Backpressure Analysis — Phase 2D.1K.14.1.7.5

## 1. Backpressure Management

Node.js streams implement backpressure via the `highWaterMark` buffer threshold.
In the single-pass upload pipeline:
1. `fs.createReadStream` produces chunks at the default `highWaterMark` (64 KB).
2. `SinglePassStreamHasher` (subclassing `stream.Transform`) receives chunks via `_transform(chunk, encoding, callback)`:
   - When the downstream S3 consumer's internal buffer is full, `this.push(buf)` returns `false`.
   - The transform stream defers calling `callback()` until the downstream consumer drains, pausing `fs.createReadStream`.
3. This guarantees constant $\mathcal{O}(1)$ memory consumption regardless of whether the file is 10 KB or 100 GB.
4. Unbounded heap allocation via `Buffer.concat` is prevented.

## 2. Stream Error Propagation Matrix

| Fault Point | Scenario | Propagation Mechanism | Final State |
| :--- | :--- | :--- | :--- |
| **Source Stream** | File unlinked or truncated mid-read (`ENOENT`, `EIO`) | `error` event emitted on source stream; forwarded to pipeline / S3 client | S3 upload rejects; metadata unfinalized; staging key marked failed |
| **Transform Stream** | Checksum computation or buffer failure | `destroy(err)` called on transform | Downstream consumer aborted; pipeline terminates with error |
| **Network Consumer** | Connection reset or socket timeout (`ECONNRESET`, `TimeoutError`) | S3 client aborts request and rejects upload promise | `StorageJournal` marked `AMBIGUOUS` (40s quarantine); metadata not committed |
| **Client Abort** | HTTP connection closed by client (`uploadAbortController.signal`) | Abort signal aborts `S3Client.send()`; source stream destroyed | Operation aborted; reservations cleaned up; no orphan committed |

## 3. Strict Pre-Finalization Guarantee

Under no circumstances can `getProvenance()` return a valid payload hash or size if the stream aborted, truncated, or errored out prior to `_flush()`:
- `_completed` boolean remains `false` until `_flush()` successfully executes.
- If called prematurely or on an errored stream, `getProvenance()` throws `Error('Provenance unavailable: stream has not completed transmission')`.
- This ensures that incomplete or corrupt byte streams can never produce valid cryptographic metadata.
