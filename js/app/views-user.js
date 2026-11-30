'use strict';
/* ============ HOME (customer) ============ */
// Gig cards are 3D shop storefronts - see js/app/shop-card.js (markup) and css/shop.css (look).
function gigCardHTML(s){ return ShopGigCard.render(s); }
function gigCardProviderPreview(s){ return ShopGigCard.render(s, { preview: true }); }

window.openFilters = () => { if (!isUser()) return; $('filterModal').classList.add('show'); };
window.setMinRating = (r, el) => {
  if (!isUser()) return;
  state.filters.minRating = r;
  document.querySelectorAll('#ratingChips .chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
};
window.applyFilters = () => {
  if (!isUser()) return;
  state.filters.maxPrice = parseInt($('priceRange').value, 10);
  window.closeModal('filterModal');
  $('mainContent').innerHTML = safeRender(renderUserHome);
  showToast('Filters applied', 'info');
};
window.resetFilters = () => {
  if (!isUser()) return;
  state.filters = { maxPrice: 100000, minRating: 0, city: 'all' };
  $('priceRange').value = 100000; $('priceLabel').textContent = 'Rs 100000';
  document.querySelectorAll('#ratingChips .chip').forEach(c => c.classList.remove('active'));
  showToast('Filters reset');
  navigate('home');
};

function computeHomeList(){
  const q = state.searchQ.toLowerCase();
  let list = state.services.slice();
  // A gig's skill is a service name ("Pipe Repair"); the chips are categories ("Plumbing"). Match either.
  if (state.currentCategory !== 'all') list = list.filter(s => s.skill === state.currentCategory || ShopGigCard.categoryOf(s.skill) === state.currentCategory);
  if (state.filters.city && state.filters.city !== 'all') list = list.filter(s => (s.city||'').toLowerCase().includes(state.filters.city.toLowerCase()));
  if (q) list = list.filter(s =>
    (s.name||'').toLowerCase().includes(q) ||
    (s.skill||'').toLowerCase().includes(q) ||
    (s.city||'').toLowerCase().includes(q) ||
    (s.title||'').toLowerCase().includes(q)
  );
  list = list.filter(s => (s.price || 0) <= state.filters.maxPrice && (s.rating || 0) >= state.filters.minRating);
  const sort = state._sort || 'rating';
  if (sort === 'priceLow')  list.sort((a,b) => a.price - b.price);
  if (sort === 'priceHigh') list.sort((a,b) => b.price - a.price);
  if (sort === 'rating')    list.sort((a,b) => (b.rating||0) - (a.rating||0));
  if (sort === 'name')      list.sort((a,b) => a.name.localeCompare(b.name));
  return list;
}

function maybeAutoDetectCity(){
  if (!navigator.geolocation) return;
  if (!isUser()) return;
  if (LS.get('dp_geo_asked', false)) return;
  if (state.filters.city && state.filters.city !== 'all') return;
  LS.set('dp_geo_asked', true);
  navigator.geolocation.getCurrentPosition(
    pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude;
      let best = null, bestD = Infinity;
      PAK_CITIES.forEach(c => {
        if (c.lat == null) return;
        const d = Math.pow(c.lat - lat, 2) + Math.pow(c.lng - lng, 2);
        if (d < bestD){ bestD = d; best = c; }
      });
      if (best && bestD < 4){
        state.filters.city = best.n;
        if (state.currentView === 'home'){
          $('mainContent').innerHTML = safeRender(renderUserHome);
        }
        showToast('Showing pros near ' + best.n, 'info');
      }
    },
    () => {},
    { timeout: 6000, maximumAge: 10 * 60 * 1000, enableHighAccuracy: false }
  );
}

function renderUserHome(){
  if (!isUser()) return notForProviders();
  const list = computeHomeList();
  const sort = state._sort || 'rating';
  const chipCats = ['all','Plumbing','Electrical','Laptop Repair','Mobile & Tablet Repair','AC Service','Home Deep Clean','Home Helpers','Handyman Services','Beauty & Salon'];
  const activeFilters = (state.filters.maxPrice < 100000 ? 1 : 0) + (state.filters.minRating > 0 ? 1 : 0);
  const citySelected = state.filters.city && state.filters.city !== 'all' ? state.filters.city : '';
  const isCustomCity = citySelected && !cityByName(citySelected);
  const cityOpts = buildCityOptions(citySelected, { allowAll: true, allowOther: true });
  const cityLabel = state.filters.city && state.filters.city !== 'all' ? ' · in ' + esc(state.filters.city) : '';
  return '<div class="view-inner">' +
    '<div class="view-title"><i class="fas fa-house"></i>Browse Services</div>' +
    '<div class="view-sub">' + state.services.length + ' providers · ' + PAK_CITIES.length + ' cities · 2000+ services</div>' +
    '<div class="search">' +
      '<input id="searchInput" placeholder="Search service or city…" value="' + esc(state.searchQ) + '" oninput="window.debouncedSearch(this.value)">' +
      '<div class="search-actions">' +
        '<button class="secondary" onclick="window.openFilters()"><i class="fas fa-sliders"></i> Filters' + (activeFilters ? ' (' + activeFilters + ')' : '') + '</button>' +
        '<button class="primary" onclick="window.saveSearch()"><i class="fas fa-magnifying-glass"></i> Search</button>' +
      '</div>' +
    '</div>' +
    '<div class="search-tools">' +
      '<div class="chips">' + chipCats.map(c => '<div class="chip ' + (state.currentCategory === c ? 'active' : '') + '" onclick="window.filterCat(\'' + c + '\')">' + (c === 'all' ? 'All' : c) + '</div>').join('') + '</div>' +
    '</div>' +
    '<div class="select-filters" style="margin-bottom:16px;">' +
      '<select class="sort-select" style="min-width:180px;" onchange="window.onBrowseCityChange(this.value)">' + cityOpts + '</select>' +
      '<select class="sort-select" onchange="window.setSort(this.value)">' +
        '<option value="rating"' + (sort==='rating'?' selected':'') + '>Top rated</option>' +
        '<option value="priceLow"' + (sort==='priceLow'?' selected':'') + '>Price: low ? high</option>' +
        '<option value="priceHigh"' + (sort==='priceHigh'?' selected':'') + '>Price: high ? low</option>' +
        '<option value="name"' + (sort==='name'?' selected':'') + '>Name A–Z</option>' +
      '</select>' +
      '<input type="text" id="browseCityCustom" class="city-custom" style="display:' + (isCustomCity ? 'block' : 'none') + ';flex:1;min-width:160px;margin:0;" placeholder="Type city name…" value="' + (isCustomCity ? esc(citySelected) : '') + '" oninput="window.onBrowseCityCustom(this.value)">' +
    '</div>' +
    '<div class="section-head"><h3 class="results-count">' +
      (state.currentCategory === 'all' ? 'All Services' : state.currentCategory) +
      ' (' + list.length + ')' + cityLabel +
    '</h3></div>' +
    '<div class="gig-grid">' + (list.length ? ShopGigCard.renderList(list) : emptyState({
      icon: 'fa-magnifying-glass',
      title: 'No providers match your filters.',
      body: 'Try widening your price range or clearing the city filter.',
      cta: { label: 'Reset filters', action: 'window.resetFilters()' }
    })) + '</div>' +
  '</div>';
}
let searchTimer;
window.debouncedSearch = v => {
  if (!isUser()) return;
  state.searchQ = v;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const grid = document.querySelector('#mainContent .gig-grid');
    const countEl = document.querySelector('#mainContent .results-count');
    if (!grid){ $('mainContent').innerHTML = safeRender(renderUserHome); return; }
    const list = computeHomeList();
    grid.innerHTML = list.length ? ShopGigCard.renderList(list) : '<div class="empty-state"><i class="fas fa-magnifying-glass"></i>No providers match.</div>';
    if (countEl){
      const cityLabel = state.filters.city && state.filters.city !== 'all' ? ' · in ' + state.filters.city : '';
      countEl.textContent = (state.currentCategory === 'all' ? 'All Services' : state.currentCategory) + ' (' + list.length + ')' + cityLabel;
    }
  }, 240);
};
window.saveSearch = () => { if (!isUser()) return; $('mainContent').innerHTML = safeRender(renderUserHome); showToast('Search applied', 'info'); };
window.filterCat = c => { if (!isUser()) return; state.currentCategory = c; $('mainContent').innerHTML = safeRender(renderUserHome); };

window.openGig = function(id, opts){
  opts = opts || {};
  const s = state.services.find(x => x.id === id);
  if (!s){ showToast('Provider not found', true); return; }
  const isOwn = !!(state.session && state.session.id === s.ownerId);
  if (!isUser() && !isAdmin() && !isOwn){
    showToast('Only customers can browse providers.', true);
    try { history.replaceState(null, '', location.pathname + '#/home'); } catch(e) {}
    if (state.currentView !== 'home') navigate('home', { skipHash: true });
    return;
  }
  if (state._mapInstance){ try { state._mapInstance.remove(); } catch(e){} state._mapInstance = null; }
  if (isUser()){
    state.recentlyViewed = [id, ...state.recentlyViewed.filter(x => x !== id)].slice(0, 8);
    save.recent();
  }
  state._gigId = id;
  state.currentView = 'gig';
  $('mainContent').innerHTML = safeRender(() => renderGigDetail(s));
  document.querySelectorAll('.bn-item').forEach(b => b.classList.remove('active'));
  window.scrollTo({ top:0, behavior:'smooth' });
  if (!opts.skipHash && isUser()){
    _hashLock = true;
    const target = '#/gig/' + gigSlug(s);
    if (location.hash !== target) location.hash = target;
    setTimeout(() => { _hashLock = false; }, 0);
  }
};
function renderGigDetail(s){
  const isOwnGig = !!(state.session && state.session.id === s.ownerId);
  const showBooking = isUser() && !isOwnGig;
  const reviews = s.reviews || [];
  const thumb = resolveImg(s.thumbnail) || s.thumbnail;
  const avatar = resolveImg(s.img) || s.img;
  const title = s.title && s.title.trim() ? s.title : (s.skill + ' service' + (s.city ? ' in ' + s.city : ''));
  return '<div class="view-inner">' +
    '<div class="gig-back" onclick="window.navigate(\'home\')"><i class="fas fa-arrow-left"></i> Back</div>' +
    '<div class="gig-detail">' +
      '<div>' +
        '<div class="gig-hero"><img src="' + esc(thumb) + '" alt=""></div>' +
        '<div class="gig-section"><h3>' + esc(title) + '</h3>' +
          '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">' +
            '<div class="gig-rating" style="margin:0;"><i class="fas fa-star"></i><b>' + (s.rating||'New') + '</b><span>(' + (s.jobs||0) + ' reviews)</span></div>' +
            '<span style="color:var(--text-dim);font-size:calc(12px * var(--font-scale, 1));"><i class="fas fa-location-dot"></i> ' + esc(s.city) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="gig-section"><h3>About</h3><div class="gig-desc">' + esc(s.description || (s.skill + ' service by ' + s.name + '.')) + '</div></div>' +
        trustSignalsHTML(s) +
        '<div class="gig-seller-card"><div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">' +
          '<img src="' + esc(avatar) + '">' +
          '<div style="flex:1;min-width:0;"><div style="font-weight:600;font-size:calc(14px * var(--font-scale, 1));">' + esc(s.name) + '</div><div style="font-size:calc(11.5px * var(--font-scale, 1));color:var(--text-dim);margin-top:2px;">' + esc(s.skill) + ' · ' + esc(s.city) + '</div></div>' +
          (showBooking ? '<button class="secondary" style="width:auto;padding:9px 14px;font-size:calc(12px * var(--font-scale, 1));min-height:auto;" onclick="window.startChatWith(\'' + escJs(s.ownerId) + '\')"><i class="fas fa-comment"></i> Message</button>' : '') +
          (isOwnGig ? '<button class="secondary" style="width:auto;padding:9px 14px;font-size:calc(12px * var(--font-scale, 1));min-height:auto;" onclick="window.shareProvider(' + s.id + ')"><i class="fas fa-share-nodes"></i> Share</button>' : '') +
        '</div></div>' +
        '<div class="gig-section"><h3>Reviews (' + reviews.length + ')</h3>' +
          (reviews.length ? '<div class="gig-reviews">' + reviews.map(r => {
            const rv = resolveImg(r.avatar) || r.avatar || PLACEHOLDER_IMG;
            return '<div class="gig-review"><div style="display:flex;align-items:center;gap:10px;"><img src="' + esc(rv) + '"><div><div style="font-size:calc(12.5px * var(--font-scale, 1));font-weight:600;">' + esc(r.name) + '</div><div style="font-size:calc(10.5px * var(--font-scale, 1));color:var(--text-dim);">' + esc(r.date) + '</div></div></div>' +
            '<div class="stars">' + '?'.repeat(r.stars) + '?'.repeat(5 - r.stars) + '</div><p>' + esc(r.text) + '</p></div>';
          }).join('') + '</div>' : '<div class="empty-state" style="padding:20px;"><i class="fas fa-star"></i>No reviews yet.</div>') +
        '</div>' +
      '</div>' +
      '<aside class="gig-sidebar"><div class="gig-pkg">' +
        '<div class="gig-pkg-price"><span class="lbl">' + (isOwnGig ? 'Your price' : 'Price') + '</span><span class="amt">' + money(s.price) + '</span></div>' +
        '<div class="gig-pkg-desc">' + esc(s.description ? s.description.split('\n')[0] : 'Professional service from a verified provider.') + '</div>' +
        (showBooking
          ? '<button class="primary" style="width:100%;padding:14px;font-size:calc(13.5px * var(--font-scale, 1));" onclick="window.openBooking(' + s.id + ')"><i class="fas fa-calendar-plus"></i> Book Now</button>' +
            '<button class="secondary" style="width:100%;padding:11px;font-size:calc(12.5px * var(--font-scale, 1));margin-top:8px;" onclick="window.shareProvider(' + s.id + ')"><i class="fab fa-whatsapp" style="color:#25d366;"></i> Share this provider</button>'
          : isOwnGig
            ? '<div style="font-size:calc(11.5px * var(--font-scale, 1));color:var(--text-dim);padding:10px 12px;border-radius:10px;border:1px dashed var(--glass-border);text-align:center;margin-top:4px;">' +
                '<i class="fas fa-eye" style="color:var(--accent);"></i> This is how customers see your gig.' +
              '</div>' +
              '<button class="secondary" style="width:100%;padding:11px;font-size:calc(12.5px * var(--font-scale, 1));margin-top:8px;" onclick="window.shareProvider(' + s.id + ')"><i class="fab fa-whatsapp" style="color:#25d366;"></i> Share your gig</button>'
            : '') +
      '</div></aside>' +
    '</div>' +
  '</div>';
}

function renderUserBookings(){
  if (!isUser()) return notForProviders();
  const list = state.bookings.filter(b => b.userId === state.session.id);
  return '<div class="view-inner">' +
    '<div class="view-title"><i class="fas fa-calendar-check"></i>My Bookings</div>' +
    '<div class="view-sub">' + list.length + ' booking' + (list.length === 1 ? '' : 's') + '</div>' +
    (list.length ? list.map(b =>
      '<div class="item ' + b.status + '">' +
        '<div class="item-row"><b>' + esc(b.name) + ' — ' + esc(b.skill) + '</b><span class="status ' + b.status + '">' + b.status + '</span></div>' +
        '<div class="item-meta"><i class="fas fa-calendar"></i> ' + esc(b.date) + ' &nbsp;•&nbsp; <i class="fas fa-location-dot"></i> ' + esc(b.address) + '</div>' +
        '<div class="item-price">' + money(b.total || b.price) + '</div>' +
        (b.status === 'cancelled' ? '<div class="item-meta"><i class="fas fa-circle-info"></i> ' + (b.refundAmount > 0 ? 'Not charged: ' + money(b.refundAmount) : '') + (b.refundAmount > 0 && b.paid > 0 ? ' &nbsp;•&nbsp; ' : '') + (b.paid > 0 ? 'Cancellation fee: ' + money(b.paid) : '') + '</div>' : '') +
        '<div class="item-actions">' +
          (b.status === 'pending' && (!b.paymentStatus || b.paymentStatus === 'pending_payment' || b.paymentStatus === 'failed') ? '<button class="primary" onclick="window._payNav={bookingId:' + b.id + '};navigate(\'payment\')"><i class="fas fa-lock"></i> ' + (b.paymentStatus === 'failed' ? 'Retry Payment' : 'Pay Now') + '</button>' : '') +
          (b.paymentStatus && !['pending_payment','failed','unpaid'].includes(b.paymentStatus) ? '<button class="secondary" style="width:auto;padding:9px 14px;min-height:auto;" onclick="window.viewEscrow(' + b.id + ')"><i class="fas fa-shield-alt"></i> View Escrow</button>' : '') +
          (b.status === 'inprogress' && !b.paymentStatus ? '<button class="primary" onclick="window.advanceBooking(' + b.id + ')"><i class="fas fa-check"></i> Complete</button>' : '') +
          '<button class="secondary" onclick="window.startChatWith(\'' + escJs(b.ownerId) + '\')"><i class="fas fa-comment"></i> Message</button>' +
          (b.status === 'pending' || b.status === 'inprogress' ? '<button class="danger" onclick="window.openCancel(' + b.id + ')"><i class="fas fa-xmark"></i> Cancel</button>' : '') +
          (b.status === 'completed' && !b.reviewed ? '<button class="success" onclick="window.openReview(' + b.serviceId + ')"><i class="fas fa-star"></i> Review</button>' : '') +
        '</div>' +
      '</div>').join('') : emptyState({
        icon: 'fa-calendar-plus',
        title: 'Your first booking is one tap away.',
        body: 'Browse verified pros in your city and book in seconds.',
        cta: { label: 'Browse services', action: "window.navigate('home')" }
      })) +
  '</div>';
}
function renderUserFavorites(){
  if (!isUser()) return notForProviders();
  const list = state.services.filter(s => state.favorites.includes(s.id));
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-heart"></i>Favorites</div>' +
    '<div class="view-sub">' + list.length + ' saved pro' + (list.length === 1 ? '' : 's') + '</div>' +
    (list.length ? '<div class="gig-grid">' + ShopGigCard.renderList(list) + '</div>' : emptyState({
      icon: 'fa-heart',
      title: 'No favorites yet.',
      body: 'Tap the heart on any provider to save them here for quick rebooking.',
      cta: { label: 'Find pros', action: "window.navigate('home')" }
    })) + '</div>';
}
function renderUserPayments(){
  if (!isUser()) return notForProviders();
  const my = state.bookings.filter(b => b.userId === state.session.id);
  const inEscrow  = my.filter(b => ['in_escrow','delivered','on_hold','refund_pending'].includes(b.paymentStatus));
  const released  = my.filter(b => b.paymentStatus === 'released');
  const refunded  = my.filter(b => b.paymentStatus === 'refunded');
  const totalPaid = my.filter(b => ['in_escrow','delivered','on_hold','released','refund_pending','refunded'].includes(b.paymentStatus)).reduce((s,b) => s + (b.total||0), 0);
  const inEscrowAmt = inEscrow.reduce((s,b) => s + (b.total||0), 0);

  setTimeout(() => {
    api.get('/payment/history').then(r => {
      const box = document.getElementById('userPayHistoryList');
      if (!box || !r || !Array.isArray(r.payments)) return;
      const byBid = {};
      r.payments.forEach(p => { byBid[p.bookingId] = p; });
      if (!my.length) return;
      box.innerHTML = my.map(b => {
        const p = byBid[b.id] || {};
        const ps = p.status || b.paymentStatus || '';
        const canPay = b.status === 'pending' && (!ps || ps === 'pending_payment' || ps === 'failed');
        const hasEscrow = ['in_escrow','delivered','on_hold','released','refund_pending','refunded'].includes(ps);
        const canRefund = ['in_escrow','delivered','on_hold'].includes(ps);
        const canReceipt = ['in_escrow','delivered','on_hold','released','refund_pending','refunded'].includes(ps);
        return '<div class="item ' + b.status + '" style="margin-bottom:12px;">' +
          '<div class="item-row"><b>#' + b.id + ' — ' + esc(b.skill) + '</b>' +
            '<span class="item-price" style="margin:0;">' + money(b.total) + '</span></div>' +
          '<div class="item-meta"><i class="fas fa-user"></i> ' + esc(b.name) + ' &nbsp;•&nbsp; <i class="fas fa-calendar"></i> ' + esc(b.date) + '</div>' +
          '<div class="item-meta" style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
            (window.escrowBadge ? window.escrowBadge(ps || 'pending_payment') : esc(ps || 'Pending')) +
            (p.transactionId ? '<span>TXN: <b>' + esc(p.transactionId) + '</b></span>' : '') +
            (p.method ? '<span>• ' + esc(window.payMethodLabel ? window.payMethodLabel(p.method) : p.method) + (p.maskedAccount ? ' (' + esc(p.maskedAccount) + ')' : '') + '</span>' : '') +
            (p.paidAt ? '<span>• ' + new Date(p.paidAt * 1000).toLocaleDateString('en-PK') + '</span>' : '') +
          '</div>' +
          (ps === 'failed' && p.failureReason ? '<div class="item-meta" style="color:var(--danger);margin-top:4px;"><i class="fas fa-circle-xmark"></i> ' + esc(p.failureReason) + '</div>' : '') +
          '<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">' +
            (canPay ? '<button class="primary" style="padding:6px 14px;min-height:auto;font-size:.85rem;" onclick="window.navigate(\'payment\',{bookingId:' + b.id + '})"><i class="fas fa-lock"></i> ' + (ps === 'failed' ? 'Retry Payment' : 'Pay Now') + '</button>' : '') +
            (hasEscrow ? '<button class="secondary" style="padding:6px 14px;min-height:auto;font-size:.85rem;" onclick="window.viewEscrow(' + b.id + ')"><i class="fas fa-shield-alt"></i> Escrow</button>' : '') +
            (canReceipt ? '<button class="secondary" style="padding:6px 14px;min-height:auto;font-size:.85rem;" onclick="window.openPaymentReceipt(' + b.id + ')"><i class="fas fa-receipt"></i> Receipt</button>' : '') +
            (ps === 'delivered' ? '<button class="success" style="padding:6px 14px;min-height:auto;font-size:.85rem;" onclick="window.approveDelivery(' + b.id + ')"><i class="fas fa-thumbs-up"></i> Approve & Release</button>' : '') +
            (canRefund ? '<button class="secondary" style="padding:6px 14px;min-height:auto;font-size:.85rem;" onclick="window.requestRefund(' + b.id + ')"><i class="fas fa-undo"></i> Request Refund</button>' : '') +
            (ps === 'delivered' ? '<button style="padding:6px 14px;min-height:auto;font-size:.85rem;background:transparent;border:1px solid var(--danger);color:var(--danger);" onclick="window.openDisputeModal(' + b.id + ')"><i class="fas fa-flag"></i> Dispute</button>' : '') +
          '</div>' +
        '</div>';
      }).join('');
    }).catch(() => {});
  }, 0);

  return '<div class="view-inner" style="max-width:780px;">' +
    '<div class="view-title"><i class="fas fa-shield-alt"></i>My Payments & Escrow</div>' +
    '<div class="view-sub">All payments are secured in escrow. Funds are only released to your provider after you approve the work.</div>' +
    '<div class="stats-grid">' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-receipt"></i></div><h3>Total Paid</h3><div class="number">' + money(totalPaid) + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-lock"></i></div><h3>Held in Escrow</h3><div class="number">' + money(inEscrowAmt) + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-check-circle"></i></div><h3>Released</h3><div class="number">' + released.length + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-undo"></i></div><h3>Refunded</h3><div class="number">' + refunded.length + '</div></div>' +
    '</div>' +
    '<div class="section-head"><h3>Payment & Escrow History</h3></div>' +
    '<div id="userPayHistoryList">' +
    (my.length ? '<div class="empty-state"><i class="fas fa-spinner fa-spin"></i> Loading payment history…</div>' : '<div class="empty-state"><i class="fas fa-receipt"></i>No bookings yet.</div>') +
    '</div>' +
  '</div>';
}
window.viewEscrow = function(bookingId) {
  const b = (state.bookings||[]).find(x => x.id === bookingId);
  if (!b) return;
  api.get('/payment/status?bookingId=' + bookingId).then(ep => {
    b._escrow = ep;
    $('mainContent').innerHTML = safeRender(() => renderEscrowStatus(b));
  }).catch(err => showToast(err.message || 'Could not load escrow status', true));
};
window.navigate_payment = function(params) {
  const b = (state.bookings||[]).find(x => x.id === params?.bookingId);
  if (!b) { navigate('bookings'); return; }
  $('mainContent').innerHTML = safeRender(() => renderPaymentGateway(b));
  if (window.selectPayMethod) window.selectPayMethod('jazzcash');
};
function renderUserReferral(){
  if (!isUser()) return notForProviders();
  return '<div class="view-inner" style="max-width:640px;">' +
    '<div class="view-title"><i class="fas fa-gift"></i>Invite Friends</div>' +
    '<div class="view-sub">Share your referral code with friends.</div>' +
    '<div style="padding:16px;border-radius:14px;border:1px dashed var(--accent);background:rgba(34,211,238,.06);display:flex;align-items:center;gap:12px;flex-wrap:wrap;">' +
      '<div style="font-family:\'Space Grotesk\';font-size:var(--fs-xl);font-weight:700;color:var(--accent);letter-spacing:2px;flex:1;min-width:150px;">' + esc(state.session.referral) + '</div>' +
      '<button class="primary" onclick="navigator.clipboard.writeText(\'' + escJs(state.session.referral) + '\').then(()=>window.showToast(\'Copied\'))" style="width:auto;padding:10px 14px;min-height:auto;"><i class="fas fa-copy"></i> Copy</button>' +
    '</div></div>';
}
function renderUserDashboard(){
  if (!isUser()) return notForProviders();
  const my = state.bookings.filter(b => b.userId === state.session.id);
  const spent = my.reduce((s,b) => s + (b.paid || 0), 0);
  return '<div class="view-inner"><div class="view-title"><i class="fas fa-chart-line"></i>My Dashboard</div>' +
    '<div class="stats-grid">' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-calendar-check"></i></div><h3>Bookings</h3><div class="number">' + my.length + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-receipt"></i></div><h3>Spent</h3><div class="number">' + money(spent) + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-circle-check"></i></div><h3>Completed</h3><div class="number">' + my.filter(b => b.status === 'completed').length + '</div></div>' +
      '<div class="stat-card"><div class="stat-icon"><i class="fas fa-heart"></i></div><h3>Favorites</h3><div class="number">' + state.favorites.length + '</div></div>' +
    '</div></div>';
}


