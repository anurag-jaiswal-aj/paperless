import https from 'node:https';
import {
  validateWebhookUrl,
  resolveAndValidateHost,
  SsrfValidationError
} from '../utils/ssrfGuard.js';
import { signWebhookPayload } from '../utils/webhookCrypto.js';

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_MAX_RESPONSE_BYTES = 65536;
const MAX_RETRY_DELAY_MS = 3600000;
const BASE_RETRY_DELAY_MS = 5000;

export function parseRetryAfterMs(headerValue, maxDelayMs = MAX_RETRY_DELAY_MS) {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.round(seconds * 1000), maxDelayMs);
  }
  const dateMs = Date.parse(headerValue);
  if (!Number.isNaN(dateMs)) {
    const diff = dateMs - Date.now();
    return diff > 0 ? Math.min(diff, maxDelayMs) : 0;
  }
  return null;
}

export function computeNextRetryDelayMs(attemptCount, retryAfterHeader = null) {
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
  if (retryAfterMs !== null) {
    return retryAfterMs;
  }
  const exp = Math.min(
    BASE_RETRY_DELAY_MS * 2 ** Math.max(0, attemptCount - 1),
    MAX_RETRY_DELAY_MS
  );
  const jitter = Math.floor(Math.random() * Math.min(1000, Math.floor(exp * 0.2)));
  return Math.min(exp + jitter, MAX_RETRY_DELAY_MS);
}

export function classifyDeliveryFailure({ statusCode = null, error = null }) {
  if (error instanceof SsrfValidationError || error?.name === 'SsrfValidationError') {
    return { retryable: false, reason: error.message || 'SSRF validation failed' };
  }
  if (statusCode !== null) {
    if (statusCode >= 200 && statusCode < 300) {
      return { retryable: false, reason: '' };
    }
    if (statusCode >= 300 && statusCode < 400) {
      return { retryable: true, reason: `Redirect response (${statusCode}) not followed` };
    }
    if (statusCode === 408 || statusCode === 429 || statusCode >= 500) {
      return { retryable: true, reason: `HTTP ${statusCode}` };
    }
    return { retryable: false, reason: `Permanent HTTP ${statusCode}` };
  }
  return { retryable: true, reason: error?.message || 'Network or timeout error' };
}

export async function dispatchWebhookRequest({
  url,
  secret,
  eventId,
  eventType,
  payloadString,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES,
  lookupFn,
  requestFn = https.request
}) {
  const normalizedUrl = validateWebhookUrl(url);
  const parsed = new URL(normalizedUrl);
  const { address, family } = await resolveAndValidateHost(parsed.hostname, lookupFn);

  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = signWebhookPayload(secret, payloadString);
  const bodyBuffer = Buffer.from(payloadString, 'utf8');

  return new Promise((resolve) => {
    let settled = false;
    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };

    const req = requestFn(
      {
        protocol: 'https:',
        hostname: parsed.hostname,
        port: 443,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        servername: parsed.hostname,
        rejectUnauthorized: true,
        lookup: (_hostname, _opts, cb) => cb(null, address, family),
        headers: {
          Host: parsed.host,
          'Content-Type': 'application/json',
          'Content-Length': String(bodyBuffer.length),
          'User-Agent': 'Paperless-Webhooks/1.0',
          'X-Paperless-Event-Id': eventId,
          'X-Paperless-Event-Type': eventType,
          'X-Paperless-Timestamp': timestamp,
          'X-Paperless-Signature-256': signature
        }
      },
      (res) => {
        let receivedBytes = 0;
        res.on('data', (chunk) => {
          receivedBytes += chunk.length;
          if (receivedBytes > maxResponseBytes) {
            req.destroy(new Error('Webhook response exceeded maximum allowed size'));
          }
        });
        res.on('end', () => {
          const statusCode = res.statusCode || 0;
          const retryAfter = res.headers?.['retry-after'] || null;
          finish({
            ok: statusCode >= 200 && statusCode < 300,
            statusCode,
            retryAfter,
            error: null
          });
        });
        res.on('error', (err) => {
          finish({ ok: false, statusCode: res.statusCode || null, retryAfter: null, error: err });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Webhook request timed out'));
    });

    req.on('error', (err) => {
      finish({ ok: false, statusCode: null, retryAfter: null, error: err });
    });

    req.write(bodyBuffer);
    req.end();
  });
}
