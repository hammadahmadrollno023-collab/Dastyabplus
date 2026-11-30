window.dpUtils = {
  esc(s){ return String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); },
  fmt(n){ return 'Rs ' + Number(n||0).toLocaleString('en-PK'); }
};
window.escHtml = window.dpUtils.esc;
