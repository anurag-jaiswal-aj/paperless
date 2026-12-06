import { describe, it, expect } from 'vitest';
import {
  validateWebhookUrl,
  isPublicIp,
  resolveAndValidateHost,
  SsrfValidationError
} from './ssrfGuard.js';
import {
  generateWebhookSecret,
  encryptWebhookSecret,
  decryptWebhookSecret,
  signWebhookPayload,
  verifyWebhookSignature,
  WebhookCryptoError
} from './webhookCrypto.js';
import {
  classifyDeliveryFailure,
  parseRetryAfterMs,
  computeNextRetryDelayMs
} from '../services/webhookDispatcher.js';

describe('Webhook SSRF Guard & Crypto', () => {
  it('blocks prohibited URLs, schemes, credentials, and local/private hosts', () => {
    const badUrls = [
      'http://example.com/hook',
      'javascript:alert(1)',
      'https://user:pass@example.com/hook',
      'https://example.com:8443/hook',
      'https://localhost/hook',
      'https://service.local/hook',
      'https://127.0.0.1/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.5/hook',
      'https://192.168.1.10/hook',
      'https://[::1]/hook',
      'not-a-url'
    ];
    for (const url of badUrls) {
      expect(() => validateWebhookUrl(url)).toThrow(SsrfValidationError);
    }
    expect(validateWebhookUrl('https://hooks.example.com/paperless')).toBe(
      'https://hooks.example.com/paperless'
    );
  });

  it('blocks private IPv4, IPv6, and IPv4-mapped IPv6 addresses', () => {
    expect(isPublicIp('127.0.0.1')).toBe(false);
    expect(isPublicIp('10.1.2.3')).toBe(false);
    expect(isPublicIp('172.16.0.1')).toBe(false);
    expect(isPublicIp('192.168.0.1')).toBe(false);
    expect(isPublicIp('169.254.169.254')).toBe(false);
    expect(isPublicIp('::1')).toBe(false);
    expect(isPublicIp('fc00::1')).toBe(false);
    expect(isPublicIp('fe80::1')).toBe(false);
    expect(isPublicIp('ff02::1')).toBe(false);
    expect(isPublicIp('::ffff:127.0.0.1')).toBe(false);
    expect(isPublicIp('::ffff:7f00:1')).toBe(false);
    expect(isPublicIp('93.184.216.34')).toBe(true);
  });

  it('blocks mixed public + private DNS responses (rebinding defense)', async () => {
    const mixedLookup = async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '127.0.0.1', family: 4 }
    ];
    await expect(resolveAndValidateHost('rebind.example.com', mixedLookup)).rejects.toThrow(
      SsrfValidationError
    );

    const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
    await expect(resolveAndValidateHost('ok.example.com', publicLookup)).resolves.toEqual({
      address: '93.184.216.34',
      family: 4
    });
  });

  it('encrypts/decrypts webhook secrets with AES-256-GCM and fails closed on missing key', () => {
    const masterKey = '0123456789abcdef0123456789abcdef';
    const secret = generateWebhookSecret();
    expect(secret.startsWith('whsec_')).toBe(true);

    const encrypted = encryptWebhookSecret(secret, masterKey);
    expect(decryptWebhookSecret(encrypted, masterKey)).toBe(secret);

    expect(() => encryptWebhookSecret(secret, 'short')).toThrow(WebhookCryptoError);
    expect(() => encryptWebhookSecret(secret, '')).toThrow(WebhookCryptoError);
    expect(() => encryptWebhookSecret(secret, undefined)).toThrow(WebhookCryptoError);

    const wrongKey = 'fedcba9876543210fedcba9876543210';
    expect(() => decryptWebhookSecret(encrypted, wrongKey)).toThrow();
    expect(() => decryptWebhookSecret('v2:abc:def:ghi', masterKey)).toThrow(WebhookCryptoError);
    expect(() => decryptWebhookSecret('malformed', masterKey)).toThrow(WebhookCryptoError);

    const tampered = `${encrypted.slice(0, -4)}AAAA`;
    expect(() => decryptWebhookSecret(tampered, masterKey)).toThrow();
  });

  it('signs and verifies exact payload bytes with timing-safe comparison', () => {
    const secret = generateWebhookSecret();
    const body = JSON.stringify({ eventId: 'evt_1', eventType: 'response.submitted' });
    const sig = signWebhookPayload(secret, body);

    expect(verifyWebhookSignature(secret, body, sig)).toBe(true);
    expect(verifyWebhookSignature(secret, `${body} `, sig)).toBe(false);
    expect(verifyWebhookSignature(secret, body, 'sha256=deadbeef')).toBe(false);
  });

  it('classifies permanent vs retryable failures and bounds Retry-After', () => {
    expect(classifyDeliveryFailure({ error: new SsrfValidationError('blocked') }).retryable).toBe(
      false
    );
    expect(classifyDeliveryFailure({ statusCode: 400 }).retryable).toBe(false);
    expect(classifyDeliveryFailure({ statusCode: 404 }).retryable).toBe(false);
    expect(classifyDeliveryFailure({ statusCode: 408 }).retryable).toBe(true);
    expect(classifyDeliveryFailure({ statusCode: 429 }).retryable).toBe(true);
    expect(classifyDeliveryFailure({ statusCode: 503 }).retryable).toBe(true);
    expect(classifyDeliveryFailure({ statusCode: 302 }).retryable).toBe(true);

    expect(parseRetryAfterMs('10')).toBe(10000);
    expect(parseRetryAfterMs('999999', 60000)).toBe(60000);
    expect(computeNextRetryDelayMs(1, '5')).toBe(5000);
  });
});
