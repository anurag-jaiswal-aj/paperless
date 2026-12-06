import express from 'express';
import { createRateLimiter, ipKey, userOrIpKey } from '../middleware/rateLimitPolicy.js';
import {
  getForms,
  getForm,
  createForm,
  updateForm,
  deleteForm,
  addQuestion,
  updateQuestion,
  deleteQuestion,
  reorderQuestions,
  duplicateForm,
  updateFormSettings
} from '../controllers/formController.js';
import { withMutationScope } from '../middleware/quiescenceGate.js';
import { protect, optionalAuth } from '../middleware/authMiddleware.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import webhookRoutes from './webhookRoutes.js';

const router = express.Router();

export const getFormRateLimitKey = userOrIpKey;

export const formCreationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 50,
  envVar: 'FORM_CREATION_RATE_LIMIT',
  testMax: 10000,
  keyGenerator: getFormRateLimitKey,
  message: 'Too many forms created, please try again later.'
});

export const formDeletionLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30,
  envVar: 'FORM_DELETION_RATE_LIMIT',
  testMax: 10000,
  keyGenerator: getFormRateLimitKey,
  message: 'Too many form deletion requests, please try again later.'
});

export const formMutationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300,
  envVar: 'FORM_MUTATION_RATE_LIMIT',
  testMax: 10000,
  keyGenerator: getFormRateLimitKey,
  message: 'Too many form update operations, please try again later.'
});

export const publicFormFetchLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 120,
  envVar: 'PUBLIC_FORM_FETCH_RATE_LIMIT',
  testMax: 10000,
  keyGenerator: ipKey,
  message: 'Too many form view requests, please try again later.'
});

export const userFormReadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 120,
  envVar: 'USER_FORM_READ_RATE_LIMIT',
  testMax: 10000,
  keyGenerator: getFormRateLimitKey,
  message: 'Too many form listing requests, please try again later.'
});

// Form routes
router.get('/', protect, userFormReadLimiter, getForms);
router.post('/', protect, formCreationLimiter, withMutationScope(createForm));
router.post(
  '/:id/duplicate',
  protect,
  validateObjectId('id'),
  formCreationLimiter,
  withMutationScope(duplicateForm)
);
router.get('/:id', validateObjectId('id'), publicFormFetchLimiter, optionalAuth, getForm);
router.put(
  '/:id',
  protect,
  validateObjectId('id'),
  formMutationLimiter,
  withMutationScope(updateForm)
);
router.put(
  '/:id/settings',
  protect,
  validateObjectId('id'),
  formMutationLimiter,
  withMutationScope(updateFormSettings)
);
router.delete(
  '/:id',
  protect,
  validateObjectId('id'),
  formDeletionLimiter,
  withMutationScope(deleteForm)
);

// Question routes
router.post(
  '/:id/questions',
  protect,
  validateObjectId('id'),
  formMutationLimiter,
  withMutationScope(addQuestion)
);
router.put(
  '/:formId/questions/reorder',
  protect,
  validateObjectId('formId'),
  formMutationLimiter,
  withMutationScope(reorderQuestions)
);
router.put(
  '/:formId/questions/:questionId',
  protect,
  validateObjectId('formId', 'questionId'),
  formMutationLimiter,
  withMutationScope(updateQuestion)
);
router.delete(
  '/:formId/questions/:questionId',
  protect,
  validateObjectId('formId', 'questionId'),
  formMutationLimiter,
  withMutationScope(deleteQuestion)
);

router.use('/:formId/webhooks', webhookRoutes);

export default router;
