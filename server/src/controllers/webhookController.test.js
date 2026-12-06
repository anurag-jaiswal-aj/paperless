import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import {
  createWebhook,
  listWebhooks,
  deleteWebhook,
  regenerateWebhookSecret
} from './webhookController.js';
import Form from '../models/form.js';
import Webhook from '../models/webhook.js';

vi.mock('../models/form.js');
vi.mock('../models/webhook.js', () => ({
  WEBHOOK_EVENTS: ['response.submitted'],
  default: {
    create: vi.fn(),
    find: vi.fn(),
    findOne: vi.fn(),
    findOneAndDelete: vi.fn()
  }
}));

const mockRes = () => {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
};

describe('Webhook Controller & Authorization', () => {
  const ownerId = new mongoose.Types.ObjectId().toString();
  const otherUserId = new mongoose.Types.ObjectId().toString();
  const formId = new mongoose.Types.ObjectId().toString();
  const webhookId = new mongoose.Types.ObjectId().toString();

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.WEBHOOK_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef';
  });

  it('creates a webhook with one-time secret disclosure', async () => {
    Form.findById.mockResolvedValue({ _id: formId, ownerId: { toString: () => ownerId } });
    Webhook.create.mockImplementation(async (doc) => ({
      _id: webhookId,
      ...doc,
      createdAt: new Date(),
      updatedAt: new Date()
    }));

    const req = {
      params: { formId },
      user: { id: ownerId },
      body: { url: 'https://hooks.example.com/events', events: ['response.submitted'] }
    };
    const res = mockRes();
    await createWebhook(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(201);
    const body = res.json.mock.calls[0][0];
    expect(body.data.secret).toMatch(/^whsec_/);
    expect(body.data.secretEncrypted).toBeUndefined();
  });

  it('rejects SSRF URLs and invalid events on createWebhook', async () => {
    Form.findById.mockResolvedValue({ _id: formId, ownerId: { toString: () => ownerId } });

    const req = {
      params: { formId },
      user: { id: ownerId },
      body: { url: 'http://127.0.0.1/hook' }
    };
    const res = mockRes();
    await createWebhook(req, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(400);

    const req2 = {
      params: { formId },
      user: { id: ownerId },
      body: { url: 'https://hooks.example.com/events', events: ['invalid.event'] }
    };
    const res2 = mockRes();
    await createWebhook(req2, res2, vi.fn());
    expect(res2.status).toHaveBeenCalledWith(400);
  });

  it('enforces 403 ownership on listWebhooks and deleteWebhook', async () => {
    Form.findById.mockResolvedValue({ _id: formId, ownerId: { toString: () => ownerId } });

    const req = { params: { formId }, user: { id: otherUserId } };
    const res = mockRes();
    await listWebhooks(req, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(403);

    const reqDel = { params: { formId, webhookId }, user: { id: otherUserId } };
    const resDel = mockRes();
    await deleteWebhook(reqDel, resDel, vi.fn());
    expect(resDel.status).toHaveBeenCalledWith(403);
  });

  it('regenerates signing secret for owner', async () => {
    Form.findById.mockResolvedValue({ _id: formId, ownerId: { toString: () => ownerId } });
    const save = vi.fn().mockResolvedValue(true);
    Webhook.findOne.mockResolvedValue({
      _id: webhookId,
      formId,
      ownerId,
      url: 'https://hooks.example.com/events',
      enabled: true,
      events: ['response.submitted'],
      secretPrefix: 'whsec_old',
      save
    });

    const req = { params: { formId, webhookId }, user: { id: ownerId } };
    const res = mockRes();
    await regenerateWebhookSecret(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(200);
    expect(save).toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].data.secret).toMatch(/^whsec_/);
  });
});
