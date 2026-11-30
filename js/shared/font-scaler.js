window.adjustFontSize = function(d){
  let s = parseFloat(localStorage.getItem('dp_font_scale')||'1') + d*0.1;
  s = Math.max(0.8, Math.min(1.4, s));
  localStorage.setItem('dp_font_scale', s);
  document.documentElement.style.setProperty('--font-scale', s);
  let el = document.getElementById('fontScaleLabel'); if(el) el.textContent = Math.round(s*100)+'%';
};
window.resetFontSize = function(){ localStorage.setItem('dp_font_scale','1'); document.documentElement.style.setProperty('--font-scale','1'); let el=document.getElementById('fontScaleLabel'); if(el) el.textContent='100%'; };
