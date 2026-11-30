'use strict';
window.DP_STAY = true;
window.doReset = async function(){
  const token = new URLSearchParams(location.search).get('token') || '';
  const p1 = $('newPass').value, p2 = $('newPass2').value, msg = $('resetMsg');
  msg.style.color = 'var(--danger)';
  if (!token) { msg.textContent = 'This reset link is missing its token. Request a new one.'; return; }
  if (p1.length < 8){ msg.textContent = 'Password must be at least 8 characters.'; return; }
  if (p1 !== p2){ msg.textContent = 'Passwords do not match.'; return; }
  try {
    await api.post('/auth/reset', { token, password: p1 });
    msg.style.color = 'var(--success)'; msg.textContent = 'Password updated. Redirecting to sign in…';
    setTimeout(() => location.href = 'login.html', 1400);
  } catch(err){ msg.textContent = err.message; }
};
