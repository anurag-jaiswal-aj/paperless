import crypto from 'node:crypto';

const HKDF_INFO = Buffer.from('paperless:webhook-secret:aes-256-gcm:v1', 'utf8');
const ENVELOPE_VERSION = 'v1';

export class WebhookCryptoError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WebhookCryptoError';
  }
}

function getDerivedKey(rawKey = process.env.WEBHOOK_ENCRYPTION_KEY) {
  if (typeof rawKey !== 'string' || rawKey.trim().length < 32) {
    throw new WebhookCryptoError(
      'WEBHOOK_ENCRYPTION_KEY must be configured with at least 32 characters'
    );
  }
  const masterKey = Buffer.from(rawKey.trim(), 'utf8');
  return Buffer.from(crypto.hkdfSync('sha256', masterKey, Buffer.alloc(0), HKDF_INFO, 32));
}

export function generateWebhookSecret() {
  return `whsec_${crypto.randomBytes(32).toString('hex')}`;
}

export function encryptWebhookSecret(plaintext, rawKey) {
  if (typeof plaintext !== 'string' || !plaintext) {
    throw new WebhookCryptoError('Webhook secret must be a non-empty string');
  }
  const key = getDerivedKey(rawKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENVELOPE_VERSION}:${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptWebhookSecret(envelope, rawKey) {
  if (typeof envelope !== 'string') {
    throw new WebhookCryptoError('Encrypted webhook secret must be a string');
  }
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) {
    throw new WebhookCryptoError('Invalid encrypted webhook secret envelope');
  }
  const key = getDerivedKey(rawKey);
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new WebhookCryptoError('Malformed encrypted webhook secret parameters');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

export function signWebhookPayload(secret, bodyString) {
  const hmac = crypto
    .createHmac('sha256', secret)
    .update(Buffer.from(bodyString, 'utf8'))
    .digest('hex');
  return `sha256=${hmac}`;
}

export function verifyWebhookSignature(secret, bodyString, signatureHeader) {
  if (typeof signatureHeader !== 'string' || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expected = signWebhookPayload(secret, bodyString);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signatureHeader, 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
