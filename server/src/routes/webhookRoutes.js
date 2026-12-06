import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { withMutationScope } from '../middleware/quiescenceGate.js';
import { createRateLimiter, userOrIpKey } from '../middleware/rateLimitPolicy.js';
import {
  createWebhook,
  listWebhooks,
  getWebhook,
  updateWebhook,
  deleteWebhook,
  regenerateWebhookSecret,
  testWebhook,
  listWebhookDeliveries
} from '../controllers/webhookController.js';

const router = express.Router({ mergeParams: true });

const webhookReadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  testMax: 10000,
  envVar: 'WEBHOOK_READ_RATE_LIMIT',
  keyGenerator: userOrIpKey,
  message: { success: false, message: 'Too many webhook read requests' }
});

const webhookMutationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  testMax: 10000,
  envVar: 'WEBHOOK_MUTATION_RATE_LIMIT',
  keyGenerator: userOrIpKey,
  message: { success: false, message: 'Too many webhook mutation requests' }
});

const webhookTestLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  testMax: 10000,
  envVar: 'WEBHOOK_TEST_RATE_LIMIT',
  keyGenerator: userOrIpKey,
  message: { success: false, message: 'Too many webhook test requests' }
});

router.get('/', protect, validateObjectId('formId'), webhookReadLimiter, listWebhooks);
router.post(
  '/',
  protect,
  validateObjectId('formId'),
  webhookMutationLimiter,
  withMutationScope(createWebhook)
);
router.get(
  '/:webhookId',
  protect,
  validateObjectId('formId', 'webhookId'),
  webhookReadLimiter,
  getWebhook
);
router.put(
  '/:webhookId',
  protect,
  validateObjectId('formId', 'webhookId'),
  webhookMutationLimiter,
  withMutationScope(updateWebhook)
);
router.delete(
  '/:webhookId',
  protect,
  validateObjectId('formId', 'webhookId'),
  webhookMutationLimiter,
  withMutationScope(deleteWebhook)
);
router.post(
  '/:webhookId/regenerate-secret',
  protect,
  validateObjectId('formId', 'webhookId'),
  webhookTestLimiter,
  withMutationScope(regenerateWebhookSecret)
);
router.post(
  '/:webhookId/test',
  protect,
  validateObjectId('formId', 'webhookId'),
  webhookTestLimiter,
  withMutationScope(testWebhook)
);
router.get(
  '/:webhookId/deliveries',
  protect,
  validateObjectId('formId', 'webhookId'),
  webhookReadLimiter,
  listWebhookDeliveries
);

export default router;
