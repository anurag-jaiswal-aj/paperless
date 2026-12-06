import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  listMyWorkspaces,
  listWorkspaceMembers,
  updateWorkspaceMemberRole,
  removeWorkspaceMember,
  listWorkspaceInvitations,
  createWorkspaceInvitation,
  revokeWorkspaceInvitation,
  transferWorkspaceOwnership
} from '../utils/workspaceApi';
import { setWorkspaces } from '../store/workspaceSlice';
import {
  WORKSPACE_ACTIONS,
  canPerformWorkspaceAction,
  getAssignableRoles
} from '../utils/workspacePermissions';
import { useToast } from '../context/ToastContext';
import Loader from '../components/Loader';
import ConfirmDialog from '../components/ConfirmDialog';

const Settings = () => {
  const dispatch = useDispatch();
  const toast = useToast();
  const { user } = useSelector((state) => state.auth);
  const { workspaces, activeWorkspaceId } = useSelector((state) => state.workspace);
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || null;
  const activeRole = activeWorkspace?.role || null;

  const canManageMembers = canPerformWorkspaceAction(activeRole, WORKSPACE_ACTIONS.MANAGE_MEMBERS);
  const canTransfer =
    canPerformWorkspaceAction(activeRole, WORKSPACE_ACTIONS.TRANSFER_OWNERSHIP) &&
    activeWorkspace &&
    !activeWorkspace.isPersonal;

  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('editor');
  const [inviting, setInviting] = useState(false);
  const [latestInviteToken, setLatestInviteToken] = useState('');

  const [removeTarget, setRemoveTarget] = useState(null);
  const [removing, setRemoving] = useState(false);

  const [transferTargetId, setTransferTargetId] = useState('');
  const [transferConfirmOpen, setTransferConfirmOpen] = useState(false);
  const [transferring, setTransferring] = useState(false);

  const loadWorkspaceData = async () => {
    if (!activeWorkspaceId) return;
    setLoading(true);
    setError('');
    try {
      const memberList = await listWorkspaceMembers(activeWorkspaceId);
      setMembers(memberList);
      if (canManageMembers) {
        const invList = await listWorkspaceInvitations(activeWorkspaceId);
        setInvitations(invList);
      } else {
        setInvitations([]);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load workspace settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!activeWorkspaceId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const memberList = await listWorkspaceMembers(activeWorkspaceId);
        if (!cancelled) {
          setMembers(memberList);
          setError('');
        } else {
          return;
        }
        if (canManageMembers) {
          const invList = await listWorkspaceInvitations(activeWorkspaceId);
          if (!cancelled) {
            setInvitations(invList);
          }
        } else if (!cancelled) {
          setInvitations([]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.message || 'Failed to load workspace settings');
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
  }, [activeWorkspaceId, canManageMembers]);

  const handleRoleChange = async (memberId, newRole) => {
    try {
      await updateWorkspaceMemberRole(activeWorkspaceId, memberId, newRole);
      toast.success('Member role updated');
      await loadWorkspaceData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update role');
    }
  };

  const handleConfirmRemove = async () => {
    if (!removeTarget || removing) return;
    setRemoving(true);
    try {
      await removeWorkspaceMember(activeWorkspaceId, removeTarget.id);
      toast.success('Member removed');
      setRemoveTarget(null);
      await loadWorkspaceData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove member');
    } finally {
      setRemoving(false);
    }
  };

  const handleCreateInvitation = async (e) => {
    e.preventDefault();
    if (inviting) return;
    setInviting(true);
    setLatestInviteToken('');
    try {
      const created = await createWorkspaceInvitation(activeWorkspaceId, {
        email: inviteEmail.trim(),
        role: inviteRole
      });
      toast.success('Invitation created');
      setInviteEmail('');
      if (created?.token) {
        setLatestInviteToken(created.token);
      }
      await loadWorkspaceData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create invitation');
    } finally {
      setInviting(false);
    }
  };

  const handleRevokeInvitation = async (invitationId) => {
    try {
      await revokeWorkspaceInvitation(activeWorkspaceId, invitationId);
      toast.success('Invitation revoked');
      await loadWorkspaceData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to revoke invitation');
    }
  };

  const handleConfirmTransfer = async () => {
    if (!transferTargetId || transferring) return;
    setTransferring(true);
    try {
      await transferWorkspaceOwnership(activeWorkspaceId, transferTargetId);
      toast.success('Ownership transferred');
      setTransferConfirmOpen(false);
      setTransferTargetId('');
      const updatedWorkspaces = await listMyWorkspaces();
      dispatch(setWorkspaces(updatedWorkspaces));
      await loadWorkspaceData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to transfer ownership');
    } finally {
      setTransferring(false);
    }
  };

  const assignableRoles = getAssignableRoles(activeRole);
  const eligibleTransferTargets = members.filter((m) => m.role !== 'owner');

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl space-y-6">
      <h1 className="text-3xl font-bold">Settings</h1>

      {/* Account Profile */}
      <section className="card p-6 space-y-2">
        <h2 className="text-lg font-semibold">Account</h2>
        <p className="text-sm">
          <span className="opacity-70">Name:</span> {user?.name || '—'}
        </p>
        <p className="text-sm">
          <span className="opacity-70">Email:</span> {user?.email || '—'}
        </p>
      </section>

      {/* Active Workspace */}
      {activeWorkspace && (
        <section className="card p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Workspace</h2>
            <p className="text-sm opacity-80">
              {activeWorkspace.name} • {activeWorkspace.isPersonal ? 'Personal' : 'Shared'} • Your
              role: <span className="font-medium capitalize">{activeWorkspace.role}</span>
            </p>
          </div>

          {loading ? (
            <Loader size="sm" />
          ) : error ? (
            <div role="alert" className="text-sm text-red-600 dark:text-red-400">
              {error}
            </div>
          ) : (
            <>
              {/* Members */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Members ({members.length})</h3>
                <div className="divide-y divide-gray-200 dark:divide-border-default border border-gray-200 dark:border-border-default rounded">
                  {members.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="text-sm">
                        <span className="font-medium">{m.name || m.email}</span>
                        {m.email && <span className="opacity-70 ml-2 text-xs">{m.email}</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        {canManageMembers &&
                        m.role !== 'owner' &&
                        String(m.userId) !== String(user?.id) ? (
                          <>
                            <select
                              aria-label={`Role for ${m.name || m.email}`}
                              value={m.role}
                              onChange={(e) => handleRoleChange(m.id, e.target.value)}
                              className="px-2 py-1 rounded text-xs border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                            >
                              {assignableRoles.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                              {!assignableRoles.includes(m.role) && (
                                <option value={m.role}>{m.role}</option>
                              )}
                            </select>
                            <button
                              type="button"
                              onClick={() => setRemoveTarget(m)}
                              aria-label={`Remove ${m.name || m.email}`}
                              className="btn btn-secondary text-xs py-1 px-2.5 text-red-600 dark:text-red-400"
                            >
                              Remove
                            </button>
                          </>
                        ) : (
                          <span className="text-xs px-2 py-0.5 rounded border border-gray-200 dark:border-border-default capitalize">
                            {m.role}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Invitations */}
              {canManageMembers && (
                <div className="space-y-3 pt-4 border-t border-gray-200 dark:border-border-default">
                  <h3 className="text-sm font-semibold">Invite Member</h3>
                  <form
                    onSubmit={handleCreateInvitation}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="email"
                      required
                      aria-label="Invitee email"
                      placeholder="colleague@example.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                    />
                    <select
                      aria-label="Invitation role"
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value)}
                      className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                    >
                      {assignableRoles.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={inviting}
                      className="btn btn-primary text-sm py-1.5 px-4"
                    >
                      {inviting ? 'Inviting...' : 'Send Invite'}
                    </button>
                  </form>

                  {latestInviteToken && (
                    <div
                      role="status"
                      className="p-3 rounded border border-gray-200 dark:border-border-default bg-gray-50 dark:bg-surface-secondary text-xs space-y-1"
                    >
                      <p className="font-medium">
                        Invitation created. Share this acceptance link with the invitee:
                      </p>
                      <code className="block font-mono break-all">
                        {`${window.location.origin}/invitations/accept?token=${latestInviteToken}`}
                      </code>
                    </div>
                  )}

                  {invitations.length > 0 && (
                    <div className="space-y-1">
                      <h4 className="text-xs font-medium opacity-75">Pending Invitations</h4>
                      {invitations.map((inv) => (
                        <div
                          key={inv._id}
                          className="p-2.5 rounded border border-gray-200 dark:border-border-default flex items-center justify-between text-xs"
                        >
                          <span>
                            {inv.email} ({inv.role})
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRevokeInvitation(inv._id)}
                            className="btn btn-secondary text-xs py-1 px-2"
                          >
                            Revoke
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Ownership Transfer */}
              {canTransfer && eligibleTransferTargets.length > 0 && (
                <div className="space-y-2 pt-4 border-t border-gray-200 dark:border-border-default">
                  <h3 className="text-sm font-semibold">Transfer Ownership</h3>
                  <p className="text-xs opacity-75">
                    Transferring ownership promotes the selected member to Owner and demotes you to
                    Admin.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="New workspace owner"
                      value={transferTargetId}
                      onChange={(e) => setTransferTargetId(e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                    >
                      <option value="">Select a member...</option>
                      {eligibleTransferTargets.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.name || m.email} ({m.role})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!transferTargetId}
                      onClick={() => setTransferConfirmOpen(true)}
                      className="btn btn-secondary text-sm py-1.5 px-4"
                    >
                      Transfer Ownership
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      <ConfirmDialog
        isOpen={Boolean(removeTarget)}
        title="Remove Member"
        description={`Remove ${removeTarget?.name || removeTarget?.email || 'this member'} from the workspace? They will lose access immediately.`}
        confirmLabel="Remove"
        isLoading={removing}
        onConfirm={handleConfirmRemove}
        onCancel={() => setRemoveTarget(null)}
      />

      <ConfirmDialog
        isOpen={transferConfirmOpen}
        title="Transfer Workspace Ownership"
        description="Are you sure you want to transfer ownership? You will become an Admin."
        confirmLabel="Transfer"
        isLoading={transferring}
        onConfirm={handleConfirmTransfer}
        onCancel={() => setTransferConfirmOpen(false)}
      />
    </div>
  );
};

export default Settings;
