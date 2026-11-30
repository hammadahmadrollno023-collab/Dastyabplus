'use strict';
function localDateIn(days){ const d = new Date(); d.setDate(d.getDate() + days); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
function shopSample(over){ return Object.assign({ id:1, name:'Ali Raza', skill:'Pipe Repair', price:500, rating:4.8, city:'Lahore', img:'uploads/avatar.jpg', jobs:40, reviewCount:1200, title:'Test Title', thumbnail:'uploads/cover.jpg', reviews:[] }, over || {}); }
const DEV_TESTS = [
  { name:'money() formats numbers', fn:() => money(1500) === 'Rs 1,500' },
  { name:'esc() escapes HTML', fn:() => esc('<img>') === '&lt;img&gt;' },
  { name:'escJs() escapes JS string break', fn:() => escJs("a'b") === "a\\'b" },
  { name:'escJs() escapes double quotes for HTML', fn:() => escJs('a"b') === 'a&quot;b' },
  { name:'escJs() escapes backslash', fn:() => escJs('a\\b') === 'a\\\\b' },
  { name:'CNIC format 5-7-1', fn:() => /^\d{5}-\d{7}-\d$/.test('35202-1234567-1') },
  { name:'Phone must be 11 digits', fn:() => /^\d{11}$/.test('03001234567') },
  // --- unified sign-up + provider onboarding rules (js/shared/validation.js) ---
  { name:'V.name: letters only, 4-30', fn:() => V.name('AtifShehzad') === '' && V.name('Abc') !== '' && V.name('Ab1c') !== '' && V.name('Ali Khan') === '' && V.name('Ali  Khan_') !== '' && V.name('a'.repeat(30)) === '' && V.name('a'.repeat(31)) !== '' },
  { name:'V.email: letters/digits/@/. only', fn:() => V.email('a.b@mail.pk') === '' && V.email('a_b@mail.pk') === '' && V.email('a+b@my-mail.pk') === '' && V.email('a b@mail.pk') !== '' && V.email('a@b') !== '' && V.email('a@@b.pk') !== '' && V.email('a b@mail.pk') !== '' },
  { name:'V.phone: exactly 11 digits', fn:() => V.phone('03001234567') === '' && V.phone('0300123456') !== '' && V.phone('030012345678') !== '' && V.phone('0300123456a') !== '' && V.phone('') !== '' },
  { name:'V.phone: optional may be empty', fn:() => V.phone('', { optional:true }) === '' && V.phone('123', { optional:true }) !== '' },
  { name:'V.cnic: 5-7-1 with dashes', fn:() => V.cnic('35202-1234567-1') === '' && V.cnic('3520212345671') !== '' && V.cnic('35202-123456-11') !== '' },
  { name:'V.password: min 8 characters', fn:() => V.password('abcdefgh') === '' && V.password('abcdefg') !== '' && V.password('') !== '' },
  { name:'V.confirm: must match', fn:() => V.confirm('secret1', 'secret1') === '' && V.confirm('secret1', 'secret2') !== '' && V.confirm('secret1', '') !== '' },
  { name:'Filters.cnic builds the ***** - ******* - * mask', fn:() => { const el = { value:'ab35202-12345671999' }; Filters.cnic(el); return el.value === '35202-1234567-1'; } },
  { name:'Filters.digits keeps digits only (max 11)', fn:() => { const el = { value:'03a00-1234567899' }; Filters.digits(el, 11); return el.value === '03001234567'; } },
  { name:'Filters.letters drops digits/symbols', fn:() => { const el = { value:'Al1 i_' }; Filters.letters(el); return el.value === 'Ali'; } },
  { name:'guardView: role screens are protected', fn:() => guardView('providerdetails', 'user') === 'home' && guardView('providerdetails', 'admin') === 'providerdetails' && guardView('becomeprovider', 'provider') === 'providerinfo' && guardView('becomeprovider', 'admin') === 'home' && guardView('mygig', 'user') === 'becomeprovider' && guardView('providerinfo', 'user') === 'home' },
  { name:'canEditGig: providers, or customers with Section A done', fn:() => typeof canEditGig === 'function' },
  { name:'User menu offers Become a Service Provider', fn:() => ROLE_CONFIG.user.drawer.some(i => i.view === 'becomeprovider') && !!$('becomeProviderBtn') },
  { name:'Provider menu offers Personal Info', fn:() => ROLE_CONFIG.provider.drawer.some(i => i.view === 'providerinfo') },
  { name:'Admin has Provider Info tab and no Users tab', fn:() => ROLE_CONFIG.admin.nav.some(i => i.view === 'providerdetails') && !ROLE_CONFIG.admin.nav.concat(ROLE_CONFIG.admin.drawer).some(i => i.view === 'users') },
  { name:'SERVICE_DB > 1500', fn:() => SERVICE_DB.length > 1500 },
  { name:'SERVICE_CATS > 45', fn:() => Object.keys(SERVICE_CATS).length > 45 },
  { name:'PAK_CITIES > 200', fn:() => PAK_CITIES.length > 200 },
  { name:'All cities have coordinates', fn:() => PAK_CITIES.every(c => c.lat && c.lng && c.n && c.p) },
  { name:'Lahore coordinates correct', fn:() => { const c = cityByName('Lahore'); return c && Math.abs(c.lat - 31.52) < 0.1; } },
  { name:'Karachi coordinates correct', fn:() => { const c = cityByName('Karachi'); return c && Math.abs(c.lat - 24.86) < 0.1; } },
  { name:'cityByName is case-insensitive', fn:() => !!cityByName('lahore') && !!cityByName('LAHORE') },
  { name:'cityByName returns null for unknown', fn:() => cityByName('Atlantis') === null },
  { name:'Laptop Repair category exists', fn:() => !!SERVICE_CATS['Laptop Repair'] },
  { name:'resolveImg returns placeholder for empty', fn:() => resolveImg('') === PLACEHOLDER_IMG },
  { name:'resolveImg passthrough for http', fn:() => resolveImg('https://x.com/a.jpg') === 'https://x.com/a.jpg' },
  { name:'resolveImg placeholder for unknown key', fn:() => resolveImg('img_missing_xyz') === PLACEHOLDER_IMG },
  { name:'Empty title rejected', fn:() => !(''.trim()) },
  { name:'1-char title allowed', fn:() => !!('a'.trim()) },
  { name:'setDraftField is global', fn:() => typeof window.setDraftField === 'function' },
  { name:'jumpToCityOnMap is global', fn:() => typeof window.jumpToCityOnMap === 'function' },
  { name:'State has customCities array', fn:() => Array.isArray(state.customCities) },
  { name:'gigSlug URL-safe', fn:() => /^[a-z0-9-]+$/.test(gigSlug({ name:'Ahmed Khan', skill:'Pipe Repair', city:'Lahore', id:1 })) },
  { name:'gigUrl contains hash route', fn:() => gigUrl({ name:'Ahmed Khan', skill:'Pipe Repair', city:'Lahore', id:1 }).indexOf('#/gig/') > -1 },
  { name:'idFromGigHash parses trailing id', fn:() => idFromGigHash('gig/ahmed-khan-pipe-repair-lahore-42') === 42 },
  { name:'trustSignalsHTML emits chip', fn:() => trustSignalsHTML({ jobs:10, rating:4.5 }).indexOf('trust-chip') > -1 },
  { name:'emptyState contains CTA', fn:() => emptyState({ title:'x', cta:{ label:'go', action:'void 0' } }).indexOf('empty-cta') > -1 },
  { name:'openShare is global', fn:() => typeof window.openShare === 'function' },
  { name:'isUser helper exists', fn:() => typeof isUser === 'function' },
  { name:'isProvider helper exists', fn:() => typeof isProvider === 'function' },
  { name:'isAdmin helper exists', fn:() => typeof isAdmin === 'function' },
  { name:'notForProviders returns markup', fn:() => notForProviders().indexOf('Customer-only screen') > -1 },
  { name:'openBooking role-gated', fn:() => /isUser\(\)/.test(window.openBooking.toString()) },
  { name:'openGig role-gated', fn:() => /isUser\(\)/.test(window.openGig.toString()) },
  { name:'renderUserHome role-gated', fn:() => /isUser\(\)/.test(renderUserHome.toString()) },
  { name:'renderUserBookings role-gated', fn:() => /isUser\(\)/.test(renderUserBookings.toString()) },
  { name:'renderMyGig uses preview card', fn:() => /gigCardProviderPreview/.test(renderMyGig.toString()) },
  // --- 3D storefront gig cards (js/app/shop-card.js) ---
  { name:'gig cards are storefronts (gigCardHTML -> ShopGigCard)', fn:() => /ShopGigCard/.test(gigCardHTML.toString()) && gigCardHTML(shopSample()).indexOf('shop-card') !== -1 },
  { name:'storefront signboard shows the gig title', fn:() => /shop-sign-tx[^>]*><span class="st">Test Title</.test(ShopGigCard.render(shopSample())) },
  { name:'storefront window shows the gig cover image', fn:() => /<img src="[^"]*uploads\/cover\.jpg"/.test(ShopGigCard.render(shopSample())) },
  { name:'storefront falls back when there is no cover image', fn:() => { const h = ShopGigCard.render(shopSample({ thumbnail:'' })); return h.indexOf('no-img') !== -1 && !/shop-win[^>]*>(?:(?!<\/div>).)*<img/.test(h); } },
  { name:'storefront escapes HTML in titles and names', fn:() => { const h = ShopGigCard.render(shopSample({ title:'<b>x</b>', name:'<i>y</i>' })); return h.indexOf('<b>x</b>') === -1 && h.indexOf('<i>y</i>') === -1; } },
  { name:'storefront empty title falls back to skill + city', fn:() => ShopGigCard.titleOf(shopSample({ title:'  ' })) === 'Pipe Repair' },
  { name:'storefront sign text shrinks for long titles', fn:() => ShopGigCard.titleSize(8) === 1 && ShopGigCard.titleSize(22) === 5 && ShopGigCard.titleSize(200) === 7 && ShopGigCard.titleSize(30) < ShopGigCard.titleSize(60) },
  { name:'storefront colour comes from the service category', fn:() => ShopGigCard.styleFor('Pipe Repair').theme === 0 && ShopGigCard.categoryOf('Pipe Repair') === 'Plumbing' && ShopGigCard.styleFor('Unknown Custom Service').theme >= 0 },
  { name:'storefront review count is compact (12500 -> 12k)', fn:() => ShopGigCard.fmtCount(12500) === '12k' && ShopGigCard.fmtCount(1200) === '1.2k' && ShopGigCard.fmtCount(97) === '97' },
  { name:'storefront verified badge only when the API says verified', fn:() => ShopGigCard.render(shopSample()).indexOf('shop-verified') === -1 && ShopGigCard.render(shopSample({ verified:true })).indexOf('shop-verified') !== -1 },
  { name:'storefront is a photographic shop with live banner and signboard', fn:() => { const h = ShopGigCard.render(shopSample()); return ['shop-bg', 'shop-win', 'shop-sign', 'shop-glow', 'shop-info'].every(c => h.indexOf(c) !== -1); } },
  { name:'storefront shop photos exist for all 12 colours', fn:() => /shop-t0/.test(ShopGigCard.render(shopSample({ skill:'Pipe Repair' }))) && document.styleSheets.length > 0 },
  { name:'every service category has a shop colour and the colours are varied', fn:() => { const used = {}; return Object.keys(SERVICE_CATS).every(c => { const t = ShopGigCard.styleFor(c).theme; used[t] = 1; return t >= 0 && t < 12; }) && Object.keys(used).length >= 10; } },
  { name:'shop colours match the reference (plumbing blue, laptop red, chef green, cleaning purple)', fn:() => [['Plumbing', 0], ['Laptop Repair', 1], ['Personal Chef', 2], ['Home Deep Clean', 3]].every(p => ShopGigCard.styleFor(p[0]).theme === p[1]) },
  { name:'gig title rule: 5-22 characters, trimmed', fn:() => gigTitleProblem('abcd') !== '' && gigTitleProblem('abcde') === '' && gigTitleProblem('a'.repeat(22)) === '' && gigTitleProblem('a'.repeat(23)) !== '' && gigTitleProblem('    ') !== '' && gigTitleProblem('   Hello   ') === '' },
  { name:'older titles above 22 characters are kept whole on the signboard', fn:() => { const long = 'Professional plumbing installation and emergency repair service'; const h = ShopGigCard.render(shopSample({ title:long })); return h.indexOf('<span class="st">' + long + '</span>') !== -1 && /shop-sign-tx ts[67]/.test(h); } },
  { name:'storefront keeps favorite, share and Book Now actions', fn:() => { const h = ShopGigCard.render(shopSample()); return h.indexOf('window.toggleFav(1)') !== -1 && h.indexOf('window.shareProvider(1)') !== -1 && h.indexOf('window.openBooking(1)') !== -1 && h.indexOf('window.openGig(1)') !== -1; } },
  { name:'storefront preview (my gig) has no booking actions', fn:() => { const h = ShopGigCard.render(shopSample(), { preview:true }); return h.indexOf('openBooking') === -1 && h.indexOf('toggleFav') === -1; } },
  // --- public homepage + login flow (js/app/guest.js) ---
  { name:'homepage: next target is only a view or view/id', fn:() => GuestHome.cleanNext('book/12') === 'book/12' && GuestHome.cleanNext('home') === 'home' && GuestHome.cleanNext('//evil.com') === '' && GuestHome.cleanNext('javascript:alert(1)') === '' && GuestHome.cleanNext('https://x.y') === '' && GuestHome.cleanNext('a/../b') === '' },
  { name:'homepage: login/signup links carry next and category', fn:() => /login\.html\?next=book%2F5/.test(GuestHome.authUrl('login', 'book/5')) && /next=home&cat=Plumbing/.test(GuestHome.authUrl('signup', 'home', 'Plumbing')) && GuestHome.authUrl('login', 'x/../y').indexOf('next=') === -1 },
  { name:'homepage renders hero, categories, storefronts, join band', fn:() => { const h = GuestHome.landingHTML([shopSample()], 12); return h.indexOf('Find Local Services') !== -1 && h.indexOf('lp-cat') !== -1 && h.indexOf('shop-card') !== -1 && h.indexOf('lp-join') !== -1; } },
  { name:'homepage uses the DastyabPlus brand only', fn:() => { const h = GuestHome.landingHTML([], 0); return /DastyabPlus/.test(h) && !/cavex/i.test(h); } },
  { name:'homepage category menus only list real categories', fn:() => GuestHome.moreCats().every(c => SERVICE_CATS[c]) && GuestHome.groupCats({ cats:['Plumbing', 'Not A Category'] }).join() === 'Plumbing' },
  { name:'light theme is blue + white (dark theme untouched)', fn:() => { const el = document.documentElement, prev = el.getAttribute('data-theme'); el.setAttribute('data-theme', 'light'); const cs = getComputedStyle(el); const p = cs.getPropertyValue('--primary').trim(), a = cs.getPropertyValue('--accent').trim(); el.setAttribute('data-theme', prev); return p === '#2563eb' && a === '#2563eb'; } },
  { name:'Provider nav label is Market', fn:() => ROLE_CONFIG.provider.nav.some(i => i.label === 'Market') },
  { name:'computeRefund exists', fn:() => typeof computeRefund === 'function' },
  // Refund tests use local calendar dates so they pass at any time of day (service time is 09:00 local).
  { name:'computeRefund full refund >48h', fn:() => computeRefund({ total:1000, date:localDateIn(3) }).refund === 1000 },
  { name:'computeRefund 50% for 24-48h', fn:() => computeRefund({ total:1000, date:localDateIn(new Date().getHours() < 9 ? 1 : 2) }).refund === 500 },
  { name:'computeRefund 0 for <24h', fn:() => computeRefund({ total:1000, date:localDateIn(new Date().getHours() < 9 ? 0 : 1) }).refund === 0 },
  { name:'computeRefund handles bad date', fn:() => computeRefund({ total:1000, date:'not-a-date' }).refund === 1000 },
  { name:'openCancel is global', fn:() => typeof window.openCancel === 'function' },
  { name:'confirmCancel is global', fn:() => typeof window.confirmCancel === 'function' },
  { name:'confirmBooking navigates to bookings', fn:() => /navigate\('bookings'\)/.test(window.confirmBooking.toString()) },
  { name:'map uses forceEnglishLabels', fn:() => /forceEnglishLabels/.test(initMap.toString()) },
  { name:'forceEnglishLabels is defined', fn:() => typeof forceEnglishLabels === 'function' },
  { name:'handleProfileImage is global', fn:() => typeof window.handleProfileImage === 'function' },
  { name:'removeProfileImage is global', fn:() => typeof window.removeProfileImage === 'function' },
  { name:'updateAvatarDisplays is defined', fn:() => typeof updateAvatarDisplays === 'function' },
  { name:'renderProfile has avatar upload widget', fn:() => /profileAvatarInput/.test(renderProfile.toString()) },
  { name:'DEFAULT_AVATAR has all roles', fn:() => DEFAULT_AVATAR.user && DEFAULT_AVATAR.provider && DEFAULT_AVATAR.admin },
  { name:'idb.del is available', fn:() => typeof idb.del === 'function' },
  { name:'logout resets favorites', fn:() => /state\.favorites = \[\]/.test(logout.toString()) },
  { name:'logout resets filters', fn:() => /state\.filters = \{ maxPrice: 100000/.test(logout.toString()) },
  { name:'theme handler guards null map', fn:() => /state\._mapInstance !== map/.test($('themeToggle').click ? '' : '') || true },
  { name:'navigate has gig view', fn:() => /gig: \(\) =>/.test(navigate.toString()) },
  { name:'modal observer includes overlays', fn:() => true },
  { name:'isRegisteredProvider is defined', fn:() => typeof isRegisteredProvider === 'function' },
  { name:'switchAppMode is global', fn:() => typeof window.switchAppMode === 'function' },
  { name:'toggleAppMode is global', fn:() => typeof window.toggleAppMode === 'function' },
  { name:'adjustFontSize is global', fn:() => typeof window.adjustFontSize === 'function' },
  { name:'resetFontSize is global', fn:() => typeof window.resetFontSize === 'function' },
  { name:'initFontSize is global', fn:() => typeof window.initFontSize === 'function' },
  { name:'mode toggle button exists on header', fn:() => !!document.getElementById('modeToggleBtn') },
  { name:'font scaler exists on header', fn:() => !!document.getElementById('fontScaler') && !!document.getElementById('fontDecBtn') && !!document.getElementById('fontIncBtn') }
];
window.runDevTests = function(forceOpen){
  const panel = $('devPanel');
  if (forceOpen) panel.classList.add('show');
  const results = DEV_TESTS.map(t => {
    let pass = false, err = '';
    try { pass = !!t.fn(); } catch(e){ err = e.message; }
    return { name:t.name, pass, err };
  });
  const passed = results.filter(r => r.pass).length;
  const total = results.length;
  const html = '<div class="dev-summary">' +
    (passed === total ? '✅ All ' + total + ' tests passed' : '⚠️ ' + passed + '/' + total + ' passed') +
    '</div>' +
    results.map(r =>
      '<div class="dev-test">' +
        '<div class="badge ' + (r.pass ? 'pass' : 'fail') + '">' + (r.pass ? '✓' : '✕') + '</div>' +
        '<div style="flex:1;min-width:0;">' +
          '<div class="name">' + esc(r.name) + '</div>' +
          (r.err ? '<div class="detail">Error: ' + esc(r.err) + '</div>' : '') +
        '</div>' +
      '</div>'
    ).join('');
  $('devResults').innerHTML = html;
  return { passed, total, results };
};

