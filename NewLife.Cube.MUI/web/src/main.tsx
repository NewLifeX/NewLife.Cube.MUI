import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import App from './App';
import { useAppStore } from './stores/app';
import { createAppTheme } from './theme';
import api from './api';
import { getCurrentLanguage, isRtlLanguage } from './i18n';
import { extractTokenFromHash } from '@newlifex/cube';
import ToastHost from './components/ToastHost';
import ConfirmProvider from './components/ConfirmProvider';
import { parseLoginHash, rememberLoginSession, storeRefreshToken } from './utils/tokenRefresh';
import './config/presets';

// SSO 前端回调：后端在 source=front-end 场景重定向到 /#token=xxx，写入令牌后清理地址栏
const ssoLogin = parseLoginHash(window.location.hash);
const ssoToken = ssoLogin.token || extractTokenFromHash();
if (ssoToken) {
  api.tokenManager.setToken(ssoToken);
  if (ssoLogin.refreshToken && ssoLogin.userName) {
    storeRefreshToken(ssoLogin.refreshToken);
    rememberLoginSession(true, ssoLogin.userName);
  } else {
    storeRefreshToken(null);
  }
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

try {
  const language = getCurrentLanguage();
  document.documentElement.lang = language;
  document.documentElement.dir = isRtlLanguage(language) ? 'rtl' : 'ltr';
} catch {
  /* 忽略 */
}

function Root() {
  const darkMode = useAppStore((s) => s.darkMode);
  const theme = createAppTheme(darkMode);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <ConfirmProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
        <ToastHost />
      </ConfirmProvider>
    </ThemeProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
