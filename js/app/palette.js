'use strict';
window.openCommandPalette = () => {
  $('cmdOverlay').classList.add('show');
  $('cmdInput').value = '';
  window.renderCommandResults();
  setTimeout(() => $('cmdInput').focus(), 60);
};
window.closeCommandPalette = () => $('cmdOverlay').classList.remove('show');
window.renderCommandResults = function(){
  const q = ($('cmdInput').value || '').toLowerCase().trim();
  const role = state.session ? state.session.role : 'user';
  const navItems = (ROLE_CONFIG[role] || ROLE_CONFIG.user).drawer.filter(i => i.view !== '__logout');
  const matches = navItems.filter(i => i.label.toLowerCase().includes(q));
  let html = '';
  if (matches.length){
    html += '<div class="cmd-section">Navigation</div>';
    html += matches.map(i => '<div class="cmd-item" onclick="window.closeCommandPalette();window.navigate(\'' + i.view + '\')"><i class="fas ' + i.icon + '"></i><span>' + i.label + '</span></div>').join('');
  }
  if (isUser()){
    const proMatches = state.services.filter(s => !q || s.name.toLowerCase().includes(q) || (s.skill||'').toLowerCase().includes(q)).slice(0, 5);
    if (proMatches.length){
      html += '<div class="cmd-section">Providers</div>';
      html += proMatches.map(s => '<div class="cmd-item" onclick="window.closeCommandPalette();window.openGig(' + s.id + ')"><i class="fas fa-user"></i><span>' + esc(s.name) + ' — ' + esc(s.skill) + '</span><span class="cmd-meta">' + money(s.price) + '</span></div>').join('');
    }
  }
  if (!html) html = '<div class="cmd-empty">No matches</div>';
  $('cmdResults').innerHTML = html;
};

window.clearData = async function(){
  if (!confirm('Clear locally cached data on this device (recent views, drafts, theme)? Your account and bookings stay safe on the server.')) return;
  // Preserve registered accounts; wipe everything else. Favorites are per-user and will also be cleared.
  const keysToWipe = [];
  for (let i = 0; i < localStorage.length; i++){
    const k = localStorage.key(i);
    if (!k) continue;
    if (k.startsWith('dp_')) keysToWipe.push(k);
  }
  keysToWipe.forEach(k => LS.remove(k));
  try { await idb.clear(); } catch(e){ console.warn(e); }
  Object.keys(imageCache).forEach(k => delete imageCache[k]);
  showToast('Local data cleared');
  setTimeout(() => location.reload(), 600);
};

