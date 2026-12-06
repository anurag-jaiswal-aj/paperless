# Existing Upload Call Graph & Forensic Inspection — Phase 2D.1K.14.1.7.5

## 1. End-to-End Upload Call Chain

```mermaid
flowchart TD
    Client["Client HTTP POST /api/responses/:formId"] --> Multer["Multer Middleware (multer.diskStorage)"]
    Multer --> Spool["Disk Spooling: /tmp/upload-[UUID].tmp"]
    Spool --> Controller["responseController.js: submitResponse()"]
    
    subgraph Double_Read_Vulnerability ["Vulnerability CF-01 (Double Read)"]
        Controller -->|Read 1: fs.promises.readFile()| ComputeMeta["computeUploadedFileMeta(item.file)"]
        ComputeMeta -->|Hash & Size| FileMeta["fileMeta: { payloadSize, payloadHash }"]
        
        Controller -->|Read 2: fs.createReadStream()| FileStream["fileStream = fs.createReadStream(path)"]
    end
    
    FileStream --> UploadFile["StorageService.uploadFile(fileStream, stagingKey, ...)"]
    UploadFile --> Normalize["normalizePayload(fileBuffer)"]
    Normalize --> BufferConcat["Buffer.concat(chunks) & recalculate hash"]
    BufferConcat --> JournalPut["StorageJournal.create(PUT_OBJECT, DISPATCHED)"]
    JournalPut --> S3Put["s3Provider.uploadFile(buffer, path, ...)"]
    S3Put --> S3Remote["AWS SDK PutObjectCommand -> S3/MinIO"]
    S3Remote --> ConfirmJournal["StorageJournal.updateOne(CONFIRMED)"]
    
    Controller --> CopyObject["StorageService.copyFile(stagingKey, finalKey, ...)"]
    FileMeta -.->|Propagated Metadata| CopyObject
    CopyObject --> DestJournal["StorageJournal.create(COPY, DISPATCHED)"]
```

## 2. Forensic Breakdown of Vulnerability CF-01

1. **Step 1: First Read (`computeUploadedFileMeta`):**
   In `server/src/controllers/responseController.js:139-143`:
   ```javascript
   const fileData = await fs.promises.readFile(file.path);
   return {
     payloadSize: fileData.length,
     payloadHash: crypto.createHash('sha256').update(fileData).digest('hex')
   };
   ```
   This reads the disk file `/tmp/upload-[UUID].tmp` in its entirety.

2. **Step 2: Second Read (`fileStream` Creation):**
   In `server/src/controllers/responseController.js:643-645`:
   ```javascript
   const fileStream = item.file.path && fs.existsSync(item.file.path)
     ? fs.createReadStream(item.file.path)
     : (item.file.buffer ? item.file.buffer : fs.createReadStream(item.file.path));
   ```
   This opens a brand new `fs.ReadStream` file descriptor pointing to `/tmp/upload-[UUID].tmp`.

3. **Step 3: Disconnected Metadata Propagation:**
   In `server/src/controllers/responseController.js:678-684`:
   ```javascript
   stagedFiles.push({
     item,
     stagingKey,
     finalKey,
     payloadSize: fileMeta.payloadSize,
     payloadHash: fileMeta.payloadHash
   });
   ```
   The metadata pushed into `stagedFiles` (and subsequently supplied to `StorageService.copyFile`) originates exclusively from **Read 1**, whereas the bytes uploaded to S3 staging originate from **Read 2**.

4. **Root Vulnerability:**
   If the file on disk is modified, truncated, or replaced between Read 1 and Read 2:
   $$\text{Hash}(\text{Read 1}) \neq \text{Hash}(\text{Read 2 Uploaded to S3})$$
   This breaks the fundamental invariant:
   $$\text{Hashed byte sequence} \equiv \text{Staging-upload byte sequence}$$

## 3. Inefficiency in StorageService (`normalizePayload`)

In `server/src/services/StorageService.js:27-41`:
When `uploadFile` received `fileStream`, `normalizePayload` looped over all chunks and buffered them into `const buffer = Buffer.concat(chunks)`.
This introduced two defects:
1. It defeated streaming backpressure, allocating the entire file into Node.js heap memory.
2. It performed a *third* hash calculation that was discarded without being returned to `responseController.js`.

## 4. Remediation Architecture

To eliminate the double-read and whole-file buffering:
1. `computeUploadedFileMeta` must be deprecated / removed from the staging upload loop.
2. The file stream (`fs.createReadStream(item.file.path)`) or buffer (`item.file.buffer`) must be passed into `StorageService.uploadFile()` directly.
3. `StorageService.uploadFile()` must use an inline single-pass stream observer/transform that computes `payloadSize` and `payloadHash` incrementally as bytes are consumed by the upload.
4. `StorageService.uploadFile()` must return the verified `{ key, payloadSize, payloadHash, etag }`.
5. `responseController.js` must consume the exact `payloadSize` and `payloadHash` returned by `StorageService.uploadFile()`, guaranteeing that `stagedFiles` and `copyFile()` reflect the *exact* byte sequence transmitted to S3.
