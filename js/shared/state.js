'use strict';
const state = {
  services: [],       // all below are loaded from the server (see app/sync.js)
  session: null,
  onboarding: null,   // { complete } - has the signed-in user finished Section A (personal information)?
  favorites: [],
  bookings: [],
  notifications: [],
  accounts: [],
  recentlyViewed: LS.get('dp_recent', []),
  chats: {},
  customCities: LS.get('dp_custom_cities', []),
  currentCategory: 'all',
  currentView: null,
  bookingTarget: null,
  reviewTarget: null,
  reviewStars: 0,
  searchQ: '',
  filters: { maxPrice: 100000, minRating: 0, city: 'all' },
  urgent: false,
  cancelTarget: null,
  theme: LS.get('dp_theme', 'dark'),
  _gigId: null, _total: 0, _chatKey: null,
  draft: null, _servicePickerCat: 'Popular',
  _mapCategory: 'all',
  _mapInstance: null,
  _avatarUploading: false
};
const save = {   // only purely local, per-browser conveniences live in localStorage now
  recent:   () => LS.set('dp_recent', state.recentlyViewed),
  customCities: () => LS.set('dp_custom_cities', state.customCities)
};
const getAllAccounts = () => state.accounts || [];

function currentRole(){ return state.session ? state.session.role : null; }
function isUser(){ return currentRole() === 'user'; }
function isAdmin(){ return currentRole() === 'admin'; }
function isProvider(){ return currentRole() === 'provider'; }
function isRegisteredProvider(){
  if (!state.session) return false;
  if (state.session.role === 'admin') return false;
  return !!(
    state.session.isProvider ||
    state.session.canToggleMode ||
    state.session.baseRole === 'provider' ||
    state.session.role === 'provider' ||
    (state.onboarding && state.onboarding.complete && Array.isArray(state.services) && state.services.some(s => s.ownerId === state.session.id))
  );
}
// May this person open the gig editor? Providers always; customers only once Section A is saved (the gig is Section B).
function canEditGig(){ return isRegisteredProvider() || isProvider() || (isUser() && !!(state.onboarding && state.onboarding.complete)); }
function notForProviders(){
  return '<div class="view-inner"><div class="error-screen" style="padding:50px 20px;">' +
    '<div class="error-icon"><i class="fas fa-store"></i></div>' +
    '<h2>Customer-only screen</h2>' +
    '<p>You are currently in Provider Mode. Use your Provider Dashboard to manage your gig and jobs, or switch to User Mode to browse and book services.</p>' +
    '<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px;">' +
      '<button class="primary" style="width:auto;padding:12px 22px;" onclick="window.switchAppMode(\'user\')"><i class="fas fa-repeat"></i> Switch to User Mode</button>' +
      '<button class="secondary" style="width:auto;padding:12px 22px;" onclick="window.navigate(\'home\')"><i class="fas fa-gauge-high"></i> Provider Dashboard</button>' +
    '</div>' +
  '</div></div>';
}

window.setDraftField = (field, value) => {
  if (!state.draft) return;
  state.draft[field] = value;
  if (state.session && state.session.id){
    LS.set('dp_draft_' + state.session.id, state.draft);
  }
  if (window.refreshGigPreview) window.refreshGigPreview();
};
window.setSort = (v) => { if (!isUser()) return; state._sort = v; navigate('home'); };
window.setCityFilter = (v) => {
  if (!isUser()) return;
  state.filters.city = v || 'all';
  if (state.currentView === 'home') $('mainContent').innerHTML = safeRender(renderUserHome);
};


