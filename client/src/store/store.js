import { configureStore } from '@reduxjs/toolkit';
import authReducer from './authSlice';
import formReducer from './formSlice';
import themeReducer from './themeSlice';
import workspaceReducer from './workspaceSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    forms: formReducer,
    theme: themeReducer,
    workspace: workspaceReducer
  }
});

export default store;
