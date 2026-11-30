'use strict';
let _busy = false;
async function loginUser(){
  if (_busy) return;
  const emailRaw = ($('loginEmail').value || '').trim().toLowerCase();
  const pass  = $('loginPass').value || '';
  $('loginError').style.display = 'none';
  if (!emailRaw) return authError('loginError', 'Please enter your email address.');
  if (!/^\S+@\S+\.\S+$/.test(emailRaw)) return authError('loginError', 'Please enter a valid email address.');
  if (!pass) return authError('loginError', 'Please enter your password.');
  _busy = true;
  try {
    if (window.DP_Supabase) {
      window.DP_Supabase.signIn({ email: emailRaw, password: pass }).catch(e => console.warn('[Supabase signIn]', e));
    }
    const r = await api.post('/auth/login', { email: emailRaw, password: pass });
    goToApp('Welcome back, ' + r.user.name);
  } catch(err){
    if (err && err.network && window.DP_Supabase) {
      try {
        const sbRes = await window.DP_Supabase.signIn({ email: emailRaw, password: pass });
        if (sbRes && sbRes.ok && sbRes.user) {
          LS.set('dp_offline_user', sbRes.user);
          goToApp('Welcome back (offline mode), ' + sbRes.user.name);
          return;
        }
      } catch(e2) {}
    }
    authError('loginError', err.message);
  }
  finally { _busy = false; }
}
window.loginUser = loginUser;

