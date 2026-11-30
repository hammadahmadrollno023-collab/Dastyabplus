'use strict';
function renderSettings(){
  return '<div class="view-inner" style="max-width:600px;"><div class="view-title"><i class="fas fa-sliders"></i>Settings</div>' +
    '<div class="settings-row"><div class="label"><i class="fas fa-palette"></i>Theme</div><div class="theme-picker">' +
      '<div class="opt ' + (state.theme==='dark'?'active':'') + '" onclick="window.setTheme(\'dark\')">Dark</div>' +
      '<div class="opt ' + (state.theme==='light'?'active':'') + '" onclick="window.setTheme(\'light\')">Light</div>' +
    '</div></div>' +
    '<div class="settings-row"><div class="label"><i class="fas fa-flask"></i>Run self-tests (Ctrl+Shift+T)</div>' +
      '<button class="secondary" style="width:auto;padding:8px 14px;min-height:auto;font-size:calc(12px * var(--font-scale, 1));" onclick="window.runDevTests(true)">Open panel</button></div>' +
    '<button class="secondary" style="margin-top:16px;width:100%;" onclick="window.clearData()"><i class="fas fa-trash"></i> Clear local data</button></div>';
}
function applyTheme(mode){
  state.theme = mode;
  LS.set('dp_theme', mode);
  document.documentElement.setAttribute('data-theme', mode === 'light' ? 'light' : 'dark');
  const t = $('themeToggle'); if (t) t.querySelector('i').className = 'fas ' + (mode === 'light' ? 'fa-sun' : 'fa-moon');
}
$('themeToggle').addEventListener('click', () => {
  const next = state.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  showToast('Theme: ' + (next === 'light' ? 'Light' : 'Dark'), 'info');
  if (state.currentView === 'settings') navigate('settings');
  if (state.currentView === 'map' && state._mapInstance){
    const map = state._mapInstance;
    const styleUrl = next === 'light'
      ? 'https://tiles.openfreemap.org/styles/liberty'
      : 'https://tiles.openfreemap.org/styles/dark';
    try { map.setStyle(styleUrl); } catch(e){}
    setTimeout(() => {
      if (state._mapInstance !== map) return; // user navigated away
      forceEnglishLabels(map);
      const markers = document.querySelectorAll('.maplibregl-marker');
      markers.forEach(m => m.remove());
      drawMapMarkers(map);
    }, 900);
  }
});
window.setTheme = m => { applyTheme(m); if (state.currentView === 'settings') navigate('settings'); };

