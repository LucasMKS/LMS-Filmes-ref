import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { PwaProvider } from './components/Pwa';
import { openInstalledApp } from './utils/appLaunch';
import { migrateLegacySession, useAuthStore } from './store/useAuthStore';
import './index.css';

void migrateLegacySession().finally(() => {
  openInstalledApp(useAuthStore.getState().user?.id);
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <PwaProvider><App /></PwaProvider>
    </React.StrictMode>
  );
});
