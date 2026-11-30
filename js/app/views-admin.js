'use strict';
function renderAdminHome(){
  if (!isAdmin()) return notForProviders();
  const totalRevenue = state.bookings.reduce((s,b) => s + (b.paid || 0), 0);
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-gauge-high"></i>Platform Overview</div>' +
    '<div class="stats-grid">' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-id-card"></i></div><h3>Providers</h3><div class="number">' + getAllAccounts().filter(a => a.role === 'provider').length + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-store"></i></div><h3>Live Gigs</h3><div class="number">' + state.services.length + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-calendar-check"></i></div><h3>Bookings</h3><div class="number">' + state.bookings.length + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-sack-dollar"></i></div><h3>Revenue</h3><div class="number">' + money(totalRevenue) + '</div></div>' +
    '</div></div>';
}
function renderAdminProviders(){
  if (!isAdmin()) return notForProviders();
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-store"></i>All Providers</div>' +
    '<div class="view-sub">' + state.services.length + ' live gig' + (state.services.length === 1 ? '' : 's') + '.</div>' +
    '<div class="table-wrap"><table class="data-table"><thead><tr><th>Provider</th><th>Service</th><th>City</th><th>Price</th><th>Rating</th></tr></thead><tbody>' +
    state.services.map(s => {
      const av = resolveImg(s.img) || s.img;
      return '<tr><td><img src="' + esc(av) + '">' + esc(s.name) + '</td><td style="color:var(--text-dim);">' + esc(s.skill) + '</td><td style="color:var(--text-dim);">' + esc(s.city) + '</td><td>' + money(s.price) + '</td><td style="color:#ffc107;">★ ' + (s.rating || 'new') + '</td></tr>';
    }).join('') + '</tbody></table></div></div>';
}
function renderAdminBookings(){
  if (!isAdmin()) return notForProviders();
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-calendar-check"></i>All Bookings</div>' +
    (state.bookings.length ? state.bookings.map(b => '<div class="item ' + b.status + '"><div class="item-row"><b>#' + String(b.id).slice(-6) + ' — ' + esc(b.name) + '</b><span class="status ' + b.status + '">' + b.status + '</span></div><div class="item-meta">' + esc(b.skill) + ' • ' + esc(b.date) + '</div><div class="item-price">' + money(b.total || b.price) + '</div></div>').join('') : '<div class="empty-state">No bookings.</div>') +
  '</div>';
}
function renderAdminTransactions(){
  if (!isAdmin()) return notForProviders();
  const total = state.bookings.filter(b => b.status !== 'cancelled').reduce((s,b) => s + (b.total || b.price), 0);
  const settled = state.bookings.reduce((s,b) => s + (b.paid || 0), 0);
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-money-bill-transfer"></i>Transactions</div>' +
    '<div class="stats-grid">' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-sack-dollar"></i></div><h3>Booked value</h3><div class="number">' + money(total) + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-circle-check"></i></div><h3>Paid / received</h3><div class="number">' + money(settled) + '</div></div>' +
    '</div></div>';
}
function renderAdminDashboard(){
  if (!isAdmin()) return notForProviders();
  const total = state.bookings.reduce((s,b) => s + (b.paid || 0), 0);
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-chart-line"></i>Analytics</div>' +
    '<div class="stats-grid">' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-calendar-check"></i></div><h3>Bookings</h3><div class="number">' + state.bookings.length + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-sack-dollar"></i></div><h3>Revenue</h3><div class="number">' + money(total) + '</div></div>' +
    '</div></div>';
}


/* ---- Provider Personal Details: a VIEW-ONLY register of every provider's Section A. Customers' data is never part of it. ---- */
const PD = { seq: 0, list: null, error: '', q: '' };
function pdImgUrl(p, side){ return DP_ROOT + '/api/index.php?r=/provider/cnic&pid=' + encodeURIComponent(p.id) + '&side=' + side + '&v=' + (p.updatedAt || 0); }
function renderAdminProviderDetails(){
  if (!isAdmin()) return notForProviders();
  PD.list = null; PD.error = ''; PD.q = '';
  const token = ++PD.seq;
  api.get('/admin/providers').then(r => {
    if (token !== PD.seq || state.currentView !== 'providerdetails') return;
    PD.list = r.providers || []; pdPaint();
  }).catch(err => {
    if (token !== PD.seq || state.currentView !== 'providerdetails') return;
    PD.error = err.message || 'Could not load providers.'; pdPaint();
  });
  return '<div class="view-inner pd-wrap"><div class="view-title"><i class="fas fa-id-card"></i>Provider Personal Details</div>' +
    '<div class="view-sub">View only — every provider\'s contact details, CNIC and experience. Nothing here can be edited.</div>' +
    '<div class="pd-bar"><div class="pd-search"><i class="fas fa-magnifying-glass"></i><input id="pdSearch" type="search" placeholder="Search name, mobile, CNIC, service, city…" aria-label="Search providers" oninput="window.pdSearch(this.value)"></div><div class="pd-count" id="pdCount"></div></div>' +
    '<div id="pdBody"><div class="po-card po-loading" role="status"><i class="fas fa-spinner fa-spin"></i> Loading providers…</div></div></div>';
}
window.pdSuspend = async function(id, suspend){
  if (!window.confirm(suspend ? 'Suspend this provider? Their gig is hidden and they are signed out.' : 'Restore this provider and their gig?')) return;
  try {
    await api.post('/admin/provider/status', { id, suspend });
    const r = await api.get('/admin/providers'); PD.list = r.providers || []; pdPaint(true);
    showToast(suspend ? 'Provider suspended' : 'Provider restored');
  } catch(err){ showToast(err.message || 'Could not update the provider', true); }
};
window.pdSearch = function(v){ PD.q = String(v || ''); pdPaint(true); };
function pdPaint(keepFocus){
  const body = $('pdBody'), count = $('pdCount');
  if (!body) return;
  if (PD.error){ body.innerHTML = '<div class="po-card po-loading"><i class="fas fa-triangle-exclamation"></i> ' + esc(PD.error) + '</div>'; if (count) count.textContent = ''; return; }
  if (!PD.list) return;
  const q = PD.q.trim().toLowerCase();
  const list = !q ? PD.list : PD.list.filter(p => [p.fullName, p.username, p.mobile, p.mobile2, p.cnic, p.skill, p.city].join(' ').toLowerCase().indexOf(q) !== -1);
  if (count) count.textContent = list.length + ' of ' + PD.list.length + ' provider' + (PD.list.length === 1 ? '' : 's');
  body.innerHTML = list.length ? '<div class="pd-list">' + list.map(pdCard).join('') + '</div>'
    : '<div class="empty-state"><i class="fas fa-id-card"></i>' + (PD.list.length ? 'No provider matches your search.' : 'No providers have joined yet.') + '</div>';
}
function pdCard(p){
  const av = resolveImg(p.avatar) || p.avatar || PLACEHOLDER_IMG;
  const submitted = !!(p.fullName && p.cnic);
  const years = p.experienceYears == null ? '—' : (p.experienceYears === 0 ? 'Less than 1 year' : p.experienceYears >= 30 ? '30+ years' : p.experienceYears + (p.experienceYears === 1 ? ' year' : ' years'));
  const joined = p.joinedAt ? new Date(p.joinedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
  const cell = (k, v, cls) => '<div' + (cls ? ' class="' + cls + '"' : '') + '><dt>' + k + '</dt><dd>' + (v ? esc(v) : '<span class="pd-none">—</span>') + '</dd></div>';
  const shot = (side, has, title) => has
    ? '<button type="button" class="pd-shot" onclick="window.openImage(\'' + escJs(pdImgUrl(p, side)) + '\',\'' + escJs((p.fullName || p.username) + ' — ' + title) + '\')" aria-label="Open ' + title + '"><img loading="lazy" src="' + esc(pdImgUrl(p, side)) + '" alt="' + title + '"><span>' + title + '</span></button>'
    : '<div class="pd-shot missing"><i class="fas fa-image"></i><span>' + title + ' not uploaded</span></div>';
  return '<article class="pd-card">' +
    '<header class="pd-head"><img class="pd-av" src="' + esc(av) + '" alt=""><div class="pd-who"><div class="pd-name">' + esc(p.fullName || p.username) + '</div>' +
      '<div class="pd-sub">@' + esc(p.username) + (p.skill ? ' · ' + esc(p.skill) : '') + (p.city ? ' · ' + esc(p.city) : '') + '</div></div>' +
      '<span class="pd-badge ' + (p.suspended ? 'warn' : submitted ? 'ok' : 'warn') + '">' + (p.suspended ? 'Suspended' : submitted ? 'Details on file' : 'Not submitted') + '</span></header>' +
    '<dl class="pd-grid">' +
      cell('Full name', p.fullName) + cell('CNIC', p.cnic) +
      cell('Primary mobile', p.mobile) + cell('Secondary mobile', p.mobile2) +
      cell('Experience', years === '—' ? '' : years) + cell('Joined', joined) +
      cell('About their experience', p.experienceNote, 'wide') +
    '</dl>' +
    '<div class="pd-shots">' + shot('front', p.hasFront, 'CNIC front') + shot('back', p.hasBack, 'CNIC back') + '</div>' +
    '<div class="item-actions" style="margin-top:12px;"><button class="' + (p.suspended ? 'success' : 'secondary') + '" onclick="window.pdSuspend(\'' + escJs(p.id) + '\',' + (p.suspended ? 'false' : 'true') + ')"><i class="fas ' + (p.suspended ? 'fa-rotate-left' : 'fa-ban') + '"></i> ' + (p.suspended ? 'Restore provider' : 'Suspend provider') + '</button></div>' +
  '</article>';
}
