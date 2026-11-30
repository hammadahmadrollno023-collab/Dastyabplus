'use strict';
let _busy = false;
window.sendResetLink = async function(){
  if (_busy) return;
  const email = ($('forgotEmail').value || '').trim();
  const msg = $('forgotMsg');
  if (!/^\S+@\S+\.\S+$/.test(email)){ msg.style.color = 'var(--danger)'; msg.textContent = 'Please enter a valid email address.'; return; }
  _busy = true;
  try {
    const r = await api.post('/auth/forgot', { email });
    msg.style.color = 'var(--success)'; msg.textContent = r.message;
    if (r.devResetLink){   // only returned by the server in local/dev mode (no mail server needed)
      const a = document.createElement('a'); a.href = r.devResetLink; a.textContent = ' Open reset link (dev mode)';
      a.style.cssText = 'color:var(--accent);font-weight:600;display:block;margin-top:6px;'; msg.appendChild(a);
    }
    showToast('Reset link sent');
  } catch(err){ msg.style.color = 'var(--danger)'; msg.textContent = err.message; }
  finally { _busy = false; }
};
