# Phase 2D.1K.14.1.7.6.1: Deliverable 08 — S3 Transport Source Analysis

## 1. SDK Egress Pipeline & Body Passing

In `server/src/services/StorageService.js:338–348`, streaming payloads are routed through `executeStreamUpload()`:
```javascript
s3Result = await executeStreamUpload({
  sourceStream: fileBuffer,
  transform: streamTransform,
  uploadFn: (streamPayload, linkedSignal) =>
    s3Provider.uploadFile(streamPayload, path, mimeType, {
      ...s3Options,
      abortSignal: linkedSignal
    }),
  parentSignal: options.abortSignal || options.signal
});
```

In `server/src/services/S3StorageProvider.js:144–152`:
```javascript
const command = new PutObjectCommand({
  Bucket: this.bucket,
  Key: path,
  Body: fileBuffer, // streamTransform (Readable)
  ContentType: mimeType,
  ...(options.metadata ? { Metadata: options.metadata } : {})
});
const response = await this.client.send(command, { abortSignal: signal });
```

## 2. Low-Level Transport Execution in `@smithy/node-http-handler`

When `client.send(command)` is invoked:
1. **Flexible Checksums Middleware**: In `@aws-sdk/checksums`, `requestStreamBufferSize` defaults to `0`, bypassing `createBufferedReadable`. The stream is wrapped in `getAwsChunkedEncodingStream()` which chunks and frames data on-the-fly without heap accumulation.
2. **HTTP Handler Dispatch**: In `@smithy/node-http-handler/dist-es/write-request-body.js:36`:
   ```javascript
   function writeBody(httpRequest, body) {
     if (body instanceof Readable) {
       body.pipe(httpRequest);
       return;
     }
     // ...
   }
   ```
   The stream is piped directly to Node's native `http.ClientRequest`.
3. **Absence of Whole-File Materialization**: At no point in the `@aws-sdk` or `@smithy` pipeline is the stream buffered into a contiguous `Buffer`. Chunks flow directly from the transform stream into the TLS/TCP socket write queue.
