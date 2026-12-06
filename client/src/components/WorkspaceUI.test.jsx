import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import authReducer from '../store/authSlice';
import workspaceReducer, {
  setWorkspaces,
  setActiveWorkspaceId,
  clearWorkspaces
} from '../store/workspaceSlice';
import { WORKSPACE_ACTIONS, canPerformWorkspaceAction } from '../utils/workspacePermissions';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import Settings from '../pages/Settings';
import AcceptInvitation from '../pages/AcceptInvitation';
import { ToastProvider } from '../context/ToastContext';
import api from '../utils/api';

vi.mock('../utils/api');

const createTestStore = (preloadedState = {}) =>
  configureStore({
    reducer: {
      auth: authReducer,
      workspace: workspaceReducer
    },
    preloadedState
  });

describe('M62.3 Workspace UI, Permissions & Settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('enforces frontend role permission matrix', () => {
    expect(canPerformWorkspaceAction('owner', WORKSPACE_ACTIONS.TRANSFER_OWNERSHIP)).toBe(true);
    expect(canPerformWorkspaceAction('admin', WORKSPACE_ACTIONS.MANAGE_MEMBERS)).toBe(true);
    expect(canPerformWorkspaceAction('admin', WORKSPACE_ACTIONS.TRANSFER_OWNERSHIP)).toBe(false);
    expect(canPerformWorkspaceAction('editor', WORKSPACE_ACTIONS.EDIT_FORM)).toBe(true);
    expect(canPerformWorkspaceAction('editor', WORKSPACE_ACTIONS.MANAGE_WEBHOOKS)).toBe(false);
    expect(canPerformWorkspaceAction('viewer', WORKSPACE_ACTIONS.VIEW_RESOURCES)).toBe(true);
    expect(canPerformWorkspaceAction('viewer', WORKSPACE_ACTIONS.CREATE_FORM)).toBe(false);
  });

  it('manages workspaceSlice state and clears on logout', () => {
    const store = createTestStore();
    store.dispatch(
      setWorkspaces([
        { id: 'ws_1', name: 'Personal', isPersonal: true, role: 'owner' },
        { id: 'ws_2', name: 'Team', isPersonal: false, role: 'editor' }
      ])
    );
    expect(store.getState().workspace.activeWorkspaceId).toBe('ws_1');

    store.dispatch(setActiveWorkspaceId('ws_2'));
    expect(store.getState().workspace.activeWorkspaceId).toBe('ws_2');

    store.dispatch(setActiveWorkspaceId('ws_invalid'));
    expect(store.getState().workspace.activeWorkspaceId).toBe('ws_2');

    store.dispatch(clearWorkspaces());
    expect(store.getState().workspace.workspaces).toEqual([]);
    expect(store.getState().workspace.activeWorkspaceId).toBeNull();
  });

  it('renders WorkspaceSwitcher and switches active workspace', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: [
          { id: 'ws_1', name: 'Personal', isPersonal: true, role: 'owner' },
          { id: 'ws_2', name: 'Team', isPersonal: false, role: 'admin' }
        ]
      }
    });

    const store = createTestStore({
      auth: { isAuthenticated: true, user: { id: 'u1', name: 'Alice' } }
    });

    render(
      <Provider store={store}>
        <MemoryRouter>
          <WorkspaceSwitcher />
        </MemoryRouter>
      </Provider>
    );

    const select = await screen.findByLabelText('Active workspace');
    fireEvent.change(select, { target: { value: 'ws_2' } });
    expect(store.getState().workspace.activeWorkspaceId).toBe('ws_2');
  });

  it('renders Settings with members, invitations, and owner-only transfer', async () => {
    api.get.mockImplementation((url) => {
      if (url.includes('/members')) {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              { id: 'm1', userId: 'u1', name: 'Alice', email: 'alice@example.com', role: 'owner' },
              { id: 'm2', userId: 'u2', name: 'Bob', email: 'bob@example.com', role: 'editor' }
            ]
          }
        });
      }
      if (url.includes('/invitations')) {
        return Promise.resolve({ data: { success: true, data: [] } });
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    });

    const store = createTestStore({
      auth: {
        isAuthenticated: true,
        user: { id: 'u1', name: 'Alice', email: 'alice@example.com' }
      },
      workspace: {
        workspaces: [{ id: 'ws_team', name: 'Team', isPersonal: false, role: 'owner' }],
        activeWorkspaceId: 'ws_team',
        loading: false,
        error: null
      }
    });

    render(
      <Provider store={store}>
        <MemoryRouter>
          <ToastProvider>
            <Settings />
          </ToastProvider>
        </MemoryRouter>
      </Provider>
    );

    expect(await screen.findByText('Bob')).toBeTruthy();
    expect(screen.getByText('Invite Member')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Transfer Ownership' })).toBeTruthy();
  });

  it('AcceptInvitation prompts unauthenticated users and accepts when authenticated', async () => {
    const unauthStore = createTestStore({
      auth: { isAuthenticated: false, user: null }
    });

    render(
      <Provider store={unauthStore}>
        <MemoryRouter initialEntries={['/invitations/accept?token=tok_123']}>
          <ToastProvider>
            <AcceptInvitation />
          </ToastProvider>
        </MemoryRouter>
      </Provider>
    );

    expect(screen.getByText('Sign in to Accept')).toBeTruthy();

    api.post.mockResolvedValueOnce({
      data: { success: true, data: { workspaceId: 'ws_team', role: 'editor' } }
    });
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: [{ id: 'ws_team', name: 'Team', isPersonal: false, role: 'editor' }]
      }
    });

    const authStore = createTestStore({
      auth: { isAuthenticated: true, user: { id: 'u2', name: 'Bob' } }
    });

    render(
      <Provider store={authStore}>
        <MemoryRouter initialEntries={['/invitations/accept?token=tok_123']}>
          <ToastProvider>
            <AcceptInvitation />
          </ToastProvider>
        </MemoryRouter>
      </Provider>
    );

    fireEvent.click(screen.getByRole('button', { name: /accept invitation/i }));
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/invitations/accept', { token: 'tok_123' });
    });
  });
});
