'use strict';
// Keeps the in-memory state in step with the server.
function applyBootstrap(d){
  const localMode = LS.get('dp_active_mode', null);
  state.session = d.user;
  if (state.session && (state.session.isProvider || state.session.baseRole === 'provider')){
    state.session.isProvider = true;
    if (localMode === 'user' || localMode === 'provider'){
      state.session.role = localMode;
    }
  }
  state.services = d.services || [];
  state.bookings = d.bookings || [];
  state.notifications = d.notifications || [];
  state.chats = d.chats || {};
  state.favorites = d.favorites || [];
  state.accounts = d.accounts || [];
  state.onboarding = d.onboarding || null;
  if (window.DP_Supabase) {
    if (state.session) window.DP_Supabase.idbPutOne('users', state.session).catch(() => {});
    if (state.services.length) window.DP_Supabase.idbPutAll('services', state.services).catch(() => {});
    if (state.bookings.length) window.DP_Supabase.idbPutAll('bookings', state.bookings).catch(() => {});
  }
}
// Returns true when the signed-in role changed (e.g. a customer just became a provider) - the menus are rebuilt for the new role.
async function syncState(){
  const before = state.session && state.session.role;
  const wasReg = isRegisteredProvider();
  const d = await api.get('/bootstrap');
  applyBootstrap(d);
  renderNotifications();
  const changed = !!(before && state.session && (before !== state.session.role || wasReg !== isRegisteredProvider()));
  if (changed) refreshRoleUI();
  else if (state.session){ $('userName').textContent = state.session.name; updateAvatarDisplays(); }
  return changed;
}
function dataSignature(){
  return JSON.stringify([
    state.bookings.map(b => b.id + b.status),
    state.notifications.map(n => n.id + (n.unread ? 'u' : 'r')),
    Object.keys(state.chats).map(k => k + state.chats[k].length + state.chats[k].filter(m => !m.read).length)
  ]);
}
const LIVE_VIEWS = ['bookings','jobs','inbox','adminbookings','calendar','earnings','transactions','dashboard'];
async function pollOnce(){
  if (pollOnce.busy || document.hidden || !state.session) return;
  pollOnce.busy = true;
  try {
    const before = dataSignature();
    if (await syncState()){ navigate('home', { skipHash: true }); return; }   // role changed elsewhere: rebuild for the new role
    if ($('chatModal').classList.contains('show') && state._chatKey){
      renderChatBody();
      const other = state._chatKey.split('__').find(p => p !== state.session.id);
      if (other) markChatRead(other);
    }
    const changed = dataSignature() !== before;
    const v = state.currentView;
    const idle = !document.querySelector('.modal.show') && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
    if (changed && idle && (LIVE_VIEWS.indexOf(v) !== -1 || (v === 'home' && !isUser()))){
      const y = window.scrollY;
      navigate(v, { skipHash: true });
      window.scrollTo({ top: y, behavior: 'instant' });
    }
  } catch(e){ /* transient network error - try again next tick */ }
  finally { pollOnce.busy = false; }
}
function startPolling(){
  setInterval(pollOnce, 12000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollOnce(); });
}
