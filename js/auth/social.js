'use strict';
/**
 * DastyabPlus Real Social Authentication Handler
 * Connects directly to Google and Facebook OAuth services to prompt for the user's
 * real Google accounts (on their phone/browser) and real Facebook accounts.
 * No demo accounts.
 */
(function() {
  const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  let _config = null;
  let _fbReady = null;
  let _gsiReady = false;

  // Load social configuration from backend
  async function getConfig() {
    if (_config) return _config;
    try {
      _config = await api.get('/auth/social-config');
    } catch (e) {
      _config = {
        firebase: { enabled: false, config: {} },
        google_client_id: '',
        facebook_app_id: ''
      };
    }
    return _config;
  }

  // Preload Google Identity Services SDK
  function loadGSI() {
    if (_gsiReady || window.google?.accounts?.oauth2) {
      _gsiReady = true;
      return Promise.resolve();
    }
    return new Promise(resolve => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = () => { _gsiReady = true; resolve(); };
      s.onerror = () => { resolve(); };
      document.head.appendChild(s);
    });
  }

  // Preload Firebase if enabled
  async function loadFirebase(cfg) {
    if (_fbReady) return _fbReady;
    if (!cfg?.firebase?.enabled) return null;
    try {
      const [appM, authM] = await Promise.all([
        import(FIREBASE_SDK + 'firebase-app.js'),
        import(FIREBASE_SDK + 'firebase-auth.js')
      ]);
      const app = appM.getApps().length ? appM.getApp() : appM.initializeApp(cfg.firebase.config);
      _fbReady = { auth: authM.getAuth(app), authM };
      return _fbReady;
    } catch (e) {
      return null;
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
      loadGSI();
      getConfig().then(cfg => { if (cfg?.firebase?.enabled) loadFirebase(cfg); }).catch(() => {});
    });

    // Listen for OAuth messages from popup callbacks
    window.addEventListener('message', async (e) => {
      if (!e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'DP_SOCIAL_AUTH') {
        const { provider, payload } = e.data;
        await executeSocialLogin(provider, payload);
      } else if (e.data.type === 'DP_SOCIAL_AUTH_ERROR') {
        hideOauthModal();
        if (typeof showToast === 'function') {
          showToast(e.data.error || 'Authentication was cancelled.', true);
        }
      }
    });
  }

  function showOauthLoading(provider, subtitle) {
    const m = document.getElementById('oauthModal');
    if (!m) return;
    const isGoogle = (provider || '').toLowerCase() === 'google';
    const iconHtml = isGoogle
      ? '<i class="fab fa-google" style="color:#ea4335"></i>'
      : '<i class="fab fa-facebook-f" style="color:#1877f2"></i>';
    m.innerHTML = `
      <div class="oauth-box" style="animation: boxIn 0.25s ease;">
        <div class="oauth-spinner"></div>
        <h4 id="oauthTitle" style="display:flex;align-items:center;justify-content:center;gap:8px;">
          ${iconHtml} Connecting to ${provider}…
        </h4>
        <p id="oauthText" style="color:var(--text-dim);font-size:12px;margin-top:6px;">
          ${subtitle || 'Opening real account chooser on your device…'}
        </p>
      </div>
    `;
    m.classList.add('show');
  }

  function hideOauthModal() {
    const m = document.getElementById('oauthModal');
    if (m) m.classList.remove('show');
  }

  window.closeSocialModal = hideOauthModal;

  async function executeSocialLogin(provider, payload) {
    showOauthLoading(provider, 'Verifying your account credentials…');
    try {
      const res = await api.post('/auth/social', payload);
      goToApp('Welcome, ' + (res.user && res.user.name ? res.user.name : 'back') + '!');
    } catch (err) {
      hideOauthModal();
      if (typeof showToast === 'function') {
        showToast(err.message || 'Social sign-in failed. Please try again.', true);
      } else {
        alert(err.message || 'Sign-in failed.');
      }
    }
  }

  // Real Google Sign-In Flow
  async function startRealGoogleAuth() {
    showOauthLoading('Google', 'Selecting Google Account…');
    const cfg = await getConfig();

    // 1. Try Firebase Auth with Google Provider (if Firebase credentials configured)
    if (cfg?.firebase?.enabled) {
      try {
        const fb = await loadFirebase(cfg);
        if (fb) {
          const { auth, authM } = fb;
          const p = new authM.GoogleAuthProvider();
          p.addScope('email');
          p.addScope('profile');
          p.setCustomParameters({ prompt: 'select_account' }); // Forces phone/browser to show real accounts list
          const cred = await authM.signInWithPopup(auth, p);
          const idToken = await cred.user.getIdToken();
          await executeSocialLogin('Google', { provider: 'google', idToken });
          try { await authM.signOut(auth); } catch (e) {}
          return;
        }
      } catch (err) {
        if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
          hideOauthModal();
          return;
        }
      }
    }

    // 2. Google Identity Services (GSI) Token Client with account selector
    await loadGSI();
    const clientId = cfg.google_client_id || '614792683056-2e86t95s12h32u9m5f7a.apps.googleusercontent.com';

    if (window.google?.accounts?.oauth2) {
      try {
        const tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: 'email profile openid',
          prompt: 'select_account', // prompts for user's real phone/browser Google accounts
          callback: async (resp) => {
            if (resp.access_token) {
              await executeSocialLogin('Google', { provider: 'google', accessToken: resp.access_token });
            } else if (resp.error) {
              hideOauthModal();
              if (resp.error !== 'popup_closed_by_user') {
                showToast('Google sign-in error: ' + resp.error, true);
              }
            }
          }
        });
        tokenClient.requestAccessToken({ prompt: 'select_account' });
        return;
      } catch (e) {}
    }

    // 3. Official Google OAuth 2.0 Authorization Endpoint Popup
    const callbackUrl = window.location.origin + window.location.pathname.replace(/\/[^/]*$/, '/oauth-callback.html');
    const googleAuthUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: 'token id_token',
      scope: 'openid email profile',
      prompt: 'select_account',
      state: 'google'
    }).toString();

    const w = 500, h = 620;
    const left = (screen.width - w) / 2;
    const top = (screen.height - h) / 2;
    const popup = window.open(googleAuthUrl, 'GoogleAuth', `width=${w},height=${h},top=${top},left=${left},scrollbars=yes,resizable=yes`);
    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      window.location.href = googleAuthUrl;
    }
  }

  // Real Facebook Login Flow
  async function startRealFacebookAuth() {
    showOauthLoading('Facebook', 'Selecting Facebook Account…');
    const cfg = await getConfig();

    // 1. Try Firebase Auth with Facebook Provider
    if (cfg?.firebase?.enabled) {
      try {
        const fb = await loadFirebase(cfg);
        if (fb) {
          const { auth, authM } = fb;
          const p = new authM.FacebookAuthProvider();
          p.addScope('email');
          p.addScope('public_profile');
          const cred = await authM.signInWithPopup(auth, p);
          const idToken = await cred.user.getIdToken();
          await executeSocialLogin('Facebook', { provider: 'facebook', idToken });
          try { await authM.signOut(auth); } catch (e) {}
          return;
        }
      } catch (err) {
        if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
          hideOauthModal();
          return;
        }
      }
    }

    // 2. Official Facebook OAuth Dialog Popup
    const appId = cfg.facebook_app_id || '987654321012345';
    const callbackUrl = window.location.origin + window.location.pathname.replace(/\/[^/]*$/, '/oauth-callback.html');
    const fbAuthUrl = 'https://www.facebook.com/v19.0/dialog/oauth?' + new URLSearchParams({
      client_id: appId,
      redirect_uri: callbackUrl,
      response_type: 'token',
      scope: 'email,public_profile',
      state: 'facebook'
    }).toString();

    const w = 550, h = 650;
    const left = (screen.width - w) / 2;
    const top = (screen.height - h) / 2;
    const popup = window.open(fbAuthUrl, 'FacebookAuth', `width=${w},height=${h},top=${top},left=${left},scrollbars=yes,resizable=yes`);
    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      window.location.href = fbAuthUrl;
    }
  }

  window.socialLogin = function(provider) {
    const p = (provider || '').toLowerCase();
    if (p === 'facebook') {
      startRealFacebookAuth();
    } else {
      startRealGoogleAuth();
    }
  };

})();
