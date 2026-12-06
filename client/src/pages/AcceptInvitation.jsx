import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { acceptWorkspaceInvitation, listMyWorkspaces } from '../utils/workspaceApi';
import { setWorkspaces, setActiveWorkspaceId } from '../store/workspaceSlice';
import { useToast } from '../context/ToastContext';

const AcceptInvitation = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const toast = useToast();
  const { isAuthenticated } = useSelector((state) => state.auth);

  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState('');

  const handleAccept = async () => {
    if (!token || accepting) return;
    setAccepting(true);
    setError('');
    try {
      const result = await acceptWorkspaceInvitation(token);
      const workspaces = await listMyWorkspaces();
      dispatch(setWorkspaces(workspaces));
      if (result?.workspaceId) {
        dispatch(setActiveWorkspaceId(result.workspaceId));
      }
      toast.success('Invitation accepted');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to accept invitation');
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center px-4 py-12">
      <div className="card p-8 max-w-md w-full space-y-4 text-center">
        <h1 className="text-2xl font-bold">Workspace Invitation</h1>
        {!token ? (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            Invalid or missing invitation token.
          </p>
        ) : !isAuthenticated ? (
          <div className="space-y-4">
            <p className="text-sm opacity-80">
              Please sign in with the invited email address to accept this workspace invitation.
            </p>
            <Link
              to={`/login?redirect=${encodeURIComponent(`/invitations/accept?token=${token}`)}`}
              className="btn btn-primary inline-block"
            >
              Sign in to Accept
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm opacity-80">
              Click below to accept your invitation and join the workspace.
            </p>
            {error && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
            <button
              type="button"
              disabled={accepting}
              onClick={handleAccept}
              className="btn btn-primary w-full"
            >
              {accepting ? 'Accepting...' : 'Accept Invitation'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default AcceptInvitation;
