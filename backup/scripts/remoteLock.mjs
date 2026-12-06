import crypto from 'node:crypto';

export const LOCK_FORMAT_VERSION = 1;
export const REMOTE_LOCK_MODES = {
  S3_IF_MATCH: 's3-if-match',
  CONDITIONAL_PUT_ONLY: 'conditional-put-only',
};

const LOCAL_OR_MINIO_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'minio']);

/**
 * Resolves and enforces fail-closed provider lock capability policy.
 * Never allows s3-if-match on MinIO, unverified providers, or plaintext/local/MinIO endpoints.
 */
export function resolveRemoteLockPolicy({ lockMode, provider = 'minio', endpoint } = {}) {
  const normalizedMode = typeof lockMode === 'string' ? lockMode.trim() : '';
  const normalizedProvider = typeof provider === 'string' ? provider.trim().toLowerCase() : 'unknown';

  if (
    normalizedMode !== REMOTE_LOCK_MODES.S3_IF_MATCH &&
    normalizedMode !== REMOTE_LOCK_MODES.CONDITIONAL_PUT_ONLY
  ) {
    throw new RemoteLockError(
      `Unsupported or missing REMOTE_LOCK_MODE (${normalizedMode || 'unset'}): must be 'conditional-put-only' or 's3-if-match'`,
      {
        code: 'LOCK_UNSUPPORTED_PROVIDER',
        exitCode: 8,
      }
    );
  }

  if (normalizedMode === REMOTE_LOCK_MODES.S3_IF_MATCH && normalizedProvider !== 'aws-s3') {
    throw new RemoteLockError(
      `REMOTE_LOCK_MODE='s3-if-match' is rejected for provider '${normalizedProvider}': DeleteObject.IfMatch is not enforced`,
      {
        code: 'LOCK_UNSUPPORTED_PROVIDER',
        exitCode: 8,
      }
    );
  }

  if (normalizedMode === REMOTE_LOCK_MODES.S3_IF_MATCH && endpoint) {
    let parsed;
    try {
      parsed = new URL(endpoint);
    } catch {
      throw new RemoteLockError('Malformed endpoint for aws-s3 lock policy', {
        code: 'LOCK_UNSUPPORTED_PROVIDER',
        exitCode: 8,
      });
    }
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol !== 'https:' ||
      LOCAL_OR_MINIO_HOSTS.has(host) ||
      host.endsWith('.minio')
    ) {
      throw new RemoteLockError(
        `REMOTE_LOCK_MODE='s3-if-match' with provider 'aws-s3' requires an HTTPS non-local/non-MinIO endpoint`,
        {
          code: 'LOCK_UNSUPPORTED_PROVIDER',
          exitCode: 8,
        }
      );
    }
  }

  return {
    lockMode: normalizedMode,
    provider: normalizedProvider,
  };
}

/**
 * Parses an MC_HOST_<alias> URL (e.g. https://accessKey:secretKey@host:port)
 * into an S3Client wrapper for atomic lock operations.
 */
export async function createS3ClientFromMcHost({ mcHost, region = 'us-east-1' }) {
  if (typeof mcHost !== 'string' || mcHost.trim().length === 0) {
    throw new RemoteLockError('Missing MC_HOST_<alias> URL for S3 lock client', {
      code: 'LOCK_CONFIG_INVALID',
      exitCode: 1,
    });
  }

  let parsed;
  try {
    parsed = new URL(mcHost.trim());
  } catch {
    throw new RemoteLockError('Malformed MC_HOST_<alias> URL for S3 lock client', {
      code: 'LOCK_CONFIG_INVALID',
      exitCode: 1,
    });
  }

  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    !parsed.host ||
    !parsed.username ||
    !parsed.password
  ) {
    throw new RemoteLockError(
      'MC_HOST_<alias> URL must include http(s) protocol, host, access key, and secret key',
      {
        code: 'LOCK_CONFIG_INVALID',
        exitCode: 1,
      }
    );
  }

  const { S3Client, PutObjectCommand, DeleteObjectCommand } = await import('@aws-sdk/client-s3');
  const client = new S3Client({
    endpoint: `${parsed.protocol}//${parsed.host}`,
    region: String(region || 'us-east-1').trim() || 'us-east-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: decodeURIComponent(parsed.username),
      secretAccessKey: decodeURIComponent(parsed.password),
    },
  });

  return {
    putObject: (input) => client.send(new PutObjectCommand(input)),
    deleteObject: (input) => client.send(new DeleteObjectCommand(input)),
  };
}

export class RemoteLockError extends Error {
  constructor(message, { code = 'LOCK_ERROR', exitCode = 8, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'RemoteLockError';
    this.code = code;
    this.exitCode = exitCode;
  }
}

/**
 * Derives a deterministic, collision-free lock key scoped to backupId.
 */
export function deriveLockKey(backupId) {
  if (typeof backupId !== 'string' || backupId.length === 0) {
    throw new RemoteLockError('Invalid backupId for remote lock key', {
      code: 'LOCK_INVALID_BACKUP_ID',
      exitCode: 1,
    });
  }
  if (
    backupId.includes('/') ||
    backupId.includes('\\') ||
    backupId.includes('..') ||
    backupId === '.' ||
    backupId.trim() !== backupId
  ) {
    throw new RemoteLockError(`Unsafe backupId for remote lock key: ${backupId}`, {
      code: 'LOCK_INVALID_BACKUP_ID',
      exitCode: 1,
    });
  }
  return `_locks/${backupId}.lock.json`;
}

function isPreconditionFailed(err) {
  const status = err?.$metadata?.httpStatusCode ?? err?.statusCode;
  const name = err?.name || err?.Code || err?.code;
  return status === 412 || name === 'PreconditionFailed';
}

/**
 * Atomically acquires a remote destination lock using S3 conditional PutObject (IfNoneMatch: '*').
 */
export async function acquireRemoteLock({
  s3Client,
  bucket,
  backupId,
  ownerId = crypto.randomUUID(),
  now = () => new Date().toISOString(),
  lockMode = REMOTE_LOCK_MODES.CONDITIONAL_PUT_ONLY,
  provider = 'minio',
  endpoint,
}) {
  resolveRemoteLockPolicy({ lockMode, provider, endpoint });
  if (!s3Client || typeof s3Client.putObject !== 'function') {
    throw new RemoteLockError('Remote lock requires an S3 client with putObject', {
      code: 'LOCK_UNAVAILABLE',
      exitCode: 8,
    });
  }
  const lockKey = deriveLockKey(backupId);
  const metadata = {
    version: LOCK_FORMAT_VERSION,
    backupId,
    ownerId,
    acquiredAt: now(),
  };

  let response;
  try {
    response = await s3Client.putObject({
      Bucket: bucket,
      Key: lockKey,
      Body: JSON.stringify(metadata),
      ContentType: 'application/json',
      IfNoneMatch: '*',
    });
  } catch (err) {
    if (isPreconditionFailed(err)) {
      throw new RemoteLockError(
        `Remote destination lock already held for ${backupId} (${lockKey})`,
        {
          code: 'LOCK_CONFLICT',
          exitCode: 8,
          cause: err,
        }
      );
    }
    throw new RemoteLockError(
      `Failed to acquire remote lock for ${backupId}: ${err?.message || String(err)}`,
      {
        code: 'LOCK_ACQUIRE_FAILED',
        exitCode: 5,
        cause: err,
      }
    );
  }

  const etag = response?.ETag;
  if (!etag || typeof etag !== 'string') {
    throw new RemoteLockError(
      `Remote lock acquisition for ${backupId} did not return an ETag`,
      {
        code: 'LOCK_ACQUIRE_FAILED',
        exitCode: 5,
      }
    );
  }

  return {
    lockKey,
    ownerId,
    etag,
    metadata,
  };
}

/**
 * Releases a previously acquired remote lock using conditional DeleteObject (IfMatch: etag).
 */
export async function releaseRemoteLock({
  s3Client,
  bucket,
  lock,
  lockMode = REMOTE_LOCK_MODES.CONDITIONAL_PUT_ONLY,
  provider = 'minio',
  endpoint,
}) {
  const policy = resolveRemoteLockPolicy({ lockMode, provider, endpoint });
  if (!lock || !lock.lockKey || !lock.etag) {
    throw new RemoteLockError('Cannot release remote lock without lockKey and etag', {
      code: 'LOCK_RELEASE_INVALID',
      exitCode: 8,
    });
  }
  if (policy.lockMode === REMOTE_LOCK_MODES.CONDITIONAL_PUT_ONLY) {
    return { released: false, retained: true, lockKey: lock.lockKey };
  }
  if (!s3Client || typeof s3Client.deleteObject !== 'function') {
    throw new RemoteLockError('Remote lock release requires an S3 client with deleteObject', {
      code: 'LOCK_UNAVAILABLE',
      exitCode: 8,
    });
  }

  try {
    await s3Client.deleteObject({
      Bucket: bucket,
      Key: lock.lockKey,
      IfMatch: lock.etag,
    });
  } catch (err) {
    if (isPreconditionFailed(err)) {
      throw new RemoteLockError(
        `Remote lock release conflict for ${lock.lockKey}: ETag mismatch (owned by another process)`,
        {
          code: 'LOCK_RELEASE_CONFLICT',
          exitCode: 8,
          cause: err,
        }
      );
    }
    throw new RemoteLockError(
      `Failed to release remote lock ${lock.lockKey}: ${err?.message || String(err)}`,
      {
        code: 'LOCK_RELEASE_FAILED',
        exitCode: 8,
        cause: err,
      }
    );
  }
}
