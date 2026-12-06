import api from './api';

export async function listMyWorkspaces(config = {}) {
  const res = await api.get('/api/workspaces', config);
  return res.data?.data || [];
}

export async function listWorkspaceMembers(workspaceId, config = {}) {
  const res = await api.get(`/api/workspaces/${workspaceId}/members`, config);
  return res.data?.data || [];
}

export async function updateWorkspaceMemberRole(workspaceId, memberId, role) {
  const res = await api.patch(`/api/workspaces/${workspaceId}/members/${memberId}`, { role });
  return res.data?.data;
}

export async function removeWorkspaceMember(workspaceId, memberId) {
  const res = await api.delete(`/api/workspaces/${workspaceId}/members/${memberId}`);
  return res.data;
}

export async function listWorkspaceInvitations(workspaceId, config = {}) {
  const res = await api.get(`/api/workspaces/${workspaceId}/invitations`, config);
  return res.data?.data || [];
}

export async function createWorkspaceInvitation(workspaceId, payload) {
  const res = await api.post(`/api/workspaces/${workspaceId}/invitations`, payload);
  return res.data?.data;
}

export async function revokeWorkspaceInvitation(workspaceId, invitationId) {
  const res = await api.delete(`/api/workspaces/${workspaceId}/invitations/${invitationId}`);
  return res.data;
}

export async function acceptWorkspaceInvitation(token) {
  const res = await api.post('/api/invitations/accept', { token });
  return res.data?.data;
}

export async function transferWorkspaceOwnership(workspaceId, targetUserId) {
  const res = await api.post(`/api/workspaces/${workspaceId}/transfer-ownership`, {
    targetUserId
  });
  return res.data;
}
