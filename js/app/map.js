'use strict';
/* ============ MAP ============ */
function forceEnglishLabels(map){
  if (!map || typeof map.getStyle !== 'function') return;
  let style;
  try { style = map.getStyle(); } catch(e){ return; }
  if (!style || !Array.isArray(style.layers)) return;
  const preferEnglish = [
    'coalesce',
    ['get', 'name:en'],
    ['get', 'name:latin'],
    ['get', 'name']
  ];
  style.layers.forEach(layer => {
    if (!layer || layer.type !== 'symbol') return;
    if (!layer.layout || typeof layer.layout['text-field'] === 'undefined') return;
    try { map.setLayoutProperty(layer.id, 'text-field', preferEnglish); } catch(e){}
  });
}

function getCityProviderData(){
  const cat = state._mapCategory;
  const map = {};
  state.services.forEach(s => {
    if (cat !== 'all' && s.skill !== cat) return;
    if (!s.city) return;
    const key = s.city.trim();
    if (!map[key]) map[key] = { city: key, count: 0, services: [] };
    map[key].count++;
    map[key].services.push(s);
  });
  const arr = Object.values(map).map(c => {
    const known = cityByName(c.city);
    if (known) return Object.assign({}, c, { lat: known.lat, lng: known.lng });
    return Object.assign({}, c, { lat: null, lng: null });
  });
  return arr;
}

function renderMapView(){
  const data = getCityProviderData();
  const withCoords = data.filter(c => c.lat != null).sort((a,b) => b.count - a.count);
  const totalProviders = withCoords.reduce((sum, c) => sum + c.count, 0);
  const totalCities = withCoords.length;
  const top10 = withCoords.slice(0, 10);
  const catLabel = state._mapCategory === 'all' ? 'All services' : state._mapCategory;
  const subtitle = isUser()
    ? 'Explore where local pros are across Pakistan · ' + esc(catLabel)
    : 'Market intelligence · ' + esc(catLabel) + ' · see where providers are concentrated';
  return '<div class="view-inner">' +
    '<div class="view-title"><i class="fas fa-map-location-dot"></i>' + (isUser() ? 'Provider Map' : 'Market Map') + '</div>' +
    '<div class="view-sub">' + subtitle + '</div>' +
    '<div class="map-stats-row">' +
      '<div class="map-stat"><div class="lbl">Total providers</div><div class="val">' + totalProviders + '</div></div>' +
      '<div class="map-stat"><div class="lbl">Cities with providers</div><div class="val">' + totalCities + '</div></div>' +
      '<div class="map-stat"><div class="lbl">Available cities</div><div class="val">' + PAK_CITIES.length + '</div></div>' +
    '</div>' +
    '<div class="map-shell">' +
      '<div id="dpMap"></div>' +
    '</div>' +
    (top10.length ? '<div class="map-city-rank">' +
      '<div class="section-head" style="margin-top:24px;"><h3>' + (isUser() ? 'Top cities by providers' : 'Top cities by competition') + '</h3></div>' +
      top10.map((c, i) => '<div class="rank-row" onclick="window.jumpToCityOnMap(\'' + escJs(c.city) + '\')">' +
        '<div class="rank-num">' + (i+1) + '</div>' +
        '<div class="rank-name">' + esc(c.city) + '</div>' +
        '<div class="rank-count">' + c.count + ' pro' + (c.count === 1 ? '' : 's') + '</div>' +
      '</div>').join('') +
    '</div>' : '') +
  '</div>';
}

function initMap(){
  const el = $('dpMap');
  if (!el) return;
  if (!window.maplibregl){
    el.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-dim);font-size:calc(13px * var(--font-scale, 1));">Loading map engine…</div>';
    setTimeout(initMap, 400);
    return;
  }
  if (state._mapInstance){ try { state._mapInstance.remove(); } catch(e){} state._mapInstance = null; }

  const isDark = state.theme === 'dark';
  const styleUrl = isDark
    ? 'https://tiles.openfreemap.org/styles/dark'
    : 'https://tiles.openfreemap.org/styles/liberty';

  let map;
  try {
    map = new maplibregl.Map({
      container: 'dpMap',
      style: styleUrl,
      center: [69.3451, 30.3753],
      zoom: 4.8,
      attributionControl: true,
      maxZoom: 18,
      minZoom: 3,
      dragRotate: false,
      pitchWithRotate: false
    });
  } catch(err){
    console.error('[map] init failed:', err);
    el.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-dim);font-size:calc(13px * var(--font-scale, 1));padding:20px;text-align:center;">Map could not start. Check your connection and try again.</div>';
    return;
  }
  state._mapInstance = map;

  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 100, unit: 'metric' }), 'bottom-left');

  let _langTimer = null;
  map.on('styledata', () => {
    clearTimeout(_langTimer);
    _langTimer = setTimeout(() => {
      if (state._mapInstance === map) forceEnglishLabels(map);
    }, 150);
  });

  map.on('load', () => {
    forceEnglishLabels(map);
    drawMapMarkers(map);
  });

  // If the style fails to load within 8 seconds, show a fallback message.
  setTimeout(() => {
    if (state._mapInstance === map && !map.loaded()){
      // Style may still be loading — but if the canvas is still empty we hint at it.
      // Left as a soft hint; markers will render when style loads.
    }
  }, 8000);

  setTimeout(() => { try { map.resize(); } catch(e){} }, 200);
}
window.initMap = initMap;

function drawMapMarkers(map){
  if (!map) return;
  const data = getCityProviderData().filter(c => c.lat != null && c.lng != null);
  const bounds = new maplibregl.LngLatBounds();

  data.forEach(c => {
    const sz = c.count >= 16 ? 44 : c.count >= 6 ? 36 : 28;
    const cls = c.count >= 16 ? 'hot' : c.count >= 6 ? 'mild' : '';
    const el = document.createElement('div');
    el.className = 'marker-pin ' + cls;
    el.style.setProperty('--size', sz + 'px');
    el.style.width = sz + 'px';
    el.style.height = sz + 'px';
    el.style.borderRadius = '50%';
    el.style.background = cls === 'hot'
      ? 'linear-gradient(135deg,#ec4899,#f43f5e)'
      : cls === 'mild'
        ? 'linear-gradient(135deg,#f59e0b,#f97316)'
        : 'linear-gradient(135deg,#6366f1,#22d3ee)';
    el.style.color = '#fff';
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'center';
    el.style.fontWeight = '700';
    el.style.fontSize = '11px';
    el.style.fontFamily = "'Space Grotesk', monospace";
    el.style.border = '2px solid rgba(255,255,255,.9)';
    el.style.boxShadow = '0 4px 14px rgba(99,102,241,.7), 0 0 0 6px rgba(99,102,241,.12)';
    el.style.cursor = 'pointer';
    el.textContent = c.count;

    const svcPreview = c.services.slice(0, 3).map(s =>
      '<div style="display:flex;justify-content:space-between;gap:12px;margin-top:4px;">' +
        '<span style="color:var(--text-dim);font-size:calc(11px * var(--font-scale, 1));">' + esc(s.skill) + '</span>' +
        '<span style="color:var(--accent);font-size:calc(11px * var(--font-scale, 1));font-weight:600;">' + money(s.price) + '</span>' +
      '</div>'
    ).join('');
    const more = c.count > 3 ? '<div style="font-size:calc(10px * var(--font-scale, 1));color:var(--text-dim);margin-top:6px;">+ ' + (c.count - 3) + ' more providers</div>' : '';
    const cta = isUser()
      ? '<button class="primary" style="width:100%;margin-top:10px;padding:8px;font-size:calc(11.5px * var(--font-scale, 1));min-height:auto;" onclick="window.viewCityProviders(\'' + escJs(c.city) + '\')">' +
          '<i class="fas fa-list"></i> View all in ' + esc(c.city) +
        '</button>'
      : '<div style="font-size:calc(10.5px * var(--font-scale, 1));color:var(--text-dim);margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.10);">' +
          '<i class="fas fa-chart-simple"></i> Market intel — ' + c.count + ' competitor' + (c.count === 1 ? '' : 's') + ' in this city' +
        '</div>';
    const popupHtml =
      '<div>' +
        '<b style="font-size:calc(14px * var(--font-scale, 1));font-family:Space Grotesk,monospace;display:block;margin-bottom:4px;">' + esc(c.city) + '</b>' +
        '<div style="font-size:calc(11.5px * var(--font-scale, 1));color:var(--accent);font-weight:600;margin-bottom:6px;">' + c.count + ' provider' + (c.count === 1 ? '' : 's') + ' available</div>' +
        svcPreview + more + cta +
      '</div>';

    const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '260px', offset: sz / 2 + 4 })
      .setHTML(popupHtml);

    new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat([c.lng, c.lat])
      .setPopup(popup)
      .addTo(map);

    bounds.extend([c.lng, c.lat]);
  });

  if (data.length > 1){
    try { map.fitBounds(bounds, { padding: 60, maxZoom: 8 }); } catch(e){}
  } else if (data.length === 1){
    map.setCenter([data[0].lng, data[0].lat]);
    map.setZoom(8);
  }
}

window.jumpToCityOnMap = function(city){
  if (!city) return;
  const known = cityByName(city);
  if (!known){ showToast('City not found on map', true); return; }
  if (state._mapInstance){
    state._mapInstance.flyTo({ center: [known.lng, known.lat], zoom: 10, duration: 800 });
  }
};
window.viewCityProviders = function(city){
  if (!isUser()) return showToast('Only customers can browse providers', true);
  state.filters.city = city;
  state.currentCategory = 'all';
  navigate('home');
  setTimeout(() => showToast('Showing providers in ' + city), 100);
};

