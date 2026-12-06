import crypto from 'node:crypto';
import Form from '../models/form.js';
import Webhook, { WEBHOOK_EVENTS } from '../models/webhook.js';
import WebhookDelivery from '../models/webhookDelivery.js';
import { validateWebhookUrl, SsrfValidationError } from '../utils/ssrfGuard.js';
import { generateWebhookSecret, encryptWebhookSecret } from '../utils/webhookCrypto.js';
import { dispatchWebhookRequest } from '../services/webhookDispatcher.js';
import { WORKSPACE_ACTIONS, resolveWorkspaceForForm } from '../services/workspaceAuthService.js';

function sanitizeWebhookResponse(doc) {
  return {
    id: doc._id,
    formId: doc.formId,
    url: doc.url,
    enabled: doc.enabled,
    events: doc.events,
    secretPrefix: doc.secretPrefix,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt
  };
}

async function verifyFormOwnership(formId, userId) {
  const form = await Form.findById(formId);
  if (!form) return { statusCode: 404, message: 'Form not found' };
  const authz = await resolveWorkspaceForForm(form, userId, WORKSPACE_ACTIONS.MANAGE_WEBHOOKS);
  if (!authz.authorized) {
    return {
      statusCode: authz.statusCode || 403,
      message: authz.message || 'Not authorized to manage webhooks for this form'
    };
  }
  return { statusCode: 200, form, workspaceId: authz.workspaceId };
}

function validateEvents(events) {
  if (events === undefined) return ['response.submitted'];
  if (!Array.isArray(events) || events.length === 0) {
    return null;
  }
  const unique = [...new Set(events)];
  if (unique.some((e) => !WEBHOOK_EVENTS.includes(e))) {
    return null;
  }
  return unique;
}

export const createWebhook = async (req, res, next) => {
  try {
    const auth = await verifyFormOwnership(req.params.formId, req.user.id);
    if (auth.statusCode !== 200) {
      return res.status(auth.statusCode).json({ success: false, message: auth.message });
    }

    let normalizedUrl;
    try {
      normalizedUrl = validateWebhookUrl(req.body?.url);
    } catch (err) {
      if (err instanceof SsrfValidationError) {
        return res.status(400).json({ success: false, message: err.message });
      }
      throw err;
    }

    const events = validateEvents(req.body?.events);
    if (!events) {
      return res.status(400).json({ success: false, message: 'Invalid webhook events' });
    }

    const enabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : true;
    const plainSecret = generateWebhookSecret();
    const secretEncrypted = encryptWebhookSecret(plainSecret);

    const webhook = await Webhook.create({
      formId: req.params.formId,
      ownerId: req.user.id,
      workspaceId: auth.workspaceId || auth.form?.workspaceId || null,
      url: normalizedUrl,
      enabled,
      events,
      secretEncrypted,
      secretPrefix: plainSecret.slice(0, 12)
    });

    return res.status(201).json({
      success: true,
      data: {
        ...sanitizeWebhookResponse(webhook),
        secret: plainSecret
      }
    });
  } catch (error) {
    next(error);
  }
};

export const listWebhooks = async (req, res, next) => {
  try {
    const auth = await verifyFormOwnership(req.params.formId, req.user.id);
    if (auth.statusCode !== 200) {
      return res.status(auth.statusCode).json({ success: false, message: auth.message });
    }
    const webhooks = await Webhook.find({ formId: req.params.formId, ownerId: req.user.id }).sort({
      createdAt: -1
    });
    return res.status(200).json({
      success: true,
      data: webhooks.map(sanitizeWebhookResponse)
    });
  } catch (error) {
    next(error);
  }
};

export const getWebhook = async (req, res, next) => {
  try {
    const auth = await verifyFormOwnership(req.params.formId, req.user.id);
    if (auth.statusCode !== 200) {
      return res.status(auth.statusCode).json({ success: false, message: auth.message });
    }
    const webhook = await Webhook.findOne({
      _id: req.params.webhookId,
      formId: req.params.formId,
      ownerId: req.user.id
    });
    if (!webhook) {
      return res.status(404).json({ success: false, message: 'Webhook not found' });
    }
    return res.status(200).json({ success: true, data: sanitizeWebhookResponse(webhook) });
  } catch (error) {
    next(error);
  }
};

export const updateWebhook = async (req, res, next) => {
  try {
    const auth = await verifyFormOwnership(req.params.formId, req.user.id);
    if (auth.statusCode !== 200) {
      return res.status(auth.statusCode).json({ success: false, message: auth.message });
    }
    const webhook = await Webhook.findOne({
      _id: req.params.webhookId,
      formId: req.params.formId,
      ownerId: req.user.id
    });
    if (!webhook) {
      return res.status(404).json({ success: false, message: 'Webhook not found' });
    }

    if (req.body?.url !== undefined) {
      try {
        webhook.url = validateWebhookUrl(req.body.url);
      } catch (err) {
        if (err instanceof SsrfValidationError) {
          return res.status(400).json({ success: false, message: err.message });
        }
        throw err;
      }
    }
    if (req.body?.events !== undefined) {
      const events = validateEvents(req.body.events);
      if (!events) {
        return res.status(400).json({ success: false, message: 'Invalid webhook events' });
      }
      webhook.events = events;
    }
    if (req.body?.enabled !== undefined) {
      webhook.enabled = Boolean(req.body.enabled);
    }

    await webhook.save();
    return res.status(200).json({ success: true, data: sanitizeWebhookResponse(webhook) });
  } catch (error) {
    next(error);
  }
};

export const deleteWebhook = async (req, res, next) => {
  try {
    const auth = await verifyFormOwnership(req.params.formId, req.user.id);
    if (auth.statusCode !== 200) {
      return res.status(auth.statusCode).json({ success: false, message: auth.message });
    }
    const deleted = await Webhook.findOneAndDelete({
      _id: req.params.webhookId,
      formId: req.params.formId,
      ownerId: req.user.id
    });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Webhook not found' });
    }
    return res.status(200).json({ success: true, message: 'Webhook deleted' });
  } catch (error) {
    next(error);
  }
};

export const regenerateWebhookSecret = async (req, res, next) => {
  try {
    const auth = await verifyFormOwnership(req.params.formId, req.user.id);
    if (auth.statusCode !== 200) {
      return res.status(auth.statusCode).json({ success: false, message: auth.message });
    }
    const webhook = await Webhook.findOne({
      _id: req.params.webhookId,
      formId: req.params.formId,
      ownerId: req.user.id
    });
    if (!webhook) {
      return res.status(404).json({ success: false, message: 'Webhook not found' });
    }

    const plainSecret = generateWebhookSecret();
    webhook.secretEncrypted = encryptWebhookSecret(plainSecret);
    webhook.secretPrefix = plainSecret.slice(0, 12);
    await webhook.save();

    return res.status(200).json({
      success: true,
      data: {
        ...sanitizeWebhookResponse(webhook),
        secret: plainSecret
      }
    });
  } catch (error) {
    next(error);
  }
};

export const testWebhook = async (req, res, next) => {
  try {
    const auth = await verifyFormOwnership(req.params.formId, req.user.id);
    if (auth.statusCode !== 200) {
      return res.status(auth.statusCode).json({ success: false, message: auth.message });
    }
    const webhook = await Webhook.findOne({
      _id: req.params.webhookId,
      formId: req.params.formId,
      ownerId: req.user.id
    }).select('+secretEncrypted');
    if (!webhook) {
      return res.status(404).json({ success: false, message: 'Webhook not found' });
    }

    const { decryptWebhookSecret } = await import('../utils/webhookCrypto.js');
    const secret = decryptWebhookSecret(webhook.secretEncrypted);
    const eventId = `evt_test_${crypto.randomUUID()}`;
    const payloadString = JSON.stringify({
      eventId,
      eventType: 'response.submitted',
      schemaVersion: '1.0',
      createdAt: new Date().toISOString(),
      formId: req.params.formId,
      responseId: null,
      test: true
    });

    const outcome = await dispatchWebhookRequest({
      url: webhook.url,
      secret,
      eventId,
      eventType: 'response.submitted',
      payloadString
    });

    return res.status(200).json({
      success: true,
      data: {
        delivered: outcome.ok,
        statusCode: outcome.statusCode,
        error: outcome.error ? outcome.error.message : null
      }
    });
  } catch (error) {
    next(error);
  }
};

export const listWebhookDeliveries = async (req, res, next) => {
  try {
    const auth = await verifyFormOwnership(req.params.formId, req.user.id);
    if (auth.statusCode !== 200) {
      return res.status(auth.statusCode).json({ success: false, message: auth.message });
    }
    const webhook = await Webhook.findOne({
      _id: req.params.webhookId,
      formId: req.params.formId,
      ownerId: req.user.id
    });
    if (!webhook) {
      return res.status(404).json({ success: false, message: 'Webhook not found' });
    }

    const deliveries = await WebhookDelivery.find({ webhookId: webhook._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .select('-payload -leaseOwner -leaseExpiresAt');

    return res.status(200).json({ success: true, data: deliveries });
  } catch (error) {
    next(error);
  }
};
