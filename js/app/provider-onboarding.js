'use strict';
/* "Become a Service Provider" - Section A (personal information).
   A customer sees it as step 1 of 2 (step 2 is the existing gig editor, untouched). A provider opens the very same form
   from "Personal Info" to edit their details. Everything typed here is validated instantly (messages under each field)
   and again on the server. CNIC photos are uploaded to a private folder and are only ever shown to their owner and the admin. */
const PO = { seq: 0, ready: false, error: '', mode: 'user', profile: null, myId: '', imgs: { cnicFront: null, cnicBack: null }, imgErr: { cnicFront: '', cnicBack: '' }, showImgErr: false, busy: false, F: {} };

const PO_YEARS = (() => {
  const a = [{ v: 0, t: 'Less than 1 year' }];
  for (let i = 1; i <= 29; i++) a.push({ v: i, t: i + (i === 1 ? ' year' : ' years') });
  a.push({ v: 30, t: '30+ years' });
  return a;
})();
const PO_SIDES = { front: { key: 'cnicFront', has: 'hasFront', file: 'poFrontFile', title: 'CNIC Front', short: 'front' }, back: { key: 'cnicBack', has: 'hasBack', file: 'poBackFile', title: 'CNIC Back', short: 'back' } };

function poImgUrl(side){
  return DP_ROOT + '/api/index.php?r=/provider/cnic&pid=' + encodeURIComponent(PO.myId) + '&side=' + side + '&v=' + (PO.profile ? PO.profile.updatedAt : 0);
}
function poView(){ return PO.mode === 'user' ? 'becomeprovider' : 'providerinfo'; }

function renderBecomeProvider(){ return poStart('user'); }
function renderProviderInfo(){ return poStart('provider'); }

function poStart(mode){
  if (mode === 'user' ? !isUser() : !isProvider()) return notForProviders();
  PO.mode = mode; PO.ready = false; PO.error = '';
  PO.imgs = { cnicFront: null, cnicBack: null }; PO.imgErr = { cnicFront: '', cnicBack: '' }; PO.showImgErr = false; PO.F = {};
  const token = ++PO.seq;
  api.get('/provider/profile').then(res => {
    if (token !== PO.seq || state.currentView !== poView()) return;   // the person already went elsewhere
    PO.profile = res.profile || null; PO.myId = res.myId || '';
    PO.init = poInitial(res);
    PO.ready = true; poPaint();
  }).catch(err => {
    if (token !== PO.seq || state.currentView !== poView()) return;
    PO.error = err.message || 'Could not load the form.'; poPaint();
  });
  return poPageHTML();
}
function poInitial(res){
  const p = res.profile, d = res.defaults || {};
  const cleanName = String(d.fullName || '').replace(/[^A-Za-z ]/g, '').replace(/\s+/g, ' ').trim();
  return {
    fullName: p ? p.fullName : cleanName,
    mobile: p ? p.mobile : String(d.mobile || '').replace(/\D/g, '').slice(0, 11),
    mobile2: p ? (p.mobile2 || '') : '',
    cnic: p ? (p.cnic || '') : '',
    years: p && p.experienceYears != null ? String(p.experienceYears) : '',
    note: p ? (p.experienceNote || '') : ''
  };
}
function poPaint(){
  if (state.currentView !== poView()) return;
  $('mainContent').innerHTML = safeRender(poPageHTML);
  if (PO.ready) poBind();
}

/* ---------------- page HTML ---------------- */
function poPageHTML(){
  const isUserMode = PO.mode === 'user';
  const done = !!(PO.profile && PO.profile.complete);
  let h = '<div class="view-inner po-wrap">';
  if (isUserMode){
    h += '<ol class="po-steps" aria-label="Progress">' +
      '<li class="' + (done ? 'done' : 'active') + '"><span>' + (done ? '<i class="fas fa-check"></i>' : '1') + '</span>Personal information</li>' +
      '<li class="' + (done ? 'active' : '') + '"><span>2</span>Create your gig</li></ol>' +
      '<div class="view-title"><i class="fas fa-store"></i>Become a Service Provider</div>' +
      '<div class="view-sub">Two quick steps: tell us who you are, then publish your gig. Once both are done you become a provider and start receiving bookings.</div>';
  } else {
    h += '<div class="view-title"><i class="fas fa-id-card"></i>Personal Information</div>' +
      '<div class="view-sub">Keep your contact details and CNIC up to date. Only you and the DastyabPlus team can see this — customers never do.</div>';
  }
  if (!PO.ready && !PO.error) return h + '<div class="po-card po-loading" role="status"><i class="fas fa-spinner fa-spin"></i> Loading your details…</div></div>';
  if (PO.error) return h + '<div class="po-card po-loading"><i class="fas fa-triangle-exclamation"></i> ' + esc(PO.error) +
    '<div style="margin-top:12px;"><button class="primary" style="width:auto;padding:10px 18px;" onclick="window.navigate(\'' + poView() + '\')"><i class="fas fa-rotate"></i> Try again</button></div></div></div>';

  if (isUserMode && done){
    h += '<div class="po-banner ok"><div><b><i class="fas fa-circle-check"></i> Step 1 is saved</b><span>Your personal information is complete. Continue to create your gig — or edit the details below first.</span></div>' +
      '<button class="primary" type="button" onclick="window.continueToGig()"><i class="fas fa-arrow-right"></i> Continue to Gig</button></div>';
  }
  if (!isUserMode && !done){
    h += '<div class="po-banner warn"><div><b><i class="fas fa-triangle-exclamation"></i> Your personal information is incomplete</b><span>Please fill in every required field and upload both CNIC photos.</span></div></div>';
  }
  const I = PO.init;
  h += '<form class="po-card" id="poForm" novalidate autocomplete="off" onsubmit="event.preventDefault();window.poSubmit();">' +
    '<h3><span class="po-tag">Section A</span> Personal Information</h3>' +
    '<div class="po-grid">' +
      '<div class="full">' + poInput('poFullName', 'Full name', 'fa-user', 'text', 'maxlength="60" autocapitalize="words" spellcheck="false" autocomplete="name"', I.fullName) + '<div class="field-hint" id="poFullNameHint" aria-live="polite"></div></div>' +
      '<div>' + poInput('poMobile', 'Primary mobile number', 'fa-phone', 'tel', 'maxlength="11" inputmode="numeric" autocomplete="tel-national"', I.mobile) + '<div class="field-hint" id="poMobileHint" aria-live="polite"></div></div>' +
      '<div>' + poInput('poMobile2', 'Secondary mobile (optional)', 'fa-mobile-screen', 'tel', 'maxlength="11" inputmode="numeric"', I.mobile2) + '<div class="field-hint" id="poMobile2Hint" aria-live="polite"></div></div>' +
      '<div class="full">' + poInput('poCnic', 'CNIC number', 'fa-id-card', 'text', 'maxlength="15" inputmode="numeric" class="po-cnic" placeholder="*****-*******-*"', I.cnic) + '<div class="field-hint" id="poCnicHint" aria-live="polite"></div></div>' +
    '</div>' +
    '<div class="po-uploads">' + poSlotWrap('front') + poSlotWrap('back') + '</div>' +
    '<div class="po-grid" style="margin-top:6px;">' +
      '<div class="full"><div class="auth-field"><select id="poYears" required><option value=""' + (I.years === '' ? ' selected' : '') + ' disabled hidden></option>' +
        PO_YEARS.map(o => '<option value="' + o.v + '"' + (String(o.v) === I.years ? ' selected' : '') + '>' + o.t + '</option>').join('') +
        '</select><label for="poYears">Years of experience</label></div><div class="field-hint" id="poYearsHint" aria-live="polite"></div></div>' +
      '<div class="full"><div class="auth-field"><textarea id="poNote" placeholder=" " maxlength="500" style="min-height:96px;">' + esc(I.note) + '</textarea><label for="poNote">About your experience (optional)</label><i class="fas fa-align-left field-icon"></i></div><div class="field-hint" id="poNoteHint" aria-live="polite"></div></div>' +
    '</div>' +
    '<div class="po-private"><i class="fas fa-lock"></i><span>Your CNIC, photos and phone numbers are stored privately. Only you and the DastyabPlus admin team can view them — customers never can.</span></div>' +
    '<div id="poError" class="auth-error" role="alert" style="display:none;"></div>' +
    '<div class="po-actions">' +
      (isUserMode ? '' : '<button type="button" class="secondary" onclick="window.navigate(\'home\')">Cancel</button>') +
      '<button type="submit" class="primary" id="poSubmit">' + (isUserMode ? '<i class="fas fa-arrow-right"></i> Save &amp; Continue to Gig' : '<i class="fas fa-floppy-disk"></i> Save Changes') + '</button>' +
    '</div>' +
  '</form></div>';
  return h;
}
function poInput(id, label, icon, type, attrs, value){
  const ph = /placeholder=/.test(attrs) ? '' : ' placeholder=" "';
  return '<div class="auth-field"><input id="' + id + '" type="' + type + '"' + ph + ' ' + attrs + ' value="' + esc(value) + '"><label for="' + id + '">' + label + '</label><i class="fas ' + icon + ' field-icon"></i></div>';
}
function poSlotWrap(side){
  const S = PO_SIDES[side];
  return '<div class="po-slotwrap"><div class="po-label">' + S.title + ' picture</div>' +
    '<div class="po-slot" id="poSlot_' + side + '">' + poSlotInner(side) + '</div>' +
    '<input type="file" id="' + S.file + '" accept="image/*" hidden onchange="window.poFile(event,\'' + side + '\')">' +
    '<div class="field-hint" id="poHint_' + side + '" aria-live="polite"></div></div>';
}
function poSlotInner(side){
  const S = PO_SIDES[side];
  const fresh = PO.imgs[S.key];
  const saved = PO.profile && PO.profile[S.has];
  const src = fresh ? fresh.dataUrl : (saved ? poImgUrl(side) : '');
  return (src
    ? '<img class="po-prev" src="' + esc(src) + '" alt="' + S.title + ' preview" onclick="window.openImage(this.src,\'' + S.title + '\')">'
    : '<div class="po-ph"><i class="fas fa-id-card-clip"></i><span>No photo yet</span></div>') +
    '<button type="button" class="secondary po-pick" onclick="window.poPick(\'' + side + '\')"><i class="fas fa-upload"></i> ' + (src ? 'Change photo' : 'Upload from gallery / files') + '</button>' +
    (fresh ? '<div class="po-fname" title="' + esc(fresh.name) + '">' + esc(fresh.name) + '</div>' : '');
}
function poPaintSlot(side){
  const S = PO_SIDES[side], slot = $('poSlot_' + side), hint = $('poHint_' + side);
  if (!slot || !hint) return;
  const has = !!(PO.imgs[S.key] || (PO.profile && PO.profile[S.has]));
  const err = PO.imgErr[S.key] || (PO.showImgErr && !has ? S.title + ' picture is required.' : '');
  slot.innerHTML = poSlotInner(side);
  slot.classList.toggle('err', !!err); slot.classList.toggle('ok', has && !err);
  if (err){ hint.textContent = err; hint.className = 'field-hint error-msg'; }
  else if (has){ hint.textContent = PO.imgs[S.key] ? '✓ Photo selected — it is uploaded when you save.' : '✓ Photo saved.'; hint.className = 'field-hint ok-msg'; }
  else { hint.textContent = 'Image files only (JPG, PNG or WebP), up to 8 MB. Make sure all four corners and the text are readable.'; hint.className = 'field-hint'; }
}

/* ---------------- field wiring ---------------- */
function poBind(){
  const F = PO.F = {};
  const mob2Check = v => V.phone(v, { optional: true }) || (v && v === $('poMobile').value ? 'Secondary number must be different from the primary number.' : '');
  F.fullName = makeField({ input: 'poFullName', hint: 'poFullNameHint', idle: 'Auto-filled from your sign-up — you can edit it. Letters and spaces only.', okText: 'Looks good',
    validate: V.fullName, filter: el => Filters.lettersSpaces(el, 60), removedMsg: 'Only letters and spaces are allowed — other characters were removed.' });
  F.mobile = makeField({ input: 'poMobile', hint: 'poMobileHint', idle: v => v ? v.length + '/11 digits' : 'Auto-filled from your sign-up. Exactly 11 digits.', okText: 'Valid number',
    validate: v => V.phone(v, { label: 'Primary mobile number' }), filter: el => Filters.digits(el, 11), removedMsg: 'Only digits (0–9) are allowed — other characters were removed.',
    onInput: () => F.mobile2.touch() });
  F.mobile2 = makeField({ input: 'poMobile2', hint: 'poMobile2Hint', idle: v => v ? v.length + '/11 digits' : 'Optional. If you add one it must be exactly 11 digits.', okText: 'Valid number',
    validate: mob2Check, filter: el => Filters.digits(el, 11), removedMsg: 'Only digits (0–9) are allowed — other characters were removed.' });
  F.cnic = makeField({ input: 'poCnic', hint: 'poCnicHint', idle: 'Format *****-*******-* — type the 13 digits, the dashes are added for you (e.g. 35202-1234567-1).', okText: 'CNIC format is valid',
    validate: V.cnic, filter: Filters.cnic, removedMsg: 'Only digits are allowed — the dashes are added automatically.' });
  F.years = makeField({ input: 'poYears', hint: 'poYearsHint', idle: 'Choose how many years you have worked in your trade.', okText: 'Selected',
    validate: v => v === '' ? 'Please select your years of experience.' : '' });
  // the note is optional free text: only a live counter, and an error if it is somehow over the limit
  const noteEl = $('poNote'), noteHint = $('poNoteHint');
  const noteCheck = () => {
    const n = noteEl.value.length, bad = n > 500;
    noteEl.classList.toggle('error', bad);
    noteHint.textContent = bad ? 'Please keep this under 500 characters.' : n + '/500 — optional: tools you use, past work, specialities…';
    noteHint.className = 'field-hint' + (bad ? ' error-msg' : '');
    return !bad;
  };
  F.note = { el: noteEl, check: noteCheck, touch(){}, setError(msg){ noteEl.classList.add('error'); noteHint.textContent = msg; noteHint.className = 'field-hint error-msg'; } };
  noteEl.addEventListener('input', noteCheck); noteCheck();
  F.years.el.addEventListener('change', () => F.years.check());
  ['front', 'back'].forEach(poPaintSlot);
}
function poFormError(msg){
  const e = $('poError'); if (!e) return;
  e.textContent = msg || ''; e.style.display = msg ? 'block' : 'none';
}

window.poPick = side => { const el = $(PO_SIDES[side].file); if (el) el.click(); };
window.poFile = async function(e, side){
  const S = PO_SIDES[side];
  const file = e.target.files && e.target.files[0];
  e.target.value = '';   // so choosing the same file again still fires
  if (!file) return;
  PO.showImgErr = true;
  if (!/^image\//.test(file.type)){ PO.imgErr[S.key] = 'Only image files are allowed (JPG, PNG or WebP).'; return poPaintSlot(side); }
  if (file.size > 8 * 1024 * 1024){ PO.imgErr[S.key] = 'This image is too large (max 8 MB). Please choose a smaller photo.'; return poPaintSlot(side); }
  try {
    const dataUrl = await compressImage(file, 1600, 0.85);
    PO.imgs[S.key] = { dataUrl, name: file.name }; PO.imgErr[S.key] = '';
  } catch(err){
    PO.imgErr[S.key] = 'We could not read this image. Please choose a JPG or PNG photo.';
  }
  poPaintSlot(side);
};

window.poSubmit = async function(){
  if (PO.busy || !PO.ready) return;
  poFormError('');
  const F = PO.F;
  const order = ['fullName', 'mobile', 'mobile2', 'cnic'];
  let firstBad = null;
  order.forEach(k => { if (!F[k].check() && !firstBad) firstBad = F[k].el; });
  PO.showImgErr = true;
  const imgBad = side => { const S = PO_SIDES[side]; return !(PO.imgs[S.key] || (PO.profile && PO.profile[S.has])) || !!PO.imgErr[S.key]; };
  ['front', 'back'].forEach(poPaintSlot);
  if (imgBad('front') && !firstBad) firstBad = $('poSlot_front').querySelector('button');
  if (imgBad('back') && !firstBad) firstBad = $('poSlot_back').querySelector('button');
  if (!F.years.check() && !firstBad) firstBad = F.years.el;
  if (!F.note.check() && !firstBad) firstBad = F.note.el;
  if (firstBad || imgBad('front') || imgBad('back')){
    if (firstBad){ try { firstBad.focus({ preventScroll: true }); firstBad.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch(e){} }
    return poFormError('Please fix the highlighted fields.');
  }

  const body = {
    fullName: F.fullName.el.value.trim().replace(/\s+/g, ' '), mobile: F.mobile.el.value, mobile2: F.mobile2.el.value,
    cnic: F.cnic.el.value, experienceYears: parseInt(F.years.el.value, 10), experienceNote: F.note.el.value.trim()
  };
  if (PO.imgs.cnicFront) body.cnicFront = PO.imgs.cnicFront.dataUrl;
  if (PO.imgs.cnicBack) body.cnicBack = PO.imgs.cnicBack.dataUrl;

  const btn = $('poSubmit'), label = btn.innerHTML;
  PO.busy = true; btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving…';
  try {
    const r = await api.post('/provider/profile', body);
    PO.profile = r.profile; PO.imgs = { cnicFront: null, cnicBack: null };
    await syncState();
    if (isUser()){
      showToast('Personal information saved — now create your gig.');
      window.continueToGig();
    } else {
      showToast('Personal information updated');
      PO.init = poInitial({ profile: r.profile, defaults: {} });
      poPaint();
    }
  } catch(err){
    const map = { fullName: 'fullName', mobile: 'mobile', mobile2: 'mobile2', cnic: 'cnic', experienceYears: 'years', experienceNote: 'note' };
    let shown = false;
    Object.keys(err.fields || {}).forEach(k => {
      if (map[k] && PO.F[map[k]]){ PO.F[map[k]].setError(err.fields[k]); shown = true; }
      else if (k === 'cnicFront' || k === 'cnicBack'){ PO.imgErr[k] = err.fields[k]; PO.showImgErr = true; poPaintSlot(k === 'cnicFront' ? 'front' : 'back'); shown = true; }
    });
    poFormError(shown ? 'Please fix the highlighted fields.' : (err.message || 'Could not save. Please try again.'));
    if (err.status === 401) return;
  } finally {
    PO.busy = false;
    const b = $('poSubmit'); if (b){ b.disabled = false; b.innerHTML = label; }
  }
};

// Step 2: open the existing gig editor exactly as it is (a saved unfinished draft is resumed).
window.continueToGig = function(){
  if (!canEditGig()) return showToast('Please complete your personal information first.', true);
  state.draft = null;
  navigate('gigeditor');
};

/* ---------------- shared full-size image viewer (CNIC photos) ---------------- */
window.openImage = function(src, caption){
  const m = $('imageModal'); if (!m) return;
  $('imageModalImg').src = src;
  $('imageModalCap').textContent = caption || '';
  m.classList.add('show');
};
window.closeImage = function(){
  const m = $('imageModal'); if (!m) return;
  m.classList.remove('show');
  $('imageModalImg').removeAttribute('src');
};
