# Single-Pass Stream Design — Phase 2D.1K.14.1.7.5

## 1. Architectural Objective

Eliminate the double-read TOCTOU vulnerability (Finding CF-01) by ensuring that:
$$\text{Hashed byte sequence} \equiv \text{Staging-upload byte sequence}$$
Bytes read from temporary storage must pass through a single unified pipeline where cryptographic hashing, byte counting, and remote transmission occur concurrently on the exact same chunks.

## 2. Pipeline Architecture

```
[ Multer Spool: /tmp/upload-*.tmp ]
                │
                ▼ (Single ReadStream creation)
       fs.createReadStream()
                │
                ▼ (Piped or observed in-flight)
   ┌─────────────────────────────────────────┐
   │    HashingStreamObserver / Transform    │
   │  - Incremental crypto.createHash('sha256')│
   │  - Incremental byte counting            │
   │  - Backpressure transparent forwarding  │
   │  - Error forwarding without truncation  │
   └─────────────────────────────────────────┘
                │
                ▼
   ┌─────────────────────────────────────────┐
   │     AWS S3 PutObjectCommand Consumer    │
   │   (or S3StorageProvider uploadFile)     │
   └─────────────────────────────────────────┘
                │
                ▼ (Upon verified remote HTTP 200)
   ┌─────────────────────────────────────────┐
   │       Atomic Metadata Finalization      │
   │   { key, payloadSize, payloadHash, etag }│
   └─────────────────────────────────────────┘
```

## 3. Stream Observer Specification

For streaming inputs (Node.js `Readable`), the observer attaches to data chunks as they are read:
```javascript
export class SinglePassStreamHasher extends stream.Transform {
  constructor(options = {}) {
    super(options);
    this._hasher = crypto.createHash('sha256');
    this._bytesObserved = 0;
    this._completed = false;
    this._finalDigest = null;
  }

  _transform(chunk, encoding, callback) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding);
    this._bytesObserved += buf.length;
    this._hasher.update(buf);
    this.push(buf);
    callback();
  }

  _flush(callback) {
    this._completed = true;
    this._finalDigest = this._hasher.digest('hex');
    callback();
  }

  getProvenance() {
    if (!this._completed) {
      throw new Error('Provenance unavailable: stream has not completed transmission');
    }
    return {
      payloadSize: this._bytesObserved,
      payloadHash: this._finalDigest
    };
  }
}
```

## 4. Integration into StorageService.uploadFile

`StorageService.uploadFile(filePayload, path, mimeType, options = {})`:
1. If `filePayload` is a `Buffer`:
   - Exact byte identity is inherently guaranteed (Buffer is immutable in memory).
   - Size is `filePayload.length`.
   - Hash is `crypto.createHash('sha256').update(filePayload).digest('hex')`.
2. If `filePayload` is a `Readable` stream:
   - Construct `hasher = new SinglePassStreamHasher()`.
   - Pipe `filePayload.pipe(hasher)`.
   - S3 consumer consumes `hasher`.
   - Upon successful S3 completion, `hasher.getProvenance()` yields the verified `{ payloadSize, payloadHash }`.
   - Write-ahead `StorageJournal` entry updates `CONFIRMED` with the final verified hash and size.
3. Return value:
   - Returns `{ key: returnKey, payloadSize, payloadHash, etag }` if `options.returnMetadata: true`.
   - Returns `returnKey` if `options.returnMetadata` is omitted, maintaining 100% backward compatibility with all existing test suites.
