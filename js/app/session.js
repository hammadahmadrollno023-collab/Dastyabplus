'use strict';
function updateAvatarDisplays(){
  if (!state.session) return;
  const av = resolveImg(state.session.avatar) || state.session.avatar || PLACEHOLDER_IMG;
  const drawerAv = $('drawerAvatar');
  if (drawerAv) drawerAv.src = av;
}

// Everything in the shell that depends on the role: name/role label, badge, drawer, top navigation and the
// "Become a Service Provider" button. Called on entry and again whenever the role changes.
function updateModeToggleUI(role){
  const optUser = $('mtpOptUser');
  const optProvider = $('mtpOptProvider');
  const toggleBtn = $('modeToggleBtn');
  const isProv = role === 'provider';
  if (optUser){
    optUser.classList.toggle('active', !isProv);
    optUser.setAttribute('aria-pressed', !isProv ? 'true' : 'false');
  }
  if (optProvider){
    optProvider.classList.toggle('active', isProv);
    optProvider.setAttribute('aria-pressed', isProv ? 'true' : 'false');
  }
  if (toggleBtn){
    toggleBtn.classList.toggle('is-provider', isProv);
    toggleBtn.title = isProv ? 'Currently in Provider Mode — Click User Mode to switch' : 'Currently in User Mode — Click Provider Mode to switch';
  }
}

function refreshRoleUI(){
  const user = state.session;
  if (!user) return;
  const isReg = isRegisteredProvider();
  const role = user.role;
  const meta = ROLE_META[role] || ROLE_META.user;
  $('userName').textContent = user.name;
  $('userRole').textContent = (isReg ? (role === 'provider' ? 'SERVICE PROVIDER' : 'USER (PROVIDER ACCOUNT)') : meta.label.toUpperCase());
  updateAvatarDisplays();

  const modeBadge = $('modeBadge');
  const modeSwitchWrap = $('modeSwitchWrap');
  if (isReg && role !== 'admin'){
    if (modeBadge) modeBadge.style.display = 'none';
    if (modeSwitchWrap){
      modeSwitchWrap.style.display = 'flex';
      updateModeToggleUI(role);
    }
  } else {
    if (modeSwitchWrap) modeSwitchWrap.style.display = 'none';
    if (modeBadge){
      modeBadge.style.display = 'flex';
      $('modeText').textContent = meta.label;
      const bi = modeBadge.querySelector('i');
      if (bi) bi.className = 'fas ' + meta.icon;
      modeBadge.className = 'mode-badge ' + meta.badgeClass;
    }
  }
  buildDrawerNav(); buildHeaderNav(); updateProviderCta();
  if (window.updateHeaderHeightVar) window.updateHeaderHeightVar();
  if (window.DastyabChatbot && typeof window.DastyabChatbot.syncRole === 'function') window.DastyabChatbot.syncRole();
}
function updateProviderCta(){
  const isReg = isRegisteredProvider();
  const show = !!(state.session && state.session.role === 'user' && !isReg);   // customers who haven't registered as provider
  const b = $('becomeProviderBtn');
  if (b) b.style.display = show ? '' : 'none';
  document.body.classList.toggle('has-cta', show);   // lets the header make room for the button on phones
}
function enterApp(user){
  $('app').style.display = 'block';
  if (user && (user.isProvider || user.baseRole === 'provider' || user.role === 'provider')){
    const savedMode = LS.get('dp_active_mode', null);
    if ((savedMode === 'user' || savedMode === 'provider') && savedMode !== user.role){
      user.role = savedMode;
      api.post('/account/mode', { mode: savedMode }).catch(() => {});
    }
  }
  refreshRoleUI(); renderNotifications();
  const rawHash = location.hash.replace(/^#\/?/, '');
  const hashView = rawHash.split('?')[0];
  const wantedCat = new URLSearchParams(rawHash.split('?')[1] || '').get('cat');   // from a homepage category the visitor picked before logging in
  if (wantedCat && user.role === 'user' && SERVICE_CATS[wantedCat]) state.currentCategory = wantedCat;
  if (hashView.indexOf('book/') === 0){   // the visitor pressed "Book Now" on the homepage, then logged in / joined: open that service and its booking form
    const bid = parseInt(hashView.slice(5), 10) || 0;
    const bs = bid ? state.services.find(x => x.id === bid) : null;
    try { history.replaceState(null, '', location.pathname + '#/home'); } catch(e) {}
    navigate('home', { skipHash: true });
    if (bs && user.role === 'user'){ setTimeout(() => window.openGig(bid, { skipHash: true }), 60); setTimeout(() => window.openBooking(bid), 280); }
    else setTimeout(() => showToast(bs ? 'Only customers can book services.' : 'That service is no longer available.', true), 150);
    return;
  }
  if (hashView.indexOf('gig/') === 0){
    const id = idFromGigHash(hashView);
    const s = id ? state.services.find(x => x.id === id) : null;
    const canView = s && (user.role === 'user' || user.role === 'admin' || user.id === s.ownerId);
    if (canView){
      navigate('home', { skipHash: true });
      setTimeout(() => window.openGig(id, { skipHash: true }), 60);
      return;
    }
    if (s){
      try { history.replaceState(null, '', location.pathname + '#/home'); } catch(e) {}
      navigate('home', { skipHash: true });
      setTimeout(() => showToast('Only customers can browse providers.', true), 150);
      return;
    }
  }
  const allowed = (ROLE_CONFIG[user.role] || ROLE_CONFIG.user).drawer.map(i => i.view);
  navigate(allowed.includes(hashView) && hashView !== '__logout' ? hashView : 'home', { skipHash: true });
}
function logout(){
  state.session = null;
  LS.remove('dp_active_mode');
  LS.remove('dp_offline_user');
  if (window.DP_Supabase) window.DP_Supabase.signOut().catch(() => {});
  document.body.classList.remove('dp-chatbot-visible');
  if (window.DastyabChatbot && typeof window.DastyabChatbot.close === 'function') window.DastyabChatbot.close();
  state.favorites = [];
  state.filters = { maxPrice: 100000, minRating: 0, city: 'all' };
  state.searchQ = '';
  state.currentCategory = 'all';
  state._sort = 'rating';
  state.cancelTarget = null;
  state.bookingTarget = null;
  state.reviewTarget = null;
  if (state._mapInstance){ try { state._mapInstance.remove(); } catch(e){} state._mapInstance = null; }
  Promise.resolve(api.post('/auth/logout', {})).catch(err => console.warn('Logout failed:', err)).then(() => {
    try { sessionStorage.setItem('dp_flash', 'Signed out'); } catch(e){}
    location.replace('index.html');
  });
}
window.logout = logout;
window.openDrawer  = () => { $('drawer').classList.add('active'); $('overlay').classList.add('active'); };
window.closeDrawer = () => { $('drawer').classList.remove('active'); $('overlay').classList.remove('active'); };

function buildDrawerNav(){
  if (!state.session) return;
  const isReg = isRegisteredProvider();
  const role = state.session.role;
  const items = (ROLE_CONFIG[role] || ROLE_CONFIG.user).drawer;
  let switchHTML = '';
  if (role === 'admin'){
    switchHTML = '<a href="admin/" class="drawer-mode-switch" style="text-decoration:none;display:flex;align-items:center;background:linear-gradient(135deg,rgba(74,222,128,0.15),rgba(34,197,94,0.05));border-color:rgba(74,222,128,0.4);color:#4ade80;"><i class="fas fa-gauge-high"></i><span>Admin Dashboard</span><span class="dms-tag" style="background:#4ade80;color:#052e16;">Dedicated</span></a>';
  } else if (isReg){
    const isProv = role === 'provider';
    const target = isProv ? 'user' : 'provider';
    const targetLabel = isProv ? 'Switch to User Mode' : 'Switch to Provider Mode';
    const targetIcon = isProv ? 'fa-user' : 'fa-store';
    switchHTML = '<button type="button" class="drawer-mode-switch" onclick="window.switchAppMode(\'' + target + '\')"><i class="fas ' + targetIcon + '"></i><span>' + targetLabel + '</span><span class="dms-tag">' + (isProv ? 'Go to User' : 'Go to Pro') + '</span></button>';
  }
  $('drawerNav').innerHTML = switchHTML + items.map(it =>
    '<button onclick="' + (it.view === '__logout' ? 'window.logout()' : "window.navigate('" + it.view + "')") + '"><i class="fas ' + it.icon + '"></i>' + it.label + '</button>'
  ).join('');
}
function buildHeaderNav(){
  if (!state.session) return;
  const items = (ROLE_CONFIG[state.session.role] || ROLE_CONFIG.user).nav;
  $('headerNav').innerHTML = items.map(it =>
    '<div class="bn-item' + (it.view === state.currentView ? ' active' : '') + '" data-view="' + it.view + '" onclick="window.navigate(\'' + it.view + '\')"><i class="fas ' + it.icon + '"></i><span>' + it.label + '</span></div>'
  ).join('');
}

window.switchAppMode = async function(targetMode){
  if (!state.session) return;
  if (!isRegisteredProvider()) return;
  if (targetMode !== 'user' && targetMode !== 'provider') return;
  if (targetMode === state.session.role) return;

  state.session.role = targetMode;
  LS.set('dp_active_mode', targetMode);
  refreshRoleUI();
  navigate('home', { skipHash: true });
  showToast(targetMode === 'provider' ? 'Switched to Provider Mode' : 'Switched to User Mode', 'info');

  try {
    const res = await api.post('/account/mode', { mode: targetMode });
    if (res && res.user){
      Object.assign(state.session, res.user);
      state.session.role = targetMode; // preserve active mode
    }
  } catch(err){
    console.warn('Mode sync warning:', err);
  }
};

window.toggleAppMode = function(){
  const cur = state.session ? state.session.role : 'user';
  const next = cur === 'provider' ? 'user' : 'provider';
  window.switchAppMode(next);
};



