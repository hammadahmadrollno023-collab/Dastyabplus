'use strict';
function buildCityOptions(selected, opts){
  opts = opts || {};
  const allowAll = opts.allowAll || false;
  const allowOther = opts.allowOther !== false;
  const isCustom = selected && !cityByName(selected) && selected !== 'all' && selected !== '__other__';
  const otherActive = selected === '__other__' || isCustom;
  let html = '';
  if (allowAll) html += '<option value="all"' + (selected === 'all' || !selected ? ' selected' : '') + '>🌍 All cities</option>';
  else html += '<option value=""' + (!selected ? ' selected' : '') + '>Choose a city…</option>';
  const grouped = {};
  PAK_CITIES.forEach(c => { if (!grouped[c.p]) grouped[c.p] = []; grouped[c.p].push(c); });
  if (state.customCities.length){
    grouped['✏️ Custom cities'] = state.customCities.map(n => ({n, p:'✏️ Custom cities'}));
  }
  PROVINCE_ORDER.forEach(prov => {
    const cities = (grouped[prov] || []).sort((a,b) => a.n.localeCompare(b.n));
    if (!cities.length) return;
    html += '<optgroup label="' + esc(prov) + '">';
    cities.forEach(c => { html += '<option value="' + esc(c.n) + '"' + (selected === c.n ? ' selected' : '') + '>' + esc(c.n) + '</option>'; });
    html += '</optgroup>';
  });
  if (grouped['✏️ Custom cities']){
    html += '<optgroup label="✏️ Custom cities">';
    grouped['✏️ Custom cities'].forEach(c => { html += '<option value="' + esc(c.n) + '"' + (selected === c.n ? ' selected' : '') + '>' + esc(c.n) + '</option>'; });
    html += '</optgroup>';
  }
  if (allowOther) html += '<option value="__other__"' + (otherActive ? ' selected' : '') + '>✏️ Other — type your own city</option>';
  return html;
}

function registerCustomCity(name){
  name = (name || '').trim();
  if (!name || name.length < 2) return;
  if (cityByName(name)) return;
  if (state.customCities.some(c => c.toLowerCase() === name.toLowerCase())) return;
  state.customCities.push(name);
  state.customCities.sort();
  save.customCities();
}

window.onSignupCityChange = function(val){
  const custom = $('signupCityCustom'); if (!custom) return;
  if (val === '__other__'){ custom.style.display = 'block'; custom.focus(); custom.value = ''; }
  else custom.style.display = 'none';
  const hint = $('signupCityHint');
  if (val === '__other__'){ hint.textContent = 'Type your city name below.'; hint.className = 'field-hint'; }
  else if (val){ hint.textContent = '✓ ' + val; hint.className = 'field-hint ok-msg'; }
  else { hint.textContent = 'Your city helps customers find you faster.'; hint.className = 'field-hint'; }
};
window.onSignupCityCustom = function(val){
  registerCustomCity(val);
  const hint = $('signupCityHint');
  hint.textContent = val ? '✓ ' + val : 'Type your city name below.';
  hint.className = 'field-hint' + (val && val.length >= 2 ? ' ok-msg' : '');
};
window.onGigCityChange = function(val){
  const custom = $('geCityCustom'); if (!custom) return;
  if (val === '__other__'){ custom.style.display = 'block'; custom.focus(); custom.value = ''; }
  else { custom.style.display = 'none'; if (val) window.setDraftField('city', val); }
};
window.onGigCityCustom = function(val){ registerCustomCity(val); window.setDraftField('city', val); };
window.onBrowseCityChange = function(val){
  if (!isUser()) return;
  const custom = $('browseCityCustom'); if (!custom) return;
  if (val === '__other__'){ custom.style.display = 'block'; custom.focus(); custom.value = ''; state.filters.city = ''; }
  else { custom.style.display = 'none'; state.filters.city = val || 'all'; $('mainContent').innerHTML = safeRender(renderUserHome); }
};
window.onBrowseCityCustom = function(val){
  if (!isUser()) return;
  registerCustomCity(val);
  state.filters.city = val || 'all';
  const grid = document.querySelector('#mainContent .gig-grid');
  if (grid){
    const list = computeHomeList();
    grid.innerHTML = list.length ? ShopGigCard.renderList(list) : '<div class="empty-state"><i class="fas fa-magnifying-glass"></i>No providers match.</div>';
    const countEl = document.querySelector('#mainContent .results-count');
    if (countEl) countEl.textContent = (state.currentCategory === 'all' ? 'All Services' : state.currentCategory) + ' (' + list.length + ')' + (val ? ' · in ' + val : '');
  }
};

