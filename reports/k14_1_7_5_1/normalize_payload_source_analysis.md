# Phase 2D.1K.14.1.7.5.1: Deliverable 3 — `normalizePayload()` Source Code & Call Chain Analysis

## 1. Source Location & Implementation

In [server/src/services/StorageService.js](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L20-L52):

```javascript
export const normalizePayload = async (filePayload) => {
  if (Buffer.isBuffer(filePayload)) {
    const payloadSize = filePayload.length;
    const payloadHash = crypto.createHash('sha256').update(filePayload).digest('hex');
    return { buffer: filePayload, payloadSize, payloadHash };
  }

  if (filePayload && typeof filePayload.pipe === 'function') {
    const chunks = [];
    const hash = crypto.createHash('sha256');
    let payloadSize = 0;

    for await (const chunk of filePayload) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      chunks.push(buf);
      hash.update(buf);
      payloadSize += buf.length;
    }

    const buffer = Buffer.concat(chunks);
    const payloadHash = hash.digest('hex');
    return { buffer, payloadSize, payloadHash };
  }

  if (typeof filePayload === 'string') {
    const buffer = Buffer.from(filePayload, 'utf8');
    const payloadSize = buffer.length;
    const payloadHash = crypto.createHash('sha256').update(buffer).digest('hex');
    return { buffer, payloadSize, payloadHash };
  }

  throw new TypeError('Invalid file payload: Expected Buffer, Stream, or String');
};
```

---

## 2. Complete Call Chain into `uploadFile()`

The call chain from controller HTTP request down to S3 provider is:

1. **HTTP Ingestion**:
   [responseController.js:644-646](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L644-L646):
   ```javascript
   const fileStream = item.file.path && fs.existsSync(item.file.path)
     ? fs.createReadStream(item.file.path)
     : (item.file.buffer ? item.file.buffer : fs.createReadStream(item.file.path));
   ```
2. **StorageService Invocation**:
   [responseController.js:659-664](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L659-L664):
   ```javascript
   const uploadResult = await storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, {
     formId: form._id,
     reservationLeaseId: leaseId,
     abortSignal: uploadAbortController.signal,
     returnMetadata: true
   });
   ```
3. **Payload Normalization**:
   [StorageService.js:130](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L130):
   ```javascript
   const { buffer, payloadSize, payloadHash } = await normalizePayload(fileBuffer);
   ```
4. **Provider Invocation**:
   [StorageService.js:160-167](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L160-L167):
   ```javascript
   s3Result = await s3Provider.uploadFile(buffer, path, mimeType, {
     ...options,
     metadata: {
       'operation-id': operationId,
       'payload-hash': payloadHash
     },
     returnMetadata: true
   });
   ```
5. **AWS SDK Execution**:
   [S3StorageProvider.js:144-152](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L144-L152):
   ```javascript
   const command = new PutObjectCommand({
     Bucket: this.bucket,
     Key: path,
     Body: fileBuffer, // <-- Here, fileBuffer is the materialized Buffer from step 3!
     ContentType: mimeType,
     ...(options.metadata ? { Metadata: options.metadata } : {})
   });
   const response = await this.client.send(command, { abortSignal: signal });
   ```

---

## 3. Findings

1. `normalizePayload()` consumes the entire input stream sequentially before returning.
2. It accumulates all incoming chunks into an array `chunks`.
3. It constructs a monolithic `Buffer` via `Buffer.concat(chunks)`.
4. Downstream `s3Provider.uploadFile` receives this complete `Buffer`, never a stream.
5. S3 transmission does not begin until the entire file has been read from disk and buffered in RAM.
