# Phase 2D.1K.14.1.7.6.1: Deliverable 07 — Transform Source Analysis

## 1. Source Implementation Inspection

The transform pipeline is implemented in `server/src/services/StorageService.js` (lines 28–105).

```javascript
// server/src/services/StorageService.js:28-105
export class HashingByteCounterTransform extends Transform {
  constructor(options = {}) {
    const { maxBytes = Infinity, algorithm = 'sha256', ...streamOptions } = options;
    super({
      ...streamOptions,
      highWaterMark: streamOptions.highWaterMark ?? 64 * 1024
    });

    this.hasher = crypto.createHash(algorithm);
    this.bytesCounted = 0;
    this.maxBytes = maxBytes;
    this.digestHex = null;
    this.completed = false;
  }

  _transform(chunk, encoding, callback) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding);
    const newTotal = this.bytesCounted + buf.length;

    // Fail-closed byte ceiling enforcement
    if (newTotal > this.maxBytes) {
      const err = new Error(`File size exceeds maximum limit of ${this.maxBytes} bytes`);
      err.code = 'LIMIT_FILE_SIZE';
      err.status = 413;
      err.statusCode = 413;
      err.bytesCounted = newTotal;
      err.maxBytes = this.maxBytes;
      return callback(err);
    }

    this.bytesCounted = newTotal;
    this.hasher.update(buf);

    // Pass chunk immediately to downstream consumer; local reference 'buf' falls out of scope
    callback(null, buf);
  }

  _flush(callback) {
    if (!this.digestHex) {
      this.digestHex = this.hasher.digest('hex');
    }
    this.completed = true;
    callback();
  }

  get payloadSize() {
    return this.bytesCounted;
  }

  get payloadHash() {
    return this.digestHex;
  }

  getMetadata() {
    if (!this.completed || !this.digestHex) {
      throw new Error('Streaming metadata cannot be read before stream finalization');
    }
    return {
      payloadSize: this.bytesCounted,
      payloadHash: this.digestHex
    };
  }
}
```

## 2. Invariant Audit Findings

1. **Incremental Processing**: Each chunk updates OpenSSL SHA-256 state synchronously via `this.hasher.update(buf)` and increments `this.bytesCounted`.
2. **Zero Complete-Payload Buffering**: The incoming chunk is forwarded directly via `callback(null, buf)`. No `chunks.push()` array or intermediate accumulation exists in the streaming path.
3. **No `Buffer.concat()` on Streams**: Spy assertions on `Buffer.concat` in test `T30` independently prove that no whole-file buffer concatenation occurs on streamed file uploads.
4. **Fail-Closed Size Limit**: The size check (`newTotal > this.maxBytes`) executes *prior* to `hasher.update()` and *prior* to `callback(null, buf)`. Excess chunks never reach the hasher or downstream socket.
5. **Exact Sequence Equivalence**: Because chunks are fed sequentially through `_transform` and forwarded unmodified, $\text{Hashed Byte Sequence} \equiv \text{Uploaded Byte Sequence}$.
