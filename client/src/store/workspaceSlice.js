import { createSlice } from '@reduxjs/toolkit';

const ACTIVE_WS_KEY = 'active_workspace_id';

export const loadActiveWorkspaceId = () => {
  try {
    return localStorage.getItem(ACTIVE_WS_KEY) || null;
  } catch {
    return null;
  }
};

const saveActiveWorkspaceId = (id) => {
  try {
    if (id) {
      localStorage.setItem(ACTIVE_WS_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_WS_KEY);
    }
  } catch {
    // ignore storage errors
  }
};

const initialState = {
  workspaces: [],
  activeWorkspaceId: loadActiveWorkspaceId(),
  loading: false,
  error: null
};

const workspaceSlice = createSlice({
  name: 'workspace',
  initialState,
  reducers: {
    setWorkspacesLoading: (state, action) => {
      state.loading = action.payload;
    },
    setWorkspaces: (state, action) => {
      const list = Array.isArray(action.payload) ? action.payload : [];
      state.workspaces = list;
      state.loading = false;
      state.error = null;
      const stillValid = list.some((w) => w.id === state.activeWorkspaceId);
      if (!stillValid) {
        const personal = list.find((w) => w.isPersonal) || list[0] || null;
        state.activeWorkspaceId = personal ? personal.id : null;
        saveActiveWorkspaceId(state.activeWorkspaceId);
      }
    },
    setActiveWorkspaceId: (state, action) => {
      const targetId = action.payload;
      const exists = state.workspaces.some((w) => w.id === targetId);
      if (exists) {
        state.activeWorkspaceId = targetId;
        saveActiveWorkspaceId(targetId);
      }
    },
    setWorkspaceError: (state, action) => {
      state.error = action.payload;
      state.loading = false;
    },
    clearWorkspaces: (state) => {
      state.workspaces = [];
      state.activeWorkspaceId = null;
      state.loading = false;
      state.error = null;
      saveActiveWorkspaceId(null);
    }
  }
});

export const {
  setWorkspacesLoading,
  setWorkspaces,
  setActiveWorkspaceId,
  setWorkspaceError,
  clearWorkspaces
} = workspaceSlice.actions;

export default workspaceSlice.reducer;
