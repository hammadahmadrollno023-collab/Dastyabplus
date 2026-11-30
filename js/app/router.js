'use strict';
let _hashLock = false;
// Who may open which screen. Anything not listed is open to every signed-in role (each screen re-checks its own role as well).
const VIEW_ROLES = {
  becomeprovider: ['user'], providerinfo: ['provider'], providerdetails: ['admin'],
  mygig: ['provider'], jobs: ['provider'], calendar: ['provider'], earnings: ['provider'], reviews: ['provider'], wallet: ['provider']
};
// Returns the screen the person is actually allowed to see (the requested one, or a sensible redirect).
function guardView(view, role){
  if (view === 'gigeditor'){   // Section B: providers always; customers only after Section A has been saved
    if (role === 'provider') return view;
    if (role === 'user') return state.onboarding && state.onboarding.complete ? view : 'becomeprovider';
    return 'home';
  }
  const allow = VIEW_ROLES[view];
  if (!allow || allow.indexOf(role) !== -1) return view;
  if (role === 'user' && view === 'mygig') return 'becomeprovider';
  if (role === 'provider' && view === 'becomeprovider') return 'providerinfo';
  return 'home';
}
function navigate(view, opts){
  opts = opts || {};
  if (view === 'payment' && opts.bookingId) window._payNav = opts;
  // wallet is now a real provider view (removed redirect)
  if (view === 'users') view = 'providerdetails';   // the customer list no longer exists
  const role = state.session.role;
  const wanted = view;
  view = guardView(view, role);
  if (wanted === 'gigeditor' && view === 'becomeprovider') showToast('Please complete your personal information first.', 'info');
  state.currentView = view;
  if (view !== 'map' && state._mapInstance){
    try { state._mapInstance.remove(); } catch(e){}
    state._mapInstance = null;
  }
  const views = {
    home: role === 'user' ? renderUserHome : role === 'provider' ? renderProviderHome : renderAdminHome,
    map: renderMapView,
    inbox: renderInbox,
    bookings: renderUserBookings,
    favorites: renderUserFavorites,
    payments: renderUserPayments,
    payment: () => {
      const bid = window._payNav && window._payNav.bookingId;
      const b = (state.bookings || []).find(x => x.id === bid);
      if (!b) {
        setTimeout(() => navigate('bookings', { skipHash: true }), 0);
        return '<div class="view-inner"><div class="empty-state"><i class="fas fa-spinner fa-spin"></i> Opening bookings…</div></div>';
      }
      setTimeout(() => { if (window.selectPayMethod) window.selectPayMethod('jazzcash'); }, 0);
      return window.renderPaymentGateway ? window.renderPaymentGateway(b) : '';
    },
    referral: renderUserReferral,
    dashboard: role === 'user' ? renderUserDashboard : renderAdminDashboard,
    jobs: renderProviderJobs,
    mygig: renderMyGig,
    gigeditor: renderGigEditor,
    calendar: renderProviderCalendar,
    earnings: renderProviderEarnings,
    wallet: () => { window.renderProviderWalletView ? window.renderProviderWalletView() : navigate('earnings'); return ''; },
    reviews: renderProviderReviews,
    becomeprovider: renderBecomeProvider,
    providerinfo: renderProviderInfo,
    providerdetails: renderAdminProviderDetails,
    providers: renderAdminProviders,
    adminbookings: renderAdminBookings,
    transactions: renderAdminTransactions,
    profile: () => renderProfile(role),
    settings: renderSettings,
    gig: () => {
      const s = state.services.find(x => x.id === state._gigId);
      if (s) { $('mainContent').innerHTML = safeRender(() => renderGigDetail(s)); }
      else { navigate('home', { skipHash: true }); }
    }
  };
  const fn = views[view];
  if (!fn) return;
  $('mainContent').innerHTML = safeRender(fn);
  const mc = $('mainContent'); mc.classList.remove('vt'); void mc.offsetWidth; mc.classList.add('vt');   // page transition (css/motion.css)
  document.querySelectorAll('.bn-item').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  if (view === 'home' && state.session && state.session.role === 'user') setTimeout(maybeAutoDetectCity, 400);
  window.closeDrawer();
  window.scrollTo({ top:0, behavior:'smooth' });
  if (view === 'gigeditor') setTimeout(() => window.updateTitleHint && window.updateTitleHint(), 0);
  if (view === 'map') setTimeout(initMap, 100);
  if (!opts.skipHash){
    _hashLock = true;
    if (location.hash !== '#/' + view) location.hash = '#/' + view;
    setTimeout(() => { _hashLock = false; }, 0);
  }
}
window.navigate = navigate;
window.addEventListener('hashchange', () => {
  if (_hashLock || !state.session) return;
  const raw = location.hash.replace(/^#\/?/, '') || 'home';
  if (raw.indexOf('gig/') === 0){
    const id = idFromGigHash(raw);
    if (id && state.services.find(s => s.id === id)){
      window.openGig(id, { skipHash: true });
      return;
    }
    showToast('Provider not found', true);
    navigate('home', { skipHash: true });
    return;
  }
  const allowed = (ROLE_CONFIG[state.session.role] || ROLE_CONFIG.user).drawer.map(i => i.view);
  if (allowed.includes(raw)){ if (raw !== state.currentView) navigate(raw, { skipHash: true }); return; }
  if (raw.indexOf('/') === -1 && raw !== 'gigeditor' && raw !== 'gig'){ showToast('That page does not exist.', true); navigate('home'); }
});


