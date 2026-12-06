import api from './api';

export async function listWebhooks(formId, config = {}) {
  const res = await api.get(`/api/forms/${formId}/webhooks`, config);
  return res.data?.data || [];
}

export async function createWebhook(formId, payload) {
  const res = await api.post(`/api/forms/${formId}/webhooks`, payload);
  return res.data?.data;
}

export async function updateWebhook(formId, webhookId, payload) {
  const res = await api.put(`/api/forms/${formId}/webhooks/${webhookId}`, payload);
  return res.data?.data;
}

export async function deleteWebhook(formId, webhookId) {
  const res = await api.delete(`/api/forms/${formId}/webhooks/${webhookId}`);
  return res.data;
}

export async function regenerateWebhookSecret(formId, webhookId) {
  const res = await api.post(`/api/forms/${formId}/webhooks/${webhookId}/regenerate-secret`);
  return res.data?.data;
}

export async function testWebhook(formId, webhookId) {
  const res = await api.post(`/api/forms/${formId}/webhooks/${webhookId}/test`);
  return res.data?.data;
}

export async function listWebhookDeliveries(formId, webhookId, config = {}) {
  const res = await api.get(`/api/forms/${formId}/webhooks/${webhookId}/deliveries`, config);
  return res.data?.data || [];
}
