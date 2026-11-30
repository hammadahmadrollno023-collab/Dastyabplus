'use strict';
(function(){
  const FONT_SCALE_KEY = 'dp_font_scale';
  const FONT_SCALES = [0.80, 0.88, 0.94, 1.0, 1.08, 1.18, 1.28, 1.40];
  let currentFontScaleIndex = 3; // default: 1.0 (100%)

  function getSavedScaleIndex(){
    try {
      const saved = parseFloat(localStorage.getItem(FONT_SCALE_KEY));
      if (!isNaN(saved) && saved >= 0.70 && saved <= 1.60){
        let bestDist = Infinity, bestIdx = 3;
        FONT_SCALES.forEach((s, idx) => {
          const d = Math.abs(s - saved);
          if (d < bestDist){ bestDist = d; bestIdx = idx; }
        });
        return bestIdx;
      }
    } catch(e){}
    return 3;
  }

  function applyFontScale(notify){
    const scale = FONT_SCALES[currentFontScaleIndex];
    document.documentElement.style.setProperty('--font-scale', scale);
    try { localStorage.setItem(FONT_SCALE_KEY, scale); } catch(e){}

    const percentText = Math.round(scale * 100) + '%';
    const label = document.getElementById('fontScaleLabel');
    if (label){
      label.textContent = percentText;
      label.title = 'Font size: ' + percentText + ' (Click to reset to 100%)';
    }
    const decBtn = document.getElementById('fontDecBtn');
    const incBtn = document.getElementById('fontIncBtn');
    if (decBtn) decBtn.disabled = (currentFontScaleIndex === 0);
    if (incBtn) incBtn.disabled = (currentFontScaleIndex === FONT_SCALES.length - 1);

    if (notify && window.showToast){
      window.showToast('Font size: ' + percentText + (currentFontScaleIndex === 3 ? ' (Default)' : ''), 'info');
    }

    if (window.updateHeaderHeightVar){
      window.updateHeaderHeightVar();
    }
  }

  window.adjustFontSize = function(delta){
    const next = currentFontScaleIndex + delta;
    if (next >= 0 && next < FONT_SCALES.length){
      currentFontScaleIndex = next;
      applyFontScale(true);
    }
  };

  window.resetFontSize = function(){
    currentFontScaleIndex = 3; // 100%
    applyFontScale(true);
  };

  window.initFontSize = function(){
    currentFontScaleIndex = getSavedScaleIndex();
    applyFontScale(false);
  };

  // Immediate execution for instant setup before render
  currentFontScaleIndex = getSavedScaleIndex();
  document.documentElement.style.setProperty('--font-scale', FONT_SCALES[currentFontScaleIndex]);
  if (document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', () => applyFontScale(false));
  } else {
    applyFontScale(false);
  }
})();
