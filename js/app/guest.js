'use strict';
/* GuestHome - what a visitor who is NOT signed in sees.

   Public:    the homepage, a small read-only list of popular gigs (GET /public/popular), and the login / signup pages.
   Private:   everything else (browse, booking, bookings, inbox, profile, dashboards ...). A visitor who asks for any of it is
              sent to the EXISTING login / signup pages with ?next=<what they wanted>; after signing in the app takes them
              straight back to it (see enterApp in session.js). The server enforces the same rule on every API route
              (require_user), so skipping this screen by typing a URL or calling the API gets nothing. */
const GuestHome = (function(){
  // "next" is only ever a view name or view/<id>; the auth pages turn it into  index.html#/<next>  (never a free-form URL).
  const NEXT_RE = /^[a-z]{2,20}(\/[A-Za-z0-9_-]{1,80})?$/;
  function cleanNext(n){ return typeof n === 'string' && NEXT_RE.test(n) ? n : ''; }

  function authUrl(page, next, cat){
    const q = [];
    if (cleanNext(next)) q.push('next=' + encodeURIComponent(next));
    if (cat && SERVICE_CATS[cat]) q.push('cat=' + encodeURIComponent(cat));
    return DP_ROOT + '/pages/' + page + '.html' + (q.length ? '?' + q.join('&') : '');
  }
  function requireAuth(next, cat){ location.href = authUrl('login', next, cat); }

  // category groups shown under the hero (names must match SERVICE_CATS; unknown ones are skipped)
  const GROUPS = [
    { label: 'Home Services', icon: 'fa-house-chimney', color: '#ef4444', cats: ['Plumbing', 'Electrical', 'Carpentry', 'Painting', 'AC Service', 'Handyman Services', 'Home Helpers'] },
    { label: 'Repair & Maintenance', icon: 'fa-wrench', color: '#64748b', cats: ['Repair & Maintenance', 'Appliance Repair', 'Laptop Repair', 'Mobile & Tablet Repair', 'Glass & Aluminium', 'Welding'] },
    { label: 'IT & Tech', icon: 'fa-laptop-code', color: '#4f46e5', cats: ['IT & Computer', 'Home Security', 'Print & Design', 'Solar & Energy'] },
    { label: 'Food & Cooking', icon: 'fa-bowl-food', color: '#16a34a', cats: ['Personal Chef', 'Catering'] },
    { label: 'Cleaning', icon: 'fa-spray-can-sparkles', color: '#0ea5e9', cats: ['Home Deep Clean', 'Waste Management'] },
    { label: 'Beauty & Wellness', icon: 'fa-spa', color: '#db2777', cats: ['Beauty & Salon', 'Home Salon', 'Health & Wellness', 'Home Fitness'] },
    { label: 'Automotive', icon: 'fa-car-side', color: '#dc2626', cats: ['Automotive', 'Driving & Transport'] }
  ];
  function groupCats(g){ return g.cats.filter(c => SERVICE_CATS[c]); }
  function moreCats(){
    const used = {}; GROUPS.forEach(g => g.cats.forEach(c => { used[c] = 1; }));
    return Object.keys(SERVICE_CATS).filter(c => !used[c]);
  }

  function catTile(label, icon, color, cats, i){
    return '<div class="lp-cat" data-i="' + i + '">' +
      '<button type="button" class="lp-cat-btn" aria-haspopup="true" aria-expanded="false" onclick="GuestHome.toggleCat(' + i + ', event)">' +
        '<span class="lp-cat-ic" style="--c:' + color + '"><i class="fas ' + icon + '" aria-hidden="true"></i></span>' +
        '<span class="lp-cat-tx">' + esc(label) + ' <i class="fas fa-chevron-down" aria-hidden="true"></i></span>' +
      '</button>' +
      '<div class="lp-cat-menu" role="menu">' + cats.map(c => '<button type="button" role="menuitem" onclick="GuestHome.pickCat(\'' + escJs(c) + '\')">' + esc(c) + '</button>').join('') + '</div>' +
    '</div>';
  }

  function landingHTML(popular, total){
    const tiles = GROUPS.map((g, i) => catTile(g.label, g.icon, g.color, groupCats(g), i)).join('') +
      catTile('More Categories', 'fa-grip', '#2563eb', moreCats(), GROUPS.length);
    const cards = popular === null ? ShopGigCard.skeleton(4) : popular.length ? ShopGigCard.renderList(popular)
      : '<div class="empty-state" style="grid-column:1/-1"><i class="fas fa-store"></i>Popular services will appear here as providers publish their gigs.</div>';
    return '<div class="lp">' +
      '<section class="lp-hero">' +
        '<div class="lp-hero-bg" aria-hidden="true"></div>' +
        '<div class="lp-hero-copy">' +
          '<h1>Find Local Services <span>Near You</span></h1>' +
          '<p>Trusted Professionals. Affordable Prices.</p>' +
          '<button type="button" class="primary lp-cta" onclick="GuestHome.explore()">Explore Services <i class="fas fa-arrow-right"></i></button>' +
        '</div>' +
        '<div class="lp-tagline" aria-hidden="true">Any Service.<br>Any Time!<svg viewBox="0 0 160 14" preserveAspectRatio="none"><path d="M2 10 C 40 2, 110 2, 158 9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></div>' +
      '</section>' +
      '<section class="lp-cats" aria-label="Service categories">' + tiles + '</section>' +
      '<section class="lp-popular" id="lpPopular">' +
        '<div class="lp-head"><h2>Popular Local Services</h2><button type="button" class="lp-viewall" onclick="GuestHome.viewAll()">View All <i class="fas fa-arrow-right"></i></button></div>' +
        '<div class="gig-grid lp-grid" id="lpGrid">' + cards + '</div>' +
      '</section>' +
      '<section class="lp-how" aria-label="How it works">' +
        '<h2>How DastyabPlus works</h2>' +
        '<div class="lp-steps">' +
          '<div class="lp-step"><span><i class="fas fa-magnifying-glass"></i></span><h3>Find a professional</h3><p>Browse ' + (total ? total + '+ ' : '') + 'local providers by service and city, and compare ratings and prices.</p></div>' +
          '<div class="lp-step"><span><i class="fas fa-calendar-check"></i></span><h3>Book in seconds</h3><p>Pick a date, add your address and confirm. Urgent jobs get priority dispatch.</p></div>' +
          '<div class="lp-step"><span><i class="fas fa-circle-check"></i></span><h3>Get it done</h3><p>Chat with your provider, track the job and leave a review when it is finished.</p></div>' +
        '</div>' +
      '</section>' +
      '<section class="lp-join">' +
        '<div><h2>Are you a professional?</h2><p>List your service on DastyabPlus and get booked by customers near you.</p></div>' +
        '<div class="lp-join-btns"><button type="button" class="lp-join-a" onclick="GuestHome.become()"><i class="fas fa-store"></i> Become a Service Provider</button>' +
        '<a class="lp-join-b" href="' + authUrl('signup') + '">Join Free</a></div>' +
      '</section>' +
      '<footer class="lp-foot"><span>&copy; ' + new Date().getFullYear() + ' DastyabPlus.pk</span><span><a href="' + authUrl('login') + '">Log in</a> &middot; <a href="' + authUrl('signup') + '">Join Free</a></span></footer>' +
    '</div>';
  }

  // The header keeps every existing button; protected ones simply lead to the login page.
  function buildChrome(){
    const nav = ROLE_CONFIG.user.nav || [];
    $('headerNav').innerHTML = nav.map(it =>
      '<div class="bn-item' + (it.view === 'home' ? ' active' : '') + '" data-view="' + it.view + '" onclick="window.navigate(\'' + it.view + '\')"><i class="fas ' + it.icon + '"></i><span>' + it.label + '</span></div>').join('');
    $('userName').textContent = 'Welcome, visitor';
    $('userRole').textContent = 'LOG IN TO BOOK';
    const av = $('drawerAvatar'); if (av) av.src = PLACEHOLDER_IMG;
    const items = (ROLE_CONFIG.user.drawer || []).filter(i => i.view !== '__logout');
    $('drawerNav').innerHTML =
      '<button onclick="location.href=\'' + authUrl('login') + '\'"><i class="fas fa-right-to-bracket"></i>Log in</button>' +
      '<button onclick="location.href=\'' + authUrl('signup') + '\'"><i class="fas fa-user-plus"></i>Join Free</button>' +
      items.map(it => '<button onclick="window.navigate(\'' + it.view + '\')"><i class="fas ' + it.icon + '"></i>' + it.label + '</button>').join('');
    const b = $('becomeProviderBtn'); if (b) b.style.display = '';
    document.body.classList.add('is-guest', 'has-cta');
    if (window.DastyabChatbot && typeof window.DastyabChatbot.ensureMounted === 'function') window.DastyabChatbot.ensureMounted();
  }

  // Visitors cannot use the signed-in handlers: each one becomes "log in first, then come back here".
  function installGuards(){
    window.navigate = function(view){
      window.closeDrawer && window.closeDrawer();
      if (view === 'home'){ window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      requireAuth(cleanNext(view) || 'home');
    };
    window.openGig = id => requireAuth('gig/' + (parseInt(id, 10) || 0));
    window.openBooking = id => requireAuth('book/' + (parseInt(id, 10) || 0));
    window.toggleFav = id => requireAuth('gig/' + (parseInt(id, 10) || 0));
    window.openCommandPalette = () => requireAuth('home');
    window.toggleNotifications = () => requireAuth('inbox');
  }

  async function enter(){
    // a direct link to something private (index.html#/bookings, #/gig/12, #/book/12 ...) is treated like clicking it
    const h = location.hash.replace(/^#\/?/, '').split('?')[0];
    if (h && h !== 'home'){ location.replace(authUrl('login', cleanNext(h) || 'home')); return; }
    state.session = null;
    installGuards();
    buildChrome();
    $('app').style.display = 'block';
    $('mainContent').innerHTML = landingHTML(null, 0);   // shops appear as skeletons while the popular list loads
    reveal();
    let popular = [], total = 0;
    try { const d = await api.get('/public/popular'); popular = d.services || []; total = d.total || 0; } catch(e){ /* the homepage still works without the teaser */ }
    state.services = popular;
    const grid = $('lpGrid'); if (grid) grid.innerHTML = popular.length ? ShopGigCard.renderList(popular) : '<div class="empty-state" style="grid-column:1/-1"><i class="fas fa-store"></i>Popular services will appear here as providers publish their gigs.</div>';
    const tot = $('lpTotal'); if (tot) tot.textContent = total ? total + '+ ' : '';
    document.addEventListener('click', e => { if (!e.target.closest('.lp-cat')) closeCats(); });
  }

  // sections fade/rise in as they scroll into view (skipped for reduced motion or without IntersectionObserver)
  function reveal(){
    if (!('IntersectionObserver' in window) || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
    document.querySelectorAll('.lp-cats,.lp-head,.lp-how h2,.lp-step,.lp-join,.lp-foot').forEach((el, i) => {
      el.classList.add('lp-rv');
      if (el.classList.contains('lp-step')) el.style.transitionDelay = ((i % 3) * 90) + 'ms';
      io.observe(el);
    });
  }

  function closeCats(){ document.querySelectorAll('.lp-cat.open').forEach(c => { c.classList.remove('open'); c.querySelector('.lp-cat-btn').setAttribute('aria-expanded', 'false'); }); }
  function toggleCat(i, ev){
    if (ev) ev.stopPropagation();
    const tile = document.querySelector('.lp-cat[data-i="' + i + '"]'); if (!tile) return;
    const wasOpen = tile.classList.contains('open');
    closeCats();
    if (!wasOpen){ tile.classList.add('open'); tile.querySelector('.lp-cat-btn').setAttribute('aria-expanded', 'true'); }
  }

  return {
    enter, cleanNext, authUrl, requireAuth, toggleCat, groupCats, moreCats, landingHTML,
    pickCat: c => requireAuth('home', c),
    viewAll: () => requireAuth('home'),
    become: () => requireAuth('becomeprovider'),
    explore: () => { const el = $('lpPopular'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  };
})();
window.GuestHome = GuestHome;
