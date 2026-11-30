'use strict';
document.documentElement.setAttribute('data-theme', LS.get('dp_theme', 'dark') === 'light' ? 'light' : 'dark');

// Where to go after signing in: what the visitor originally asked for on the homepage (?next=book/12, ?next=home&cat=Plumbing).
// Only a view name or view/<id> is accepted, and it is only ever appended to index.html#/ - never used as a free-form URL.
const AuthNext = (function(){
  const p = new URLSearchParams(location.search);
  const n = p.get('next') || '';
  const next = /^[a-z]{2,20}(\/[A-Za-z0-9_-]{1,80})?$/.test(n) ? n : '';
  const c = p.get('cat') || '';
  const cat = next === 'home' && /^[A-Za-z0-9 &'\/-]{2,40}$/.test(c) ? c : '';
  return { next, cat, search: next ? '?next=' + encodeURIComponent(next) + (cat ? '&cat=' + encodeURIComponent(cat) : '') : '' };
})();
function appUrl(){ return '../index.html' + (AuthNext.next ? '#/' + AuthNext.next + (AuthNext.cat ? '?cat=' + encodeURIComponent(AuthNext.cat) : '') : ''); }

// Already signed in as a customer/provider? Go straight to the app (the reset page opts out with window.DP_STAY).
// Do not trap an admin session on login/signup pages so they can sign up or log in as a customer.
(async function(){
  try { const s = await api.session(); if (s.user && s.user.role !== 'admin' && !window.DP_STAY) location.replace(appUrl()); }
  catch(e){
    if (e.fileProtocol || e.notPhp || e.status >= 500){ const sc = document.querySelector('.screen'); if (sc) sc.innerHTML = serverHelpHTML(e); }
    /* otherwise the form shows a clear error when submitted */
  }
})();

function togglePass(id, icon){
  const el = $(id); if (!el) return;
  if (el.type === 'password'){ el.type = 'text'; icon.classList.replace('fa-eye','fa-eye-slash'); }
  else { el.type = 'password'; icon.classList.replace('fa-eye-slash','fa-eye'); }
}
window.togglePass = togglePass;
function authError(id, msg){ const e = $(id); if (e){ e.textContent = msg; e.style.display = 'block'; } }
window.closeModal = id => { const m = $(id); if (m) m.classList.remove('show'); };

// The session now lives on the server; just open the app (optionally with a welcome toast).
function goToApp(flash, dest){
  try { if (flash) sessionStorage.setItem('dp_flash', flash); } catch(e){}
  location.href = dest || appUrl();
}
document.addEventListener('DOMContentLoaded', () => {
  if (AuthNext.search) document.querySelectorAll('a[href="login.html"],a[href="signup.html"]').forEach(a => a.setAttribute('href', a.getAttribute('href') + AuthNext.search));   // keep the destination when switching Log in <-> Join Free
  const note = $('authNotice');
  if (note && AuthNext.next){
    note.textContent = AuthNext.next.indexOf('book/') === 0 ? 'Log in or join free to book this service - we will take you straight back to your booking.'
      : AuthNext.next.indexOf('gig/') === 0 ? 'Log in or join free to view this provider.' : 'Log in or join free to continue.';
    note.style.display = 'block';
  }
  try {
    const m = sessionStorage.getItem('dp_flash');
    if (m){ sessionStorage.removeItem('dp_flash'); showToast(m, 'info'); }
  } catch(e){}
});
