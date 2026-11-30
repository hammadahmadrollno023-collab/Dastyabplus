'use strict';
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'){
    e.preventDefault();
    if (state.session) window.openCommandPalette();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 't'){
    e.preventDefault();
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) window.runDevTests(true);   // developer panel: never opened on the live site
    return;
  }
  if (e.key === 'Escape'){
    if ($('cmdOverlay').classList.contains('show')) window.closeCommandPalette();
    document.querySelectorAll('.modal.show').forEach(m => m.classList.remove('show'));
    $('notificationPanel').classList.remove('show');
    const sp = $('sharePop'); if (sp) sp.classList.remove('show');
  }
});

function updateHeaderHeightVar(){
  const hdr = document.querySelector('.header');
  if (hdr){
    const h = hdr.offsetHeight;
    if (h > 0) document.documentElement.style.setProperty('--header-h', h + 'px');
  }
}
window.updateHeaderHeightVar = updateHeaderHeightVar;
window.addEventListener('resize', updateHeaderHeightVar);
window.addEventListener('orientationchange', updateHeaderHeightVar);

window.dpBoot = async function dpBoot(){
  if (window.__dpBooted) return;
  window.__dpBooted = true;
  applyTheme(state.theme || 'dark');
  updateHeaderHeightVar();
  if (window.ResizeObserver){
    const hdr = document.querySelector('.header');
    if (hdr) new ResizeObserver(() => updateHeaderHeightVar()).observe(hdr);
  }
  try {
    const flash = sessionStorage.getItem('dp_flash');
    if (flash){ sessionStorage.removeItem('dp_flash'); showToast(flash); }
  } catch(e){}
  try {
    const sess = await api.session();
    if (!sess.user){ await GuestHome.enter(); return; }   // visitor: public homepage (private areas send them to login)
    applyBootstrap(await api.get('/bootstrap'));
  } catch(err){
    if (window.DP_Supabase) {
      try {
        const fb = await window.DP_Supabase.loadFallbackBootstrap();
        const offlineUser = LS.get('dp_offline_user', null);
        state.services = fb.services || [];
        state.bookings = fb.bookings || [];
        if (offlineUser) {
          state.session = offlineUser;
          enterApp(state.session);
          showToast('Offline fallback active (' + fb.source + ')', 'info');
          return;
        }
        await GuestHome.enter();
        return;
      } catch(e2) {}
    }
    $('app').style.display = 'none';
    document.body.insertAdjacentHTML('beforeend', '<div class="screen" id="bootError">' + serverHelpHTML(err) + '</div>');
    return;
  }
  enterApp(state.session);
  startPolling();
  window.__dp = state;
  window.__cities = PAK_CITIES;
  window.__services = SERVICE_DB;
  window.__catCount = Object.keys(SERVICE_CATS).length;
};
// index.html starts the app right after the last script; 'load' is only a fallback.
// (Waiting for 'load' kept the page blank whenever a CDN - fonts, icons, map library - was slow or blocked.)
window.addEventListener('load', () => window.dpBoot());

// Accessibility: header icons and the brand are <div onclick>; give them button semantics so keyboard and screen-reader users can use them.
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.icon-btn[onclick], .icon-btn#themeToggle, .brand[onclick]').forEach(el => {
    if (!el.getAttribute('role')) el.setAttribute('role', 'button');
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    if (el.classList.contains('brand') && !el.getAttribute('aria-label')) el.setAttribute('aria-label', 'DastyabPlus home');
  });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('.icon-btn[role=button], .brand[role=button]')){ e.preventDefault(); e.target.click(); }
  });
});

window.openLegalModal = function(type) {
  const titleEl = document.getElementById('legalModalTitle');
  const bodyEl = document.getElementById('legalModalBody');
  const modal = document.getElementById('legalModal');
  if (!titleEl || !bodyEl || !modal) return;
  const docs = {
    privacy: {
      title: 'Privacy Policy — DastyabPlus.pk',
      html: '<p><b>1. Information We Collect:</b> We collect your name, email, mobile number, booking details, and (for Service Providers) CNIC verification documents.</p><p style="margin-top:8px;"><b>2. Payment Security:</b> Payment details are masked; CVV codes and full card credentials are never stored.</p><p style="margin-top:8px;"><b>3. Contact:</b> Department of IT, University of Sargodha | 03067201628 / 03029301705.</p>'
    },
    terms: {
      title: 'Terms & Conditions — DastyabPlus.pk',
      html: '<p><b>1. Marketplace & Escrow:</b> Payments are held in DastyabPlus Escrow until work is delivered and approved (or auto-approved after 3 days).</p><p style="margin-top:8px;"><b>2. Cancellations & Refunds:</b> Refunds follow our >48h (100%), 24–48h (50%), and <24h (0%) cancellation policy, or admin dispute resolution.</p><p style="margin-top:8px;"><b>3. Conduct:</b> Users and providers must provide accurate details and abide by platform safety rules.</p>'
    },
    cookies: {
      title: 'Cookies Policy — DastyabPlus.pk',
      html: '<p><b>1. Essential Cookies:</b> We use an HTTP-only session cookie (<code>dpsid</code>) to keep you securely signed in and protect forms against CSRF attacks.</p><p style="margin-top:8px;"><b>2. Preferences:</b> Local storage is used solely for your theme (dark/light), font size, and active User/Provider mode preference.</p>'
    }
  };
  const doc = docs[type] || docs.privacy;
  titleEl.textContent = doc.title;
  bodyEl.innerHTML = doc.html;
  modal.classList.add('show');
};
