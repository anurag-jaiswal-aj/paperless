import { useEffect, useState, useCallback, useRef } from 'react';
import { FiActivity, FiEdit2, FiKey, FiPlus, FiSend, FiTrash2 } from 'react-icons/fi';
import {
  listWebhooks,
  createWebhook,
  updateWebhook,
  deleteWebhook,
  regenerateWebhookSecret,
  testWebhook,
  listWebhookDeliveries
} from '../utils/webhookApi';
import { useToast } from '../context/ToastContext';
import Loader from './Loader';
import ConfirmDialog from './ConfirmDialog';
import WebhookSecretDialog from './WebhookSecretDialog';
import WebhookDeliveryHistory from './WebhookDeliveryHistory';

const WebhookManager = ({ formId }) => {
  const toast = useToast();
  const [webhooks, setWebhooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingWebhook, setEditingWebhook] = useState(null);
  const [urlInput, setUrlInput] = useState('');
  const [enabledInput, setEnabledInput] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [secretDialog, setSecretDialog] = useState({ isOpen: false, secret: '', title: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [regenTarget, setRegenTarget] = useState(null);
  const [regenerating, setRegenerating] = useState(false);

  const [testingId, setTestingId] = useState(null);
  const [selectedWebhook, setSelectedWebhook] = useState(null);
  const [deliveries, setDeliveries] = useState([]);
  const [deliveriesLoading, setDeliveriesLoading] = useState(false);
  const [deliveriesError, setDeliveriesError] = useState('');
  const deliveryReqSeqRef = useRef(0);

  const fetchWebhooks = useCallback(async () => {
    if (!formId) return;
    setLoading(true);
    setError('');
    try {
      const data = await listWebhooks(formId);
      setWebhooks(data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load webhooks');
    } finally {
      setLoading(false);
    }
  }, [formId]);

  useEffect(() => {
    if (!formId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const data = await listWebhooks(formId);
        if (!cancelled) {
          setWebhooks(data);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.message || 'Failed to load webhooks');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [formId]);

  const loadDeliveries = useCallback(
    async (webhook) => {
      if (!webhook) return;
      const seq = ++deliveryReqSeqRef.current;
      setSelectedWebhook(webhook);
      setDeliveriesLoading(true);
      setDeliveriesError('');
      try {
        const data = await listWebhookDeliveries(formId, webhook.id);
        if (seq !== deliveryReqSeqRef.current) return;
        setDeliveries(data);
      } catch (err) {
        if (seq !== deliveryReqSeqRef.current) return;
        setDeliveriesError(err.response?.data?.message || 'Failed to load delivery history');
      } finally {
        if (seq === deliveryReqSeqRef.current) {
          setDeliveriesLoading(false);
        }
      }
    },
    [formId]
  );

  const openCreateForm = () => {
    setEditingWebhook(null);
    setUrlInput('');
    setEnabledInput(true);
    setFormError('');
    setShowForm(true);
  };

  const openEditForm = (wh) => {
    setEditingWebhook(wh);
    setUrlInput(wh.url);
    setEnabledInput(wh.enabled);
    setFormError('');
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    const trimmedUrl = urlInput.trim();
    if (!trimmedUrl.startsWith('https://')) {
      setFormError('Webhook URL must start with https://');
      return;
    }

    setSubmitting(true);
    try {
      if (editingWebhook) {
        await updateWebhook(formId, editingWebhook.id, {
          url: trimmedUrl,
          enabled: enabledInput,
          events: editingWebhook.events || ['response.submitted']
        });
        toast.success('Webhook updated');
      } else {
        const created = await createWebhook(formId, {
          url: trimmedUrl,
          enabled: enabledInput,
          events: ['response.submitted']
        });
        toast.success('Webhook created');
        if (created?.secret) {
          setSecretDialog({
            isOpen: true,
            secret: created.secret,
            title: 'Webhook Signing Secret'
          });
        }
      }
      setShowForm(false);
      await fetchWebhooks();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save webhook');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleEnabled = async (wh) => {
    const nextEnabled = !wh.enabled;
    setWebhooks((prev) =>
      prev.map((item) => (item.id === wh.id ? { ...item, enabled: nextEnabled } : item))
    );
    try {
      await updateWebhook(formId, wh.id, { enabled: nextEnabled });
      toast.success(nextEnabled ? 'Webhook enabled' : 'Webhook disabled');
    } catch (err) {
      setWebhooks((prev) =>
        prev.map((item) => (item.id === wh.id ? { ...item, enabled: wh.enabled } : item))
      );
      toast.error(err.response?.data?.message || 'Failed to update webhook status');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteWebhook(formId, deleteTarget.id);
      toast.success('Webhook deleted');
      if (selectedWebhook?.id === deleteTarget.id) {
        setSelectedWebhook(null);
      }
      setDeleteTarget(null);
      await fetchWebhooks();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete webhook');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmRegenerate = async () => {
    if (!regenTarget || regenerating) return;
    setRegenerating(true);
    try {
      const updated = await regenerateWebhookSecret(formId, regenTarget.id);
      setRegenTarget(null);
      if (updated?.secret) {
        setSecretDialog({
          isOpen: true,
          secret: updated.secret,
          title: 'New Webhook Signing Secret'
        });
      }
      toast.success('Signing secret regenerated');
      await fetchWebhooks();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to regenerate signing secret');
    } finally {
      setRegenerating(false);
    }
  };

  const handleTest = async (wh) => {
    if (testingId) return;
    setTestingId(wh.id);
    try {
      const result = await testWebhook(formId, wh.id);
      if (result?.delivered) {
        toast.success(`Test delivered (HTTP ${result.statusCode})`);
      } else {
        toast.error(
          result?.error || `Test delivery failed (HTTP ${result?.statusCode ?? 'network error'})`
        );
      }
      if (selectedWebhook?.id === wh.id) {
        await loadDeliveries(wh);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send test delivery');
    } finally {
      setTestingId(null);
    }
  };

  return (
    <section
      aria-label="Webhook management"
      className="card p-6 mb-6 space-y-4 border border-gray-200 dark:border-border-default"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-lg font-bold">Webhooks</h3>
          <p className="text-xs opacity-70">
            Receive signed <code className="font-mono">response.submitted</code> HTTP POST
            notifications when responses are submitted.
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={openCreateForm}
            className="btn btn-primary text-sm py-1.5 px-3"
          >
            <FiPlus size={14} /> Add Webhook
          </button>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded border border-gray-200 dark:border-border-default bg-gray-50 dark:bg-surface-secondary space-y-3"
        >
          <h4 className="text-sm font-semibold">
            {editingWebhook ? 'Edit Webhook' : 'Create Webhook'}
          </h4>
          {formError && (
            <div
              role="alert"
              className="p-2.5 rounded border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 text-xs text-red-700 dark:text-red-400"
            >
              {formError}
            </div>
          )}
          <div className="flex flex-col gap-1">
            <label htmlFor="webhook-url-input" className="text-xs font-medium opacity-80">
              Endpoint URL (https:// required)
            </label>
            <input
              id="webhook-url-input"
              type="url"
              required
              placeholder="https://example.com/webhooks/paperless"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stitch-primary"
            />
          </div>
          <div className="flex items-center justify-between flex-wrap gap-3">
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={enabledInput}
                onChange={(e) => setEnabledInput(e.target.checked)}
                className="w-4 h-4 rounded"
              />
              <span>Enabled (receives response.submitted events)</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="btn btn-secondary text-xs py-1.5 px-3"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn btn-primary text-xs py-1.5 px-4"
              >
                {submitting ? 'Saving...' : editingWebhook ? 'Save Changes' : 'Create Webhook'}
              </button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <Loader size="sm" />
      ) : error ? (
        <div
          role="alert"
          className="p-3 rounded border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 text-xs text-red-700 dark:text-red-400"
        >
          {error}
        </div>
      ) : webhooks.length === 0 ? (
        <div className="text-center py-6 border border-dashed border-gray-300 dark:border-border-default rounded">
          <p className="text-sm font-medium mb-1">No webhooks configured</p>
          <p className="text-xs opacity-70">
            Add an HTTPS endpoint to receive signed notifications on new form submissions.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {webhooks.map((wh) => (
            <div
              key={wh.id}
              className="p-4 rounded border border-gray-200 dark:border-border-default flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-medium break-all">{wh.url}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded border border-gray-300 dark:border-border-default">
                    {wh.enabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="text-xs opacity-70 flex items-center gap-3 flex-wrap">
                  <span>Events: {(wh.events || ['response.submitted']).join(', ')}</span>
                  {wh.secretPrefix && <span className="font-mono">Secret: {wh.secretPrefix}…</span>}
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleEnabled(wh)}
                  aria-label={`${wh.enabled ? 'Disable' : 'Enable'} webhook ${wh.url}`}
                  className="btn btn-secondary text-xs py-1 px-2.5"
                >
                  {wh.enabled ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => handleTest(wh)}
                  disabled={testingId === wh.id}
                  aria-label={`Send test to ${wh.url}`}
                  className="btn btn-secondary text-xs py-1 px-2.5"
                >
                  <FiSend size={12} /> {testingId === wh.id ? 'Sending...' : 'Test'}
                </button>
                <button
                  type="button"
                  onClick={() => loadDeliveries(wh)}
                  aria-label={`View deliveries for ${wh.url}`}
                  className="btn btn-secondary text-xs py-1 px-2.5"
                >
                  <FiActivity size={12} /> Deliveries
                </button>
                <button
                  type="button"
                  onClick={() => openEditForm(wh)}
                  aria-label={`Edit webhook ${wh.url}`}
                  className="btn btn-secondary text-xs py-1 px-2"
                >
                  <FiEdit2 size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => setRegenTarget(wh)}
                  aria-label={`Regenerate secret for ${wh.url}`}
                  className="btn btn-secondary text-xs py-1 px-2"
                >
                  <FiKey size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(wh)}
                  aria-label={`Delete webhook ${wh.url}`}
                  className="btn btn-secondary text-xs py-1 px-2 text-red-600 dark:text-red-400"
                >
                  <FiTrash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedWebhook && (
        <WebhookDeliveryHistory
          webhook={selectedWebhook}
          deliveries={deliveries}
          loading={deliveriesLoading}
          error={deliveriesError}
          onRefresh={() => loadDeliveries(selectedWebhook)}
          onClose={() => setSelectedWebhook(null)}
        />
      )}

      <details className="text-xs opacity-80 pt-2 border-t border-gray-200 dark:border-border-default">
        <summary className="cursor-pointer font-medium">
          Receiver Signature Verification (HMAC-SHA256)
        </summary>
        <p className="mt-2">
          Verify <code className="font-mono">X-Paperless-Signature-256</code> (
          <code className="font-mono">sha256=&lt;hex&gt;</code>) using HMAC-SHA256 over the raw
          UTF-8 request body bytes with <code className="font-mono">crypto.timingSafeEqual</code>.
          Deduplicate deliveries using <code className="font-mono">X-Paperless-Event-Id</code> and
          reject stale <code className="font-mono">X-Paperless-Timestamp</code> values.
        </p>
      </details>

      <WebhookSecretDialog
        isOpen={secretDialog.isOpen}
        secret={secretDialog.secret}
        title={secretDialog.title}
        onClose={() => setSecretDialog({ isOpen: false, secret: '', title: '' })}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Webhook"
        description={`Are you sure you want to delete the webhook for ${deleteTarget?.url || ''}?`}
        confirmLabel="Delete"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(regenTarget)}
        title="Regenerate Signing Secret"
        description="Existing consumers using the previous secret will need to update their configuration. Continue?"
        confirmLabel="Regenerate"
        isLoading={regenerating}
        onConfirm={handleConfirmRegenerate}
        onCancel={() => setRegenTarget(null)}
      />
    </section>
  );
};

export default WebhookManager;
