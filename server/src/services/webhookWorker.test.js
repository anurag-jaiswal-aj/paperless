import { EventEmitter } from 'node:events';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { dispatchWebhookRequest } from './webhookDispatcher.js';
import { processPendingWebhookDeliveries, WebhookDispatcherScheduler } from './webhookWorker.js';
import AppWorker from '../models/appWorker.js';
import Webhook from '../models/webhook.js';
import WebhookDelivery, { DELIVERY_STATUS } from '../models/webhookDelivery.js';
import { encryptWebhookSecret } from '../utils/webhookCrypto.js';

vi.mock('../models/appWorker.js');
vi.mock('../models/webhook.js');
vi.mock('../models/webhookDelivery.js');
vi.mock('./workerCoordinationService.js', () => ({
  registerWorkerTask: vi.fn(async (_role, fn) => fn()),
  isQuiescenceActive: vi.fn().mockResolvedValue(false),
  shouldPauseWorker: vi.fn().mockResolvedValue(false)
}));

describe('Webhook Dispatcher & Worker Lifecycle (M61.2.1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.WEBHOOK_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef';
  });

  it('pins validated IP via custom lookup, preserves SNI/Host, and rejects 3xx redirects', async () => {
    let capturedOpts = null;
    const mockRequestFn = (opts, cb) => {
      capturedOpts = opts;
      const req = new EventEmitter();
      req.write = vi.fn();
      req.setTimeout = vi.fn();
      req.destroy = vi.fn((err) => req.emit('error', err));
      req.end = () => {
        const res = new EventEmitter();
        res.statusCode = 302;
        res.headers = { location: 'http://127.0.0.1/admin' };
        cb(res);
        res.emit('end');
      };
      return req;
    };

    const outcome = await dispatchWebhookRequest({
      url: 'https://hooks.example.com/events',
      secret: 'whsec_testsecret',
      eventId: 'evt_1',
      eventType: 'response.submitted',
      payloadString: '{"ok":true}',
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
      requestFn: mockRequestFn
    });

    expect(capturedOpts.servername).toBe('hooks.example.com');
    expect(capturedOpts.rejectUnauthorized).toBe(true);
    expect(capturedOpts.headers.Host).toBe('hooks.example.com');

    let pinnedIp = null;
    capturedOpts.lookup('hooks.example.com', {}, (_err, addr, fam) => {
      pinnedIp = { addr, fam };
    });
    expect(pinnedIp).toEqual({ addr: '93.184.216.34', fam: 4 });
    expect(outcome.ok).toBe(false);
    expect(outcome.statusCode).toBe(302);
  });

  it('destroys request on timeout and oversized response body', async () => {
    const timeoutRequestFn = () => {
      const req = new EventEmitter();
      req.write = vi.fn();
      req.destroy = vi.fn((err) => req.emit('error', err));
      req.setTimeout = (_ms, onTimeout) => {
        setTimeout(onTimeout, 5);
      };
      req.end = vi.fn();
      return req;
    };

    const timeoutOutcome = await dispatchWebhookRequest({
      url: 'https://hooks.example.com/events',
      secret: 'whsec_testsecret',
      eventId: 'evt_2',
      eventType: 'response.submitted',
      payloadString: '{"ok":true}',
      timeoutMs: 5,
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
      requestFn: timeoutRequestFn
    });
    expect(timeoutOutcome.ok).toBe(false);
    expect(timeoutOutcome.error?.message).toContain('timed out');

    const oversizedRequestFn = (_opts, cb) => {
      const req = new EventEmitter();
      req.write = vi.fn();
      req.setTimeout = vi.fn();
      req.destroy = vi.fn((err) => req.emit('error', err));
      req.end = () => {
        const res = new EventEmitter();
        res.statusCode = 200;
        res.headers = {};
        cb(res);
        res.emit('data', Buffer.alloc(128));
      };
      return req;
    };

    const oversizedOutcome = await dispatchWebhookRequest({
      url: 'https://hooks.example.com/events',
      secret: 'whsec_testsecret',
      eventId: 'evt_3',
      eventType: 'response.submitted',
      payloadString: '{"ok":true}',
      maxResponseBytes: 64,
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
      requestFn: oversizedRequestFn
    });
    expect(oversizedOutcome.ok).toBe(false);
    expect(oversizedOutcome.error?.message).toContain('maximum allowed size');
  });

  it('supports idle, active-drain, stalled-timeout, repeated stop, and restart', async () => {
    AppWorker.acquireRole.mockResolvedValue({ epoch: 1 });
    AppWorker.markDraining.mockResolvedValue({ epoch: 1 });
    AppWorker.releaseRole.mockResolvedValue({ epoch: 2 });

    const scheduler = new WebhookDispatcherScheduler();
    await scheduler.start({ pollIntervalMs: 60000, heartbeatIntervalMs: 60000 });
    expect(scheduler.state).toBe('ACTIVE');

    // Idle stop + repeated stop
    await scheduler.stop({ timeoutMs: 50 });
    expect(scheduler.state).toBe('STOPPED');
    expect(AppWorker.markDraining).toHaveBeenCalledTimes(1);
    expect(AppWorker.releaseRole).toHaveBeenCalledTimes(1);

    await scheduler.stop({ timeoutMs: 50 });
    expect(AppWorker.releaseRole).toHaveBeenCalledTimes(1);

    // Restart + stalled batch timeout
    await scheduler.start({ pollIntervalMs: 60000, heartbeatIntervalMs: 60000 });
    expect(scheduler.state).toBe('ACTIVE');
    scheduler.activeBatchPromise = new Promise(() => {});
    await scheduler.stop({ timeoutMs: 20 });
    expect(scheduler.state).toBe('STOPPED');
    expect(AppWorker.releaseRole).toHaveBeenCalledTimes(2);
  });

  it('processes deliveries, cancels disabled webhooks, and transitions retry/failed states', async () => {
    const encrypted = encryptWebhookSecret('whsec_worker_test');
    const job1 = {
      _id: 'del_1',
      webhookId: 'wh_1',
      eventId: 'evt_1',
      eventType: 'response.submitted',
      payload: '{"ok":true}',
      attemptCount: 1,
      maxAttempts: 5
    };
    const job2 = {
      _id: 'del_2',
      webhookId: 'wh_2',
      eventId: 'evt_2',
      eventType: 'response.submitted',
      payload: '{"ok":true}',
      attemptCount: 1,
      maxAttempts: 5
    };

    WebhookDelivery.findOneAndUpdate
      .mockResolvedValueOnce(job1)
      .mockResolvedValueOnce(job2)
      .mockResolvedValueOnce(null);

    Webhook.findById
      .mockReturnValueOnce({ select: vi.fn().mockResolvedValue({ _id: 'wh_1', enabled: false }) })
      .mockReturnValueOnce({
        select: vi.fn().mockResolvedValue({
          _id: 'wh_2',
          enabled: true,
          url: 'https://hooks.example.com/events',
          secretEncrypted: encrypted
        })
      });

    WebhookDelivery.updateOne.mockResolvedValue({ modifiedCount: 1 });

    const processed = await processPendingWebhookDeliveries({
      dispatchFn: async () => ({ ok: false, statusCode: 503, retryAfter: null, error: null })
    });

    expect(processed).toBe(2);
    expect(WebhookDelivery.updateOne).toHaveBeenNthCalledWith(
      1,
      { _id: 'del_1' },
      expect.objectContaining({
        $set: expect.objectContaining({ status: DELIVERY_STATUS.CANCELLED })
      })
    );
    expect(WebhookDelivery.updateOne).toHaveBeenNthCalledWith(
      2,
      { _id: 'del_2' },
      expect.objectContaining({
        $set: expect.objectContaining({ status: DELIVERY_STATUS.RETRYING, lastHttpStatus: 503 })
      })
    );
  });
});
