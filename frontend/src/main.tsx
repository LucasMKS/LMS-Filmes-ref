import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { PwaProvider } from './components/Pwa';
import { migrateLegacySession } from './store/useAuthStore';
import './index.css';

void migrateLegacySession().finally(() => ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PwaProvider><App /></PwaProvider>
  </React.StrictMode>
));
