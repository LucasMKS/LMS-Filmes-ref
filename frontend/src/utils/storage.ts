/** O catálogo também funciona com o armazenamento bloqueado ou cheio. */
function browserStorage(scope: 'localStorage' | 'sessionStorage') {
  return {
    getItem(key: string) {
      try { return window[scope].getItem(key); } catch { return null; }
    },
    setItem(key: string, value: string) {
      try { window[scope].setItem(key, value); return true; } catch { return false; }
    },
    removeItem(key: string) {
      try { window[scope].removeItem(key); } catch { /* Armazenamento indisponível. */ }
    },
  };
}

export const preferences = browserStorage('localStorage');
export const temporary = browserStorage('sessionStorage');

export function forgetAccount() {
  preferences.removeItem('auth_token');
  preferences.removeItem('user_data');
}
