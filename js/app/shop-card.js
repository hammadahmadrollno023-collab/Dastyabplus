'use strict';
/* ShopGigCard - turns a gig (service) object into a photographic shop storefront card.

   The building itself is a real photographic render (img/shops/shop-<colour>.webp, 12 awning colours). Only two parts are live
   and sit exactly on it: the banner in the shop opening and the signboard. Everything comes from the gig object the API
   already returns, so every existing gig and every gig published tomorrow becomes a shop without any configuration:
     gig.title              -> raised 3D letters on the signboard
     gig.thumbnail          -> the provider's uploaded cover photo, installed as the big advertising banner in the shop opening
     gig.skill              -> service category -> the colour of the awning and signboard
     gig.img, gig.name      -> seller photo and name
     gig.price              -> "From Rs ..."
     gig.rating, reviewCount (or reviews[]) -> star rating and review count
     gig.city               -> location
     gig.verified           -> verification badge (shown only when the API says so)

   Reusable pieces (each returns an HTML string):
     ThreeDSignboard  - signboard plate with raised, reflective 3D letters (the gig title)
     GigBanner        - the uploaded gig image fitted into the shop opening (skeleton while loading, themed fallback if missing)
     ShopLighting     - warm lantern / lamp glow used at dusk (Dark mode)
     ThreeDStorefront - the whole shop: photo + banner + signboard + lighting
     ShopInfoPanel    - seller, rating, price, location, favourite / share / Book Now
   Public API:  ShopGigCard.render(gig, { preview, label })  /  ShopGigCard.renderList(gigs)  /  ShopGigCard.skeleton(n)
   Look & motion: css/shop.css (the geometry of each photo - where the banner and sign sit - is defined there). */
const ShopGigCard = (function(){
  // category -> colour theme 0..11 (the awning / signboard colour, see css/shop.css and img/shops)
  const CAT = {
    'Plumbing': 0, 'Electrical': 8, 'Carpentry': 4, 'Painting': 6, 'AC Service': 9, 'Home Deep Clean': 3, 'Appliance Repair': 10, 'Laptop Repair': 1,
    'Mobile & Tablet Repair': 7, 'Home Helpers': 5, 'Handyman Services': 4, 'Security Services': 10, 'Delivery & Errands': 11, 'Diagnostic at Home': 5,
    'Home Fitness': 1, 'Repair & Maintenance': 0, 'Tutoring & Coaching': 7, 'Pet Services': 11, 'Wedding Services': 6, 'Religious & Funeral': 2,
    'Education & School': 7, 'Automotive': 1, 'Beauty & Salon': 6, 'Home Salon': 3, 'IT & Computer': 0, 'Photography': 10, 'Event Services': 8,
    'Home Security': 10, 'Solar & Energy': 8, 'Construction': 4, 'Glass & Aluminium': 9, 'Welding': 4, 'Tailoring': 6, 'Catering': 2, 'Personal Chef': 2,
    'Pet Care': 11, 'Shop Fitout': 5, 'Print & Design': 3, 'Health & Wellness': 5, 'Fitness & Sports': 1, 'Legal & Documentation': 7, 'Waste Management': 11,
    'Language Services': 9, 'Home Nursing': 5, 'Religious Services': 2, 'Rentals': 8, 'Astrology & Wellness': 3, 'Driving & Transport': 10,
    'Office Services': 0, 'Financial Services': 8, 'Special Skills': 3
  };
  const THEME_COUNT = 12;
  const TITLE_MAX = 22;
  let skillToCat = null;   // lower-cased service name -> category, built once from SERVICE_DB (js/shared/data.js)

  function hash(str){ let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return Math.abs(h); }

  function categoryOf(skill){
    if (!skill) return '';
    const key = String(skill).trim().toLowerCase();
    if (!skillToCat){
      skillToCat = Object.create(null);
      try { SERVICE_DB.forEach(s => { const k = s.name.toLowerCase(); if (!(k in skillToCat)) skillToCat[k] = s.cat; }); } catch(e){ /* data.js missing: fall back to hashing */ }
      Object.keys(CAT).forEach(c => { skillToCat[c.toLowerCase()] = c; });
    }
    return skillToCat[key] || '';
  }
  // colour theme for a gig, from its service category (custom services get a stable colour from their name)
  function styleFor(skill){
    const t = CAT[categoryOf(skill)];
    return { theme: t !== undefined ? t : hash(String(skill || '')) % THEME_COUNT };
  }
  // Letter size class by title length. New titles are 5-22 characters (one line); older, longer titles
  // wrap onto 2-3 smaller lines instead of being cut - the full title is always kept.
  function titleSize(len){ return len <= 8 ? 1 : len <= 12 ? 2 : len <= 16 ? 3 : len <= 19 ? 4 : len <= 22 ? 5 : len <= 40 ? 6 : 7; }
  function fmtCount(n){
    n = Math.max(0, Math.floor(Number(n) || 0));
    if (n < 1000) return String(n);
    return (n < 10000 ? (Math.floor(n / 100) / 10).toFixed(1).replace(/\.0$/, '') : String(Math.floor(n / 1000))) + 'k';
  }
  function reviewCountOf(s){
    const n = Number(s.reviewCount);
    return Number.isFinite(n) && n >= 0 ? n : (Array.isArray(s.reviews) ? s.reviews.length : 0);
  }
  // The uploaded cover photo, or '' when the gig has none (the shop then shows a themed placeholder).
  function bannerSrc(s){
    if (!s.thumbnail || typeof s.thumbnail !== 'string') return '';
    const src = resolveImg(s.thumbnail);
    return src === PLACEHOLDER_IMG ? '' : src;
  }
  // a gig without a title (old data) falls back to its service name, kept short enough for the sign
  function titleOf(s){
    const t = typeof s.title === 'string' ? s.title.trim() : '';
    if (t) return t;
    const k = String(s.skill || 'Service').trim();
    if (k.length <= TITLE_MAX) return k;
    const cut = k.slice(0, TITLE_MAX + 1), sp = cut.lastIndexOf(' ');
    return (sp > 8 ? cut.slice(0, sp) : k.slice(0, TITLE_MAX)).trim();
  }

  /* ---------------------------------------------------------------- behaviour helpers (declared first: render() uses `io`) */
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  const fine = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)');

  // Every title is guaranteed to fit its board: if the real font renders wider than expected, the letters shrink a little.
  function fit(card){
    const t = card.querySelector('.shop-sign-tx'), st = t && t.firstElementChild;
    if (!st || t.classList.contains('ts6') || t.classList.contains('ts7')) return;
    const over = st.offsetWidth - t.clientWidth;
    if (over > 0) t.style.fontSize = Math.max(parseFloat(getComputedStyle(t).fontSize) * (t.clientWidth / st.offsetWidth) * .96, 8) + 'px';
  }
  function fitIn(root){ (root || document).querySelectorAll('.shop-card:not(.sk)').forEach(fit); }

  // shops fade/rise in as they scroll into view; one observer for all of them
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => {
    es.forEach(e => { if (e.isIntersecting){ io.unobserve(e.target); fit(e.target); e.target.classList.add('in'); } });
  }, { rootMargin: '0px 0px -4% 0px', threshold: .05 }) : null;

  /* ---------------------------------------------------------------- pieces */
  // up to 22 characters: one line, letters as large as the board allows for that length (about 0.57em per character)
  const signFont = n => n > TITLE_MAX ? '' : ' style="font-size:' + Math.min(8.2, 112 / Math.max(n, 1)).toFixed(2) + 'cqw"';
  function ThreeDSignboard(title){
    return '<div class="shop-sign" title="' + esc(title) + '">' +
      '<span class="shop-sign-tx ts' + titleSize(title.length) + '"' + signFont(title.length) + '><span class="st">' + esc(title) + '</span></span>' +
    '</div>';
  }
  function GigBanner(src, s){
    return '<div class="shop-win' + (src ? '' : ' no-img') + '">' +
      (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" data-fallback="1" onload="this.parentNode.classList.add(\'loaded\')">'
           : '<span class="shop-win-ph">' + esc(s.skill || 'Local service') + '</span>') + '</div>';
  }
  const ShopLighting = () => '<div class="shop-glow" aria-hidden="true"></div>';

  function ThreeDStorefront(s, opts, title, src){
    const badge = s.jobs > 150 ? '<span class="shop-flag">Top Rated</span>' : (s.jobs < 100 ? '<span class="shop-flag new">New</span>' : '');
    const aria = (title + ' - ' + (s.name || '') + (s.skill ? ', ' + s.skill : '') + (s.city ? ' in ' + s.city : '')).replace(/"/g, '');
    const attrs = opts.preview ? '' : ' tabindex="0" role="link" aria-label="' + esc(aria) + '" onclick="ShopGigCard.open(this,' + s.id + ')"' +
      ' onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();ShopGigCard.open(this,' + s.id + ')}"';
    return '<div class="shop"' + attrs + '><div class="shop-bg"></div>' + GigBanner(src, s) + ThreeDSignboard(title) + ShopLighting() + badge + '</div>';
  }

  function ShopInfoPanel(s, opts){
    const avatar = resolveImg(s.img) || s.img || PLACEHOLDER_IMG;
    const rating = Number(s.rating) || 0;
    const rc = reviewCountOf(s);
    const fav = !opts.preview && state.favorites.includes(s.id);
    const open = opts.preview ? '' : ' onclick="window.openGig(' + s.id + ')"';
    return '<div class="shop-info">' +
      '<div class="shop-meta"' + open + '>' +
        '<img class="shop-av" src="' + esc(avatar) + '" alt="" loading="lazy" decoding="async">' +
        '<div class="shop-who">' +
          '<div class="shop-name"><b>' + esc(s.name) + '</b>' + (s.verified ? '<i class="fas fa-circle-check shop-verified" title="Verified" aria-label="Verified"></i>' : '') + '</div>' +
          '<div class="shop-rate"><i class="fas fa-star" aria-hidden="true"></i>' + (rating ? '<b>' + rating.toFixed(1) + '</b><span>(' + fmtCount(rc) + ')</span>' : '<b>New</b>') + '</div>' +
        '</div>' +
        '<div class="shop-price"><span>From</span><b>' + money(s.price) + '</b></div>' +
      '</div>' +
      '<div class="shop-loc"><i class="fas fa-location-dot" aria-hidden="true"></i><span>' + esc(s.city || 'Pakistan') + '</span></div>' +
      '<div class="shop-line">' + esc(s.skill || '') + '</div>' +
      '<div class="shop-actions">' + (opts.preview
        ? '<button type="button" class="secondary shop-book" disabled>' + esc(opts.label || 'Your gig preview') + '</button>'
        : '<button type="button" class="secondary shop-fav' + (fav ? ' active' : '') + '" aria-pressed="' + fav + '" aria-label="' + (fav ? 'Remove from favorites' : 'Add to favorites') + '" onclick="window.toggleFav(' + s.id + ')"><i class="fas fa-heart"></i></button>' +
          '<button type="button" class="secondary shop-share" aria-label="Share this provider" onclick="window.shareProvider(' + s.id + ')"><i class="fas fa-share-nodes"></i></button>' +
          '<button type="button" class="primary shop-book" onclick="window.openBooking(' + s.id + ')"><i class="fas fa-calendar-check"></i> Book Now</button>') +
      '</div>' +
    '</div>';
  }

  function render(s, opts){
    opts = opts || {};
    const st = styleFor(s.skill), title = titleOf(s), src = bannerSrc(s);
    return '<article class="shop-card shop-t' + st.theme + (opts.preview ? ' is-preview' : (io ? ' rv' : '')) + '">' +
      ThreeDStorefront(s, opts, title, src) + ShopInfoPanel(s, opts) + '</article>';
  }

  /* renderList(gigs) -> HTML for a grid of shops.
     Big lists (1500+ gigs) are rendered in slices: the first slice is returned immediately so the page appears at once,
     and the rest is appended to the same grid in the background. A newer render (search, filter, other view) cancels the old one. */
  const FIRST_SLICE = 36, SLICE = 60;
  let job = 0;
  function later(fn){ return window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 120 }) : setTimeout(fn, 16); }
  function renderList(list){
    const mine = ++job;
    if (list.length <= FIRST_SLICE + 12) return list.map(s => render(s)).join('');
    let next = FIRST_SLICE;
    function pump(){
      const grid = document.querySelector('#mainContent .gig-grid');
      const head = grid && grid.firstElementChild;
      if (!head || head.getAttribute('data-job') !== String(mine)) return;   // the grid was replaced: stop
      let html = '';
      for (let end = Math.min(next + SLICE, list.length); next < end; next++) html += render(list[next]);
      grid.insertAdjacentHTML('beforeend', html);
      if (next < list.length) later(pump);
    }
    setTimeout(pump, 0);
    return list.slice(0, FIRST_SLICE).map(s => render(s)).join('').replace('<article ', '<article data-job="' + mine + '" ');
  }

  // placeholder shops while data loads
  function skeleton(n){
    let h = '';
    for (let i = 0; i < n; i++) h += '<article class="shop-card sk" aria-hidden="true"><div class="sk-shop"></div><div class="shop-info"><div class="sk-row"><i class="sk-av"></i><div class="sk-col"><i class="sk-l w60"></i><i class="sk-l w40"></i></div><i class="sk-l w25"></i></div><i class="sk-l w30"></i><i class="sk-btn"></i></div></article>';
    return h;
  }

  /* ---------------------------------------------------------------- interaction */
  // clicking a shop: a short "step inside" motion, then the gig page opens
  function open(el, id){
    const card = el && el.closest ? el.closest('.shop-card') : null;
    if (!card || (calm && calm.matches)) return window.openGig(id);
    card.classList.add('entering');
    setTimeout(() => { card.classList.remove('entering'); window.openGig(id); }, 170);
  }

  function watch(node){
    if (node.nodeType !== 1) return;
    const cards = node.matches && node.matches('.shop-card') ? [node] : [];
    if (node.querySelectorAll) node.querySelectorAll('.shop-card').forEach(c => cards.push(c));
    cards.forEach(c => {
      if (c.classList.contains('is-preview')) requestAnimationFrame(() => fit(c));
      else if (io && c.classList.contains('rv') && !c.classList.contains('in')) io.observe(c);
    });
  }
  if (document.body) new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(watch))).observe(document.body, { childList: true, subtree: true });

  /* A cover photo that fails to load (deleted file, bad URL) shows the themed placeholder instead of the tiny avatar picture
     the site-wide image fallback would otherwise use. */
  document.addEventListener('error', e => {
    const t = e.target;
    if (!t || t.tagName !== 'IMG' || !t.closest) return;
    const win = t.closest('.shop-win');
    if (!win) return;
    win.classList.add('no-img');
    t.remove();
  }, true);

  /* Cursor-follow tilt: one delegated listener for every shop (no per-card handlers). */
  let raf = 0, tiltEl = null, lx = 0, ly = 0;
  function tiltReset(){ if (tiltEl){ tiltEl.style.removeProperty('--rx'); tiltEl.style.removeProperty('--ry'); tiltEl = null; } }
  document.addEventListener('pointermove', e => {
    if (!fine || !fine.matches || (calm && calm.matches) || e.pointerType !== 'mouse') return;
    const shop = e.target && e.target.closest ? e.target.closest('.shop') : null;
    if (!shop){ tiltReset(); return; }
    if (tiltEl && tiltEl !== shop) tiltReset();
    tiltEl = shop; lx = e.clientX; ly = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!tiltEl) return;
      const r = tiltEl.getBoundingClientRect();
      tiltEl.style.setProperty('--ry', (((lx - r.left) / r.width - 0.5) * 7).toFixed(2) + 'deg');
      tiltEl.style.setProperty('--rx', ((0.5 - (ly - r.top) / r.height) * 5).toFixed(2) + 'deg');
    });
  }, { passive: true });
  document.addEventListener('pointerout', e => { if (tiltEl && !(e.relatedTarget && tiltEl.contains(e.relatedTarget))) tiltReset(); });

  return { render, renderList, skeleton, open, fitIn, styleFor, categoryOf, titleSize, fmtCount, reviewCountOf, titleOf, bannerSrc,
    ThreeDSignboard, GigBanner, ShopLighting, ThreeDStorefront, ShopInfoPanel, TITLE_MAX };
})();
window.ShopGigCard = ShopGigCard;
