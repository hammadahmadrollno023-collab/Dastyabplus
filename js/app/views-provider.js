'use strict';
function makeEmptyDraft(acct){
  const skill = acct.skill || '';
  const city = acct.city || '';
  const suggested = skill ? ('Professional ' + skill + (city ? ' in ' + city : '')) : '';
  return { name: acct.name, skill: skill, city: city, title: suggested, description: '', thumbnail: '', img: acct.avatar || '', price: 1500 };
}
function draftFromService(s){
  return { name: s.name, skill: s.skill, city: s.city, title: s.title || '', description: s.description || '', thumbnail: s.thumbnail || '', img: s.img || '', price: s.price || 1500 };
}
function renderMyGig(){
  const my = state.services.find(s => s.ownerId === state.session.id);
  if (!my){
    return '<div class="view-inner"><div class="view-title"><i class="fas fa-store"></i>My Gig</div>' +
      '<div class="view-sub">Publish your first gig in 2 minutes — it goes live instantly.</div>' +
      '<div class="empty-state" style="padding:50px 20px;">' +
        '<i class="fas fa-rocket" style="color:var(--accent);"></i>' +
        '<h3 style="font-size:calc(18px * var(--font-scale, 1));margin-bottom:6px;">Launch your first gig</h3>' +
        '<p style="margin-bottom:18px;">Add cover photo, title, description, price and pick your service category.</p>' +
        '<button class="primary" style="width:auto;padding:13px 24px;" onclick="window.startGigDraft()"><i class="fas fa-plus"></i> Create My Gig</button>' +
      '</div></div>';
  }
  return '<div class="view-inner">' +
    '<div class="view-title"><i class="fas fa-store"></i>My Gig</div>' +
    '<div class="view-sub">' + (my.status === 'paused' ? 'Your gig is paused — customers cannot see or book it.' : my.status === 'suspended' ? 'Your gig was suspended by the DastyabPlus team. Please contact support.' : 'Your gig is live and visible to customers.') + '</div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">' +
      '<button class="primary" style="width:auto;padding:11px 18px;font-size:calc(13px * var(--font-scale, 1));" onclick="window.editGigDraft()"><i class="fas fa-pen"></i> Edit Gig</button>' +
      '<button class="secondary" style="width:auto;padding:11px 18px;font-size:calc(13px * var(--font-scale, 1));" onclick="window.openGig(' + my.id + ')"><i class="fas fa-eye"></i> View Public</button>' +
      (my.status === 'suspended' ? '' : '<button class="secondary" style="width:auto;padding:11px 18px;font-size:calc(13px * var(--font-scale, 1));" onclick="window.toggleGigPaused(\'' + (my.status === 'paused' ? 'available' : 'paused') + '\')"><i class="fas ' + (my.status === 'paused' ? 'fa-play' : 'fa-pause') + '"></i> ' + (my.status === 'paused' ? 'Resume gig' : 'Pause gig') + '</button>') +
    '</div>' +
    '<div style="max-width:320px;">' + gigCardProviderPreview(my) + '</div>' +
  '</div>';
}
window.toggleGigPaused = async function(status){
  try { await api.post('/services/status', { status }); await syncState(); showToast(status === 'paused' ? 'Gig paused — hidden from customers' : 'Gig is live again'); }
  catch(err){ return showToast(err.message || 'Could not change the gig', true); }
  navigate('mygig');
};
window.startGigDraft = function(){
  if (!canEditGig()) return;
  state.draft = makeEmptyDraft(state.session);
  navigate('gigeditor');
};
window.editGigDraft = function(){
  if (!isProvider()) return;
  const my = state.services.find(s => s.ownerId === state.session.id);
  if (!my) return;
  state.draft = draftFromService(my);
  navigate('gigeditor');
};

// The title is printed on the shop signboard, so it must be 5-22 characters (spaces at both ends are trimmed).
// Nothing is cut silently: a title that is too long is flagged and the provider shortens it.
const GIG_TITLE_MIN = 5, GIG_TITLE_MAX = 22;
function gigTitleProblem(raw){
  const len = String(raw || '').trim().length;
  if (len === 0) return 'Please enter a title for your gig (' + GIG_TITLE_MIN + '-' + GIG_TITLE_MAX + ' characters).';
  if (len < GIG_TITLE_MIN) return 'Title is too short - use at least ' + GIG_TITLE_MIN + ' characters.';
  if (len > GIG_TITLE_MAX) return 'Title is too long - use at most ' + GIG_TITLE_MAX + ' characters so it fits on your shop signboard.';
  return '';
}
window.updateTitleHint = function(){
  const el = $('geTitle'), hint = $('geTitleHint');
  if (!el || !hint) return;
  const len = el.value.trim().length, prob = gigTitleProblem(el.value);
  const count = '<span class="title-count ' + (len === 0 ? '' : prob ? 'bad' : 'ok') + '" id="geTitleCount">' + len + '/' + GIG_TITLE_MAX + '</span>';
  hint.innerHTML = count + ' ' + esc(len === 0 ? 'Give your gig a short, clear title - it appears on your shop signboard.' : (prob || 'Looks good - this is what customers see on your shop signboard.'));
  hint.className = 'field-hint' + (len === 0 ? '' : prob ? ' error-msg' : ' ok-msg');
  el.classList.toggle('error', len > 0 && !!prob);
  window.refreshGigPreview && window.refreshGigPreview();
};

// The editor's Live Preview is the real storefront card, fed with the draft.
function gigPreviewObj(d){
  const sess = state.session || {};
  return { id: 0, name: sess.name || 'You', skill: d.skill, city: d.city,
    title: (d.title || '').trim() || ShopGigCard.titleOf({ skill: d.skill || 'Your Service' }),
    thumbnail: d.thumbnail, img: d.img || sess.avatar || '', price: d.price || 0, rating: 0, jobs: 0, reviewCount: 0 };
}
let previewTimer;
window.refreshGigPreview = function(){
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    const el = $('gigPreviewShop');
    if (el && state.draft) el.innerHTML = ShopGigCard.render(gigPreviewObj(state.draft), { preview: true, label: 'Book Now' });
  }, 150);
};
function renderGigEditor(){
  if (!canEditGig()) return notForProviders();
  if (!state.draft){
    const key = state.session && state.session.id ? ('dp_draft_' + state.session.id) : null;
    const saved = key ? LS.get(key, null) : null;
    state.draft = saved || makeEmptyDraft(state.session);
    if (saved) showToast('Resumed your unsaved gig draft', 'info');
  }
  const d = state.draft;
  const my = state.services.find(s => s.ownerId === state.session.id);
  const isEdit = !!my;
  const skill = d.skill || 'service';
  const city = d.city || '';
  const suggestedPlaceholder = 'e.g. ' + ((skill && (skill + ' Pro').length <= GIG_TITLE_MAX) ? skill + ' Pro' : 'Home Service Pro');
  const thumb = resolveImg(d.thumbnail) || d.thumbnail;
  const avatar = resolveImg(d.img) || d.img;
  const citySelected = city || '';
  const isCustomCity = citySelected && !cityByName(citySelected);
  const cityOpts = buildCityOptions(citySelected, { allowAll: false, allowOther: true });
  return '<div class="view-inner">' +
    '<div class="gig-back" onclick="window.navigate(\'' + (isProvider() ? 'mygig' : 'becomeprovider') + '\')"><i class="fas fa-arrow-left"></i> Back</div>' +
    '<div class="view-title"><i class="fas fa-rocket"></i>' + (isEdit ? 'Edit Gig' : 'Create Your Gig') + '</div>' +
    '<div class="view-sub">Customers will see exactly this on your gig page.</div>' +
    '<div class="editor-grid">' +
      '<div>' +
        '<div class="editor-pane" style="margin-bottom:14px;">' +
          '<h3>Cover Photo</h3>' +
          '<div class="img-upload cover" onclick="this.querySelector(\'input\').click()">' +
            '<input type="file" accept="image/*" onchange="window.handleGigImage(event, \'thumbnail\')">' +
            (thumb ? '<img src="' + esc(thumb) + '">' : '') +
            (!thumb ? '<div class="ph"><i class="fas fa-image"></i><div>Click to upload cover<br><small>1600×900 · max 8MB</small></div></div>' : '') +
            '<div class="ov"><i class="fas fa-camera"></i> Change</div>' +
          '</div>' +
          '<h3 style="margin-top:18px;">Profile Photo (Round)</h3>' +
          '<div style="display:flex;gap:14px;align-items:center;">' +
            '<div class="img-upload profile" onclick="this.querySelector(\'input\').click()">' +
              '<input type="file" accept="image/*" onchange="window.handleGigImage(event, \'img\')">' +
              (avatar ? '<img src="' + esc(avatar) + '">' : '<div class="ph"><i class="fas fa-user"></i></div>') +
              '<div class="ov"><i class="fas fa-camera"></i></div>' +
            '</div>' +
            '<div class="helper" style="margin:0;">Your round profile photo shows next to your name on the gig card.</div>' +
          '</div>' +
        '</div>' +
        '<div class="editor-pane" style="margin-bottom:14px;">' +
          '<h3>Gig Details</h3>' +
          '<div class="auth-field"><input id="geTitle" placeholder="' + esc(suggestedPlaceholder) + '" value="' + esc(d.title) + '" oninput="window.setDraftField(\'title\', this.value);window.updateTitleHint()" onblur="this.value=this.value.trim();window.setDraftField(\'title\', this.value);window.updateTitleHint()" autocomplete="off"><label for="geTitle">Gig title</label><i class="fas fa-heading field-icon"></i></div>' +
          '<div class="field-hint" id="geTitleHint"></div>' +
          '<div class="service-picker"><div class="auth-field"><input id="geSkillSearch" placeholder=" " value="' + esc(d.skill) + '" autocomplete="off" oninput="window.searchGigServices()" onfocus="window.searchGigServices()"><label for="geSkillSearch">Service category</label><i class="fas fa-search field-icon"></i></div><div class="service-dropdown" id="geSkillDropdown"></div></div>' +
          '<div class="city-field">' +
            '<select id="geCitySelect" onchange="window.onGigCityChange(this.value)">' + cityOpts + '</select>' +
            '<input type="text" id="geCityCustom" class="city-custom" style="display:' + (isCustomCity ? 'block' : 'none') + ';" placeholder="Type your city name…" value="' + (isCustomCity ? esc(citySelected) : '') + '" oninput="window.onGigCityCustom(this.value)">' +
          '</div>' +
          '<div class="auth-field"><textarea id="geDesc" placeholder=" " style="min-height:130px;" oninput="window.setDraftField(\'description\', this.value)">' + esc(d.description) + '</textarea><label for="geDesc">Description</label><i class="fas fa-align-left field-icon"></i></div>' +
        '</div>' +
        '<div class="editor-pane">' +
          '<h3>Price</h3>' +
          '<div class="auth-field"><input id="gePrice" type="number" placeholder=" " min="100" value="' + d.price + '" oninput="window.setDraftField(\'price\', parseInt(this.value||0,10))"><label for="gePrice">Your price (Rs)</label><i class="fas fa-tag field-icon"></i></div>' +
          '<div class="helper">One simple price — no packages, no delivery time.</div>' +
        '</div>' +
      '</div>' +
      '<aside><div class="editor-pane" style="position:sticky;top:calc(var(--header-h) + 20px);">' +
        '<h3>Live Preview</h3>' +
        '<div id="gigPreviewShop">' + ShopGigCard.render(gigPreviewObj(d), { preview: true, label: 'Book Now' }) + '</div>' +
        '<div class="helper" style="margin-top:10px;">This is how your shop looks to customers: your title on the signboard and your cover photo in the window.</div>' +
        '<button class="primary" style="width:100%;padding:13px;margin-top:14px;" onclick="window.saveGigDraft()"><i class="fas fa-cloud-arrow-up"></i> ' + (isEdit ? 'Save Changes' : 'Publish Gig') + '</button>' +
      '</div></aside>' +
    '</div>' +
  '</div>';
}
window.handleGigImage = async function(e, field){
  if (!canEditGig()) return;
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const maxW = field === 'thumbnail' ? 1200 : 400;
  try {
    showToast('Uploading…', 'info');
    const dataUrl = await compressImage(file, maxW, 0.82);
    const res = await api.post('/upload', { image: dataUrl });
    state.draft[field] = res.url;
    if (state.session && state.session.id) LS.set('dp_draft_' + state.session.id, state.draft);
    $('mainContent').innerHTML = safeRender(renderGigEditor);
    window.updateTitleHint && window.updateTitleHint();
    showToast('Image uploaded');
  } catch(err){ showToast(err.message || 'Upload failed', true); }
};
window.saveGigDraft = async function(){
  if (!canEditGig()) return;
  const d = state.draft;
  if (!d.thumbnail) return showToast('Please upload a cover photo', true);
  if (!d.img) return showToast('Please upload a profile photo', true);
  const titleProblem = gigTitleProblem(d.title);
  if (titleProblem){ window.updateTitleHint(); const te = $('geTitle'); if (te){ te.classList.add('error'); te.focus(); } return showToast(titleProblem, true); }
  d.title = d.title.trim();
  if (!d.skill) return showToast('Please select a service category', true);
  if (!d.city || d.city.trim().length < 2) return showToast('Please select or type your city', true);
  if (!d.description || d.description.trim().length < 10) return showToast('Add a short description (min 10 chars)', true);
  if (!d.price || d.price < 100) return showToast('Price must be at least Rs 100', true);
  registerCustomCity(d.city.trim());
  try {
    const r = await api.post('/services/save', {
      skill: d.skill, city: d.city.trim(), title: d.title.trim(), description: d.description,
      thumbnail: d.thumbnail, img: d.img, price: d.price
    });
    if (window.DP_Supabase && r && r.id) {
      window.DP_Supabase.saveRow('services', {
        id: r.id, skill: d.skill, city: d.city.trim(), title: d.title.trim(), description: d.description, price: d.price, status: 'available'
      }).catch(() => {});
    }
    if (r && r.roleChanged) LS.set('dp_active_mode', 'provider');
    await syncState();   // when the role switched to provider this also rebuilds the menus
    showToast(r.roleChanged ? '🎉 You are now a Service Provider — your gig is live!' : (r.created ? '🎉 Your gig is live!' : 'Gig updated'));
    if (state.session && state.session.id) LS.remove('dp_draft_' + state.session.id);
    state.draft = null;
    navigate('mygig');
  } catch(err){ showToast(err.message || 'Could not save gig', true); }
};

function getMyJobs(){
  const mySvc = state.services.find(s => s.ownerId === state.session.id);
  if (!mySvc) return [];
  return state.bookings.filter(b => b.serviceId === mySvc.id);
}
function renderProviderHome(){
  if (!isProvider()) return notForProviders();
  const j = getMyJobs();
  const my = state.services.find(s => s.ownerId === state.session.id);
  const pending = j.filter(b => b.status === 'pending').length;
  const active  = j.filter(b => b.status === 'inprogress').length;
  const earnings = j.reduce((s,b) => s + (b.earned || 0), 0);
  return '<div class="view-inner">' +
    '<div class="view-title"><i class="fas fa-gauge-high"></i>Provider Dashboard</div>' +
    '<div class="view-sub">Welcome back, ' + esc(state.session.name) + '.</div>' +
    (state.onboarding && state.onboarding.complete === false ? '<div class="avail-row" style="background:linear-gradient(150deg,rgba(245,158,11,.14),rgba(245,158,11,.02));border-color:rgba(245,158,11,.45);">' +
      '<div><b>🪪 Complete your personal information</b><span>Add your CNIC and contact details so your profile is verified</span></div>' +
      '<button class="primary" style="width:auto;padding:10px 16px;font-size:calc(12.5px * var(--font-scale, 1));" onclick="window.navigate(\'providerinfo\')">Complete now</button></div>' : '') +
    (!my ? '<div class="avail-row" style="background:linear-gradient(150deg,rgba(99,102,241,.12),rgba(99,102,241,.02));border-color:rgba(129,140,248,.4);">' +
      '<div><b>🚀 You don\'t have a gig yet</b><span>Create one to start receiving bookings</span></div>' +
      '<button class="primary" style="width:auto;padding:10px 16px;font-size:calc(12.5px * var(--font-scale, 1));" onclick="window.startGigDraft()">Create Gig</button></div>' : '') +
    '<div class="stats-grid">' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-inbox"></i></div><h3>Pending</h3><div class="number">' + pending + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-play"></i></div><h3>Active</h3><div class="number">' + active + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-sack-dollar"></i></div><h3>Received</h3><div class="number">' + money(earnings) + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-star"></i></div><h3>Rating</h3><div class="number">' + ((my && my.rating) || 'New') + '</div></div>' +
    '</div></div>';
}
function renderProviderJobs(){
  if (!isProvider()) return notForProviders();
  const list = getMyJobs();
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-briefcase"></i>Job Requests</div>' +
    '<div class="view-sub">' + list.length + ' job' + (list.length === 1 ? '' : 's') + '</div>' +
    (list.length ? list.map(b =>
      '<div class="item ' + b.status + '">' +
        '<div class="item-row"><b>' + esc(b.skill) + ' — ' + esc(b.date) + '</b><span class="status ' + b.status + '">' + b.status + '</span></div>' +
        '<div class="item-meta"><i class="fas fa-user"></i> ' + esc(b.userName || 'Customer') + '</div>' +
        '<div class="item-meta"><i class="fas fa-location-dot"></i> ' + esc(b.address) + '</div>' +
        '<div class="item-price">' + money(b.total || b.price) + '</div>' +
        (b.status !== 'completed' && b.status !== 'cancelled' ?
          '<div class="item-actions">' +
            (b.status === 'pending' ? '<button class="success" onclick="window.advanceBooking(' + b.id + ')"><i class="fas fa-play"></i> Accept</button><button class="secondary" onclick="window.declineBooking(' + b.id + ')"><i class="fas fa-xmark"></i> Decline</button>' : '') +
            (b.status === 'inprogress' ? '<button class="success" style="background:var(--success,#22c55e);border-color:var(--success,#22c55e);width:auto;padding:9px 16px;min-height:auto;" onclick="window.markDelivered(' + b.id + ')"><i class="fas fa-box-open"></i> Mark Delivered</button>' : '') +
            (b.status === 'delivered' ? '<span style="display:inline-flex;align-items:center;gap:5px;padding:7px 12px;border-radius:8px;font-size:.82rem;background:rgba(99,102,241,.14);color:#818cf8;border:1px solid rgba(99,102,241,.3);"><i class="fas fa-clock"></i> Awaiting Approval</span>' : '') +
            '<button class="secondary" onclick="window.startChatWith(\'' + escJs(b.userId) + '\')"><i class="fas fa-comment"></i> Message</button>' +
          '</div>' : '') +
      '</div>').join('') : emptyState({
        icon: 'fa-briefcase',
        title: 'No job requests yet.',
        body: 'Make sure your gig is published and visible to customers.',
        cta: { label: 'View my gig', action: "window.navigate('mygig')" }
      })) +
  '</div>';
}
function renderProviderCalendar(){
  if (!isProvider()) return notForProviders();
  const today = new Date();
  const jobs = getMyJobs();
  const days = [];
  for (let i = 0; i < 7; i++){
    const d = new Date(today); d.setDate(today.getDate() - 1 + i);
    const iso = d.toISOString().slice(0,10);
    const count = jobs.filter(b => b.date === iso && b.status !== 'cancelled').length;
    days.push({ iso, isToday: iso === today.toISOString().slice(0,10), name: ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()], num: d.getDate(), count });
  }
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-calendar-days"></i>Schedule</div>' +
    '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px;margin:14px 0;">' + days.map(d =>
      '<div style="padding:9px 3px;text-align:center;border-radius:10px;border:1px solid ' + (d.count ? 'var(--accent)' : 'var(--glass-border)') + ';background:' + (d.count ? 'rgba(34,211,238,.10)' : 'var(--glass)') + ';font-size:calc(11px * var(--font-scale, 1));">' +
        '<div style="font-size:calc(9px * var(--font-scale, 1));text-transform:uppercase;color:var(--text-dim);">' + d.name + '</div>' +
        '<div style="font-weight:700;font-size:calc(13px * var(--font-scale, 1));margin:3px 0;">' + d.num + '</div>' +
        '<div style="font-size:calc(9px * var(--font-scale, 1));color:var(--accent);">' + (d.count ? d.count : '—') + '</div>' +
      '</div>').join('') + '</div>' +
    '<div class="section-head"><h3>Upcoming</h3></div>' +
    (jobs.filter(b => b.date >= today.toISOString().slice(0,10) && b.status !== 'cancelled').length
      ? jobs.filter(b => b.date >= today.toISOString().slice(0,10) && b.status !== 'cancelled').slice(0,10).map(b => '<div class="item ' + b.status + '"><div class="item-row"><b>' + esc(b.skill) + '</b><span class="item-price" style="margin:0;">' + money(b.total || b.price) + '</span></div><div class="item-meta">' + esc(b.date) + ' • ' + esc(b.address) + '</div></div>').join('')
      : '<div class="empty-state"><i class="fas fa-calendar"></i>No upcoming jobs.</div>') +
  '</div>';
}
function renderProviderEarnings(){
  if (!isProvider()) return notForProviders();
  const jobs = getMyJobs();
  const received = jobs.filter(b => b.earned > 0);
  const total = received.reduce((s,b) => s + b.earned, 0);
  const inEscrowAmt = jobs.filter(b => ['in_escrow','delivered','on_hold'].includes(b.paymentStatus)).reduce((s,b) => s + (b.total || b.price), 0);
  const upcoming = jobs.filter(b => b.status === 'pending' || b.status === 'inprogress').reduce((s,b) => s + (b.total || b.price), 0);
  return '<div class="view-inner" style="max-width:760px;">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">' +
      '<div class="view-title" style="margin:0;"><i class="fas fa-sack-dollar"></i>Earnings</div>' +
      '<button class="primary" style="width:auto;padding:9px 16px;min-height:auto;" onclick="window.navigate(\'wallet\')"><i class="fas fa-wallet"></i> Open Wallet & Withdraw</button>' +
    '</div>' +
    '<div class="view-sub">Track your released earnings, pending escrow funds, and completed jobs.</div>' +
    '<div class="stats-grid">' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-sack-dollar"></i></div><h3>Total Earned</h3><div class="number">' + money(total) + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-lock"></i></div><h3>Held in Escrow</h3><div class="number">' + money(inEscrowAmt) + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-circle-check"></i></div><h3>Completed</h3><div class="number">' + jobs.filter(b => b.status === 'completed').length + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-hourglass-half"></i></div><h3>Upcoming</h3><div class="number">' + money(upcoming) + '</div></div>' +
    '</div>' +
    '<div class="section-head"><h3>Payments received</h3></div>' +
    (received.length ? received.map(b =>
      '<div class="item ' + b.status + '">' +
        '<div class="item-row"><b>' + esc(b.userName) + ' — ' + esc(b.skill) + '</b><span class="item-price" style="margin:0;">' + money(b.earned) + '</span></div>' +
        '<div class="item-meta"><i class="fas fa-calendar"></i> ' + esc(b.date) + ' &nbsp;•&nbsp; ' + (b.status === 'cancelled' ? 'Cancellation fee' : 'Completed job') + '</div>' +
      '</div>').join('') : '<div class="empty-state"><i class="fas fa-sack-dollar"></i>No payments received yet. Completed jobs will appear here.</div>') +
  '</div>';
}
function renderProviderReviews(){
  if (!isProvider()) return notForProviders();
  const completed = getMyJobs().filter(b => b.status === 'completed');
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-star"></i>My Reviews</div>' +
    (completed.length ? completed.map(b => '<div class="item completed"><div class="item-row"><b>' + esc(b.skill) + '</b><span style="color:#ffc107;">★★★★★</span></div><div class="item-meta">' + esc(b.date) + '</div></div>').join('') : '<div class="empty-state"><i class="fas fa-star"></i>No reviews yet.</div>') +
  '</div>';
}

