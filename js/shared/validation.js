window.dpValidate = {
  email(e){ return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e||''); },
  phone(p){ return /^[0-9+\- ]{10,15}$/.test(p||''); }
};
