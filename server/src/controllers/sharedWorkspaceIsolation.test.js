import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { getForms } from './formController.js';
import {
  getResponses,
  getAnalytics,
  exportResponses,
  deleteResponse,
  bulkDeleteResponses,
  downloadResponseFile
} from './responseController.js';
import { listWebhooks, listWebhookDeliveries } from './webhookController.js';
import Form from '../models/form.js';
import Response from '../models/response.js';
import Webhook from '../models/webhook.js';
import WebhookDelivery from '../models/webhookDelivery.js';
import WorkspaceMembership from '../models/workspaceMembership.js';

vi.mock('../models/form.js');
vi.mock('../models/response.js');
vi.mock('../models/webhook.js');
vi.mock('../models/webhookDelivery.js');
vi.mock('../models/workspaceMembership.js');
vi.mock('../utils/dbTransaction.js', () => ({
  withRequiredTransaction: vi.fn(async (fn) => fn({})),
  withTransaction: vi.fn(async (fn) => fn({}))
}));

const mockRes = () => {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
};

describe('M62.4 Shared Resource Isolation & Workspace Scoping', () => {
  const workspaceA = new mongoose.Types.ObjectId().toString();
  const userA = new mongoose.Types.ObjectId().toString();
  const userB = new mongoose.Types.ObjectId().toString();
  const formId = new mongoose.Types.ObjectId().toString();

  beforeEach(() => {
    vi.clearAllMocks();
    Response.aggregate.mockResolvedValue([]);
  });

  it('allows workspace member to list shared workspace forms and rejects non-members with 403', async () => {
    WorkspaceMembership.findOne.mockResolvedValueOnce(null);
    const res403 = mockRes();
    await getForms({ user: { id: userB }, query: { workspaceId: workspaceA } }, res403, vi.fn());
    expect(res403.status).toHaveBeenCalledWith(403);

    WorkspaceMembership.findOne.mockResolvedValueOnce({ role: 'viewer', status: 'active' });
    Form.find.mockReturnValue({
      sort: vi.fn().mockReturnValue({
        skip: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({
            lean: vi
              .fn()
              .mockResolvedValue([{ _id: formId, title: 'Shared Form', workspaceId: workspaceA }])
          })
        })
      })
    });
    Form.countDocuments.mockResolvedValueOnce(1);

    const res200 = mockRes();
    await getForms({ user: { id: userA }, query: { workspaceId: workspaceA } }, res200, vi.fn());
    expect(res200.status).toHaveBeenCalledWith(200);
    expect(res200.json.mock.calls[0][0].data).toHaveLength(1);
  });

  it('enforces workspace role policy on shared form webhooks (admin allowed, editor/non-member 403)', async () => {
    Form.findById.mockResolvedValue({
      _id: formId,
      workspaceId: workspaceA,
      ownerId: { toString: () => userA }
    });

    WorkspaceMembership.findOne.mockResolvedValueOnce({ role: 'editor', status: 'active' });
    const resEditor = mockRes();
    await listWebhooks({ params: { formId }, user: { id: userB } }, resEditor, vi.fn());
    expect(resEditor.status).toHaveBeenCalledWith(403);

    WorkspaceMembership.findOne.mockResolvedValueOnce({ role: 'admin', status: 'active' });
    Webhook.find.mockReturnValue({
      sort: vi.fn().mockResolvedValue([])
    });
    const resAdmin = mockRes();
    await listWebhooks({ params: { formId }, user: { id: userB } }, resAdmin, vi.fn());
    expect(resAdmin.status).toHaveBeenCalledWith(200);
  });

  it('enforces workspace isolation on shared form responses and exports', async () => {
    Form.findById.mockResolvedValue({
      _id: formId,
      workspaceId: workspaceA,
      ownerId: { toString: () => userA }
    });

    // Non-member rejected with 403 on getResponses and exportResponses
    WorkspaceMembership.findOne.mockResolvedValueOnce(null);
    const resList403 = mockRes();
    await getResponses({ params: { formId }, user: { id: userB }, query: {} }, resList403, vi.fn());
    expect(resList403.status).toHaveBeenCalledWith(403);

    WorkspaceMembership.findOne.mockResolvedValueOnce(null);
    const resExport403 = mockRes();
    await exportResponses(
      { params: { formId }, user: { id: userB }, query: { format: 'json' } },
      resExport403,
      vi.fn()
    );
    expect(resExport403.status).toHaveBeenCalledWith(403);

    WorkspaceMembership.findOne.mockResolvedValueOnce(null);
    const resAnalytics403 = mockRes();
    await getAnalytics(
      { params: { formId }, user: { id: userB }, query: {} },
      resAnalytics403,
      vi.fn()
    );
    expect(resAnalytics403.status).toHaveBeenCalledWith(403);

    WorkspaceMembership.findOne.mockResolvedValueOnce(null);
    const resDownload403 = mockRes();
    await downloadResponseFile(
      { params: { formId, responseId: 'r1', key: 'k1' }, user: { id: userB } },
      resDownload403,
      vi.fn()
    );
    expect(resDownload403.status).toHaveBeenCalledWith(403);

    // Viewer cannot delete or bulk-delete responses
    Response.findById.mockReturnValueOnce({
      session: vi.fn().mockResolvedValue({ _id: 'r1', formId })
    });
    Form.findById.mockReturnValueOnce({
      session: vi.fn().mockResolvedValue({
        _id: formId,
        workspaceId: workspaceA,
        ownerId: { toString: () => userA }
      })
    });
    WorkspaceMembership.findOne.mockReturnValueOnce({
      session: vi.fn().mockResolvedValue({ role: 'viewer', status: 'active' })
    });
    const resDelViewer = mockRes();
    await deleteResponse({ params: { id: 'r1' }, user: { id: userB } }, resDelViewer, vi.fn());
    expect(resDelViewer.status).toHaveBeenCalledWith(403);

    Form.findById.mockReturnValueOnce({
      session: vi.fn().mockResolvedValue({
        _id: formId,
        workspaceId: workspaceA,
        ownerId: { toString: () => userA }
      })
    });
    WorkspaceMembership.findOne.mockReturnValueOnce({
      session: vi.fn().mockResolvedValue({ role: 'viewer', status: 'active' })
    });
    const validRespId = new mongoose.Types.ObjectId().toString();
    const resBulkViewer = mockRes();
    await bulkDeleteResponses(
      { params: { formId }, user: { id: userB }, body: { responseIds: [validRespId] } },
      resBulkViewer,
      vi.fn()
    );
    expect(resBulkViewer.status).toHaveBeenCalledWith(403);
  });

  it('enforces workspace isolation on webhook delivery history', async () => {
    Form.findById.mockResolvedValue({
      _id: formId,
      workspaceId: workspaceA,
      ownerId: { toString: () => userA }
    });

    WorkspaceMembership.findOne.mockResolvedValueOnce({ role: 'editor', status: 'active' });
    const resEditor = mockRes();
    await listWebhookDeliveries(
      { params: { formId, webhookId: 'wh_1' }, user: { id: userB } },
      resEditor,
      vi.fn()
    );
    expect(resEditor.status).toHaveBeenCalledWith(403);

    WorkspaceMembership.findOne.mockResolvedValueOnce({ role: 'admin', status: 'active' });
    Webhook.findOne.mockResolvedValueOnce({ _id: 'wh_1', formId });
    WebhookDelivery.find.mockReturnValue({
      sort: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          select: vi.fn().mockResolvedValue([])
        })
      })
    });
    const resAdmin = mockRes();
    await listWebhookDeliveries(
      { params: { formId, webhookId: 'wh_1' }, user: { id: userB } },
      resAdmin,
      vi.fn()
    );
    expect(resAdmin.status).toHaveBeenCalledWith(200);
  });
});
