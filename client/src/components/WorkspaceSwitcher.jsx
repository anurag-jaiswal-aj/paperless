import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { listMyWorkspaces } from '../utils/workspaceApi';
import {
  setWorkspacesLoading,
  setWorkspaces,
  setActiveWorkspaceId,
  setWorkspaceError
} from '../store/workspaceSlice';

const WorkspaceSwitcher = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useSelector((state) => state.auth);
  const { workspaces, activeWorkspaceId, loading } = useSelector(
    (state) => state.workspace || { workspaces: [], activeWorkspaceId: null, loading: false }
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    dispatch(setWorkspacesLoading(true));
    listMyWorkspaces()
      .then((data) => {
        if (!cancelled) dispatch(setWorkspaces(data));
      })
      .catch((err) => {
        if (!cancelled) {
          dispatch(setWorkspaceError(err.response?.data?.message || 'Failed to load workspaces'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dispatch, isAuthenticated]);

  if (!isAuthenticated || workspaces.length === 0) {
    return null;
  }

  const handleChange = (e) => {
    const nextId = e.target.value;
    dispatch(setActiveWorkspaceId(nextId));
    if (location.pathname.startsWith('/builder/') || location.pathname.startsWith('/responses/')) {
      navigate('/dashboard');
    }
  };

  return (
    <div className="flex items-center">
      <select
        aria-label="Active workspace"
        value={activeWorkspaceId || ''}
        disabled={loading}
        onChange={handleChange}
        className="max-w-[110px] sm:max-w-[200px] truncate px-2 sm:px-2.5 py-1 rounded text-xs font-medium border border-gray-300 dark:border-border-default bg-white dark:bg-surface-primary text-stitch-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stitch-primary"
      >
        {workspaces.map((ws) => (
          <option key={ws.id} value={ws.id}>
            {ws.name} ({ws.role})
          </option>
        ))}
      </select>
    </div>
  );
};

export default WorkspaceSwitcher;
