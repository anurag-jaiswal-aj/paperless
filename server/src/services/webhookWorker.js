import crypto from 'node:crypto';
import os from 'node:os';
import AppWorker, {
  APP_WORKER_ROLE,
  DEFAULT_WORKER_HEARTBEAT_INTERVAL_MS,
  DEFAULT_WORKER_LEASE_TTL_MS
} from '../models/appWorker.js';
import Webhook from '../models/webhook.js';
import WebhookDelivery, { DELIVERY_STATUS } from '../models/webhookDelivery.js';
import { decryptWebhookSecret } from '../utils/webhookCrypto.js';
import {
  dispatchWebhookRequest,
  classifyDeliveryFailure,
  computeNextRetryDelayMs
} from './webhookDispatcher.js';
import {
  registerWorkerTask,
  isQuiescenceActive,
  shouldPauseWorker
} from './workerCoordinationService.js';

const DEFAULT_LEASE_MS = 30000;
const DEFAULT_POLL_INTERVAL_MS = 5000;

export async function processPendingWebhookDeliveries({
  workerId = `webhook-worker-${process.pid}`,
  batchSize = 10,
  leaseMs = DEFAULT_LEASE_MS,
  shouldPause = async () => false,
  dispatchFn = dispatchWebhookRequest
} = {}) {
  let processed = 0;
  for (let i = 0; i < batchSize; i += 1) {
    if (await shouldPause()) break;

    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + leaseMs);
    const job = await WebhookDelivery.findOneAndUpdate(
      {
        $or: [
          {
            status: { $in: [DELIVERY_STATUS.PENDING, DELIVERY_STATUS.RETRYING] },
            nextAttemptAt: { $lte: now }
          },
          {
            status: DELIVERY_STATUS.PROCESSING,
            leaseExpiresAt: { $lt: now }
          }
        ]
      },
      {
        $set: {
          status: DELIVERY_STATUS.PROCESSING,
          leaseOwner: workerId,
          leaseExpiresAt,
          lastAttemptAt: now
        },
        $inc: { attemptCount: 1 }
      },
      { sort: { nextAttemptAt: 1 }, new: true }
    );

    if (!job) break;
    processed += 1;

    const webhook = await Webhook.findById(job.webhookId).select('+secretEncrypted');
    if (!webhook || !webhook.enabled) {
      await WebhookDelivery.updateOne(
        { _id: job._id },
        {
          $set: {
            status: DELIVERY_STATUS.CANCELLED,
            failureReason: !webhook ? 'Webhook deleted' : 'Webhook disabled',
            leaseOwner: null,
            leaseExpiresAt: null
          }
        }
      );
      continue;
    }

    let secret;
    try {
      secret = decryptWebhookSecret(webhook.secretEncrypted);
    } catch (err) {
      await WebhookDelivery.updateOne(
        { _id: job._id },
        {
          $set: {
            status: DELIVERY_STATUS.FAILED,
            failureReason: err.message?.slice(0, 500) || 'Secret decryption failed',
            leaseOwner: null,
            leaseExpiresAt: null
          }
        }
      );
      continue;
    }

    let outcome;
    try {
      outcome = await dispatchFn({
        url: webhook.url,
        secret,
        eventId: job.eventId,
        eventType: job.eventType,
        payloadString: job.payload
      });
    } catch (err) {
      outcome = { ok: false, statusCode: null, retryAfter: null, error: err };
    }

    if (outcome.ok) {
      await WebhookDelivery.updateOne(
        { _id: job._id },
        {
          $set: {
            status: DELIVERY_STATUS.DELIVERED,
            lastHttpStatus: outcome.statusCode,
            failureReason: '',
            leaseOwner: null,
            leaseExpiresAt: null
          }
        }
      );
    } else {
      const { retryable, reason } = classifyDeliveryFailure(outcome);
      const exhausted = job.attemptCount >= job.maxAttempts;
      if (retryable && !exhausted) {
        const delayMs = computeNextRetryDelayMs(job.attemptCount, outcome.retryAfter);
        await WebhookDelivery.updateOne(
          { _id: job._id },
          {
            $set: {
              status: DELIVERY_STATUS.RETRYING,
              lastHttpStatus: outcome.statusCode,
              failureReason: reason.slice(0, 500),
              nextAttemptAt: new Date(Date.now() + delayMs),
              leaseOwner: null,
              leaseExpiresAt: null
            }
          }
        );
      } else {
        await WebhookDelivery.updateOne(
          { _id: job._id },
          {
            $set: {
              status: DELIVERY_STATUS.FAILED,
              lastHttpStatus: outcome.statusCode,
              failureReason: reason.slice(0, 500),
              leaseOwner: null,
              leaseExpiresAt: null
            }
          }
        );
      }
    }
  }
  return processed;
}

export class WebhookDispatcherScheduler {
  constructor() {
    this.role = APP_WORKER_ROLE.WEBHOOK_DISPATCH;
    this.workerId = `${os.hostname()}:${process.pid}`;
    this.incarnationId = crypto.randomUUID();
    this.state = 'STOPPED';
    this.currentEpoch = 0;
    this.localMonotonicDeadlineMs = 0;
    this.pollTimer = null;
    this.heartbeatTimer = null;
    this.activeBatchPromise = null;
  }

  isLeaseValid() {
    return this.state === 'ACTIVE' && performance.now() < this.localMonotonicDeadlineMs;
  }

  async start({
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    leaseTtlMs = DEFAULT_WORKER_LEASE_TTL_MS,
    heartbeatIntervalMs = DEFAULT_WORKER_HEARTBEAT_INTERVAL_MS
  } = {}) {
    if (this.state !== 'STOPPED') return;
    this.state = 'ACQUIRING';
    let doc = await AppWorker.acquireRole(this.role, {
      workerId: this.workerId,
      incarnationId: this.incarnationId,
      leaseTtlMs
    });
    if (!doc) {
      doc = await AppWorker.takeOverRole(this.role, {
        workerId: this.workerId,
        incarnationId: this.incarnationId,
        leaseTtlMs
      });
    }
    if (!doc) {
      this.state = 'STOPPED';
      return;
    }
    this.currentEpoch = doc.epoch;
    this.localMonotonicDeadlineMs = performance.now() + leaseTtlMs;
    this.state = 'ACTIVE';

    this.heartbeatTimer = setInterval(async () => {
      if (this.state !== 'ACTIVE') return;
      const renewed = await AppWorker.heartbeat(this.role, {
        workerId: this.workerId,
        incarnationId: this.incarnationId,
        expectedEpoch: this.currentEpoch,
        leaseTtlMs
      });
      if (!renewed) {
        this.fenceWorker();
        return;
      }
      this.localMonotonicDeadlineMs = performance.now() + leaseTtlMs;
    }, heartbeatIntervalMs);

    this.pollTimer = setInterval(() => {
      this.runBatch().catch(() => {});
    }, pollIntervalMs);
  }

  fenceWorker() {
    this.state = 'FENCED';
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.pollTimer = null;
    this.heartbeatTimer = null;
  }

  async runBatch() {
    if (!this.isLeaseValid() || this.activeBatchPromise) return 0;
    if (await isQuiescenceActive()) return 0;

    this.activeBatchPromise = registerWorkerTask(
      this.role,
      () =>
        processPendingWebhookDeliveries({
          workerId: this.workerId,
          shouldPause: async () => !this.isLeaseValid() || (await shouldPauseWorker())
        }),
      { rejectOnQuiescence: false }
    ).finally(() => {
      this.activeBatchPromise = null;
    });

    return this.activeBatchPromise;
  }

  async stop({ timeoutMs = 5000 } = {}) {
    if (this.state === 'STOPPED') return;
    this.state = 'DRAINING';
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.pollTimer = null;
    this.heartbeatTimer = null;

    await AppWorker.markDraining(this.role, {
      workerId: this.workerId,
      incarnationId: this.incarnationId,
      expectedEpoch: this.currentEpoch
    }).catch(() => {});

    if (this.activeBatchPromise) {
      await Promise.race([
        this.activeBatchPromise,
        new Promise((resolve) => setTimeout(resolve, timeoutMs))
      ]);
    }

    await AppWorker.releaseRole(this.role, {
      workerId: this.workerId,
      incarnationId: this.incarnationId,
      expectedEpoch: this.currentEpoch
    }).catch(() => {});

    this.state = 'STOPPED';
  }
}

let singletonScheduler = null;
export function getWebhookDispatcherScheduler() {
  if (!singletonScheduler) {
    singletonScheduler = new WebhookDispatcherScheduler();
  }
  return singletonScheduler;
}
