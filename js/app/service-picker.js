'use strict';
window.pickServiceForGig = function(name){
  if (state.draft) state.draft.skill = name;
  const el = $('geSkillSearch'); if (el) el.value = name;
  const dd = $('geSkillDropdown'); if (dd) dd.classList.remove('show');
  window.updateTitleHint && window.updateTitleHint();
};
window.searchGigServices = function(){
  const dd = $('geSkillDropdown'); if (!dd) return;
  const q = ($('geSkillSearch').value || '').toLowerCase().trim();
  let html = '';
  if (!q){
    html += '<div class="svc-header"><div class="svc-header-row"><div class="svc-header-title">Popular</div><div class="svc-header-count">' + SERVICE_DB.length + ' services</div></div></div>';
    POPULAR_SERVICES.forEach(name => { html += '<div class="service-item" onclick="window.pickServiceForGig(\'' + escJs(name) + '\')"><i class="fas fa-star"></i>' + esc(name) + '</div>'; });
    html += '<div class="svc-section-label">' + Object.keys(SERVICE_CATS).length + ' categories available — start typing to search</div>';
  } else {
    const matches = SERVICE_DB.filter(s => s.name.toLowerCase().includes(q) || s.cat.toLowerCase().includes(q)).slice(0, 60);
    html += '<div class="svc-header"><div class="svc-header-row"><div class="svc-header-title">Results</div><div class="svc-header-count">' + matches.length + '</div></div></div>';
    if (!matches.length) html += '<div class="service-empty">No matches</div>';
    else {
      const grouped = {};
      matches.forEach(m => { if (!grouped[m.cat]) grouped[m.cat] = []; grouped[m.cat].push(m.name); });
      Object.keys(grouped).forEach(cat => {
        html += '<div class="svc-section-label">' + esc(cat) + '</div>';
        grouped[cat].forEach(name => { html += '<div class="service-item" onclick="window.pickServiceForGig(\'' + escJs(name) + '\')"><i class="fas fa-tag"></i>' + highlight(name, q) + '</div>'; });
      });
    }
  }
  dd.innerHTML = html; dd.classList.add('show');
};
document.addEventListener('click', e => {
  if (!e.target.closest('.service-picker')){
    const el = $('geSkillDropdown'); if (el) el.classList.remove('show');
  }
});

