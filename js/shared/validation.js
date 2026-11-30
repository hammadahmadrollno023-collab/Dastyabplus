'use strict';
/* One source of truth for the validation rules, used by the sign-up form and the provider form.
   (The server re-checks every rule - these only give instant feedback.) */
const V = {
  EMAIL_RE: /^[A-Za-z0-9_%+\-]+(\.[A-Za-z0-9_%+\-]+)*@[A-Za-z0-9]([A-Za-z0-9\-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9\-]*[A-Za-z0-9])?)+$/,
  CNIC_RE: /^\d{5}-\d{7}-\d$/,
  // Each validator returns '' when the value is fine, otherwise the message shown under the field.
  name(v){
    if (!v) return 'User name is required.';
    v = v.trim().replace(/\s+/g, ' ');
    if (!/^[A-Za-z]+( [A-Za-z]+)*$/.test(v)) return 'Only letters (A–Z, a–z) and single spaces are allowed — no numbers or symbols.';
    if (v.length < 4) return 'User name must be at least 4 characters.';
    if (v.length > 30) return 'User name must be 30 characters or fewer.';
    return '';
  },
  fullName(v){
    v = (v || '').trim().replace(/\s+/g, ' ');
    if (!v) return 'Full name is required.';
    if (!/^[A-Za-z]+( [A-Za-z]+)*$/.test(v)) return 'Only letters and spaces are allowed.';
    if (v.length < 4) return 'Full name must be at least 4 characters.';
    if (v.length > 60) return 'Full name must be 60 characters or fewer.';
    return '';
  },
  email(v){
    if (!v) return 'Email is required.';
    if (/[^A-Za-z0-9@._%+\-]/.test(v)) return 'Only letters, numbers and . _ % + - @ are allowed in an email.';
    if (!V.EMAIL_RE.test(v)) return 'Enter a valid email, e.g. name@gmail.com.';
    if (v.length > 190) return 'Email is too long.';
    return '';
  },
  phone(v, o){
    o = o || {};
    if (!v) return o.optional ? '' : (o.label || 'Mobile number') + ' is required.';
    if (/\D/.test(v)) return 'Only digits (0–9) are allowed.';
    if (v.length !== 11) return 'Must be exactly 11 digits (e.g. 03001234567). You entered ' + v.length + '.';
    return '';
  },
  cnic(v){
    if (!v) return 'CNIC is required.';
    if (!V.CNIC_RE.test(v)) return 'CNIC must be 13 digits in the format 35202-1234567-1.';
    return '';
  },
  password(v){
    if (!v) return 'Password is required.';
    if (v.length < 8) return 'Password must be at least 8 characters.';
    if (v.length > 72) return 'Password must be 72 characters or fewer.';
    return '';
  },
  confirm(p, c){
    if (!c) return 'Please confirm your password.';
    if (p !== c) return 'Passwords do not match.';
    return '';
  }
};
window.V = V;

/* ---- input filters: silently drop characters that are not allowed (typing AND pasting). Return true if something was removed. ---- */
function stripTo(el, re, max, post){
  const original = el.value;
  let cleaned = original.replace(re, '');
  if (post) cleaned = post(cleaned);
  if (max) cleaned = cleaned.slice(0, max);
  if (cleaned === original) return false;
  const pos = Math.max(0, (el.selectionStart == null ? cleaned.length : el.selectionStart) - (original.length - cleaned.length));
  el.value = cleaned;
  try { el.setSelectionRange(pos, pos); } catch(e){}
  return true;
}
const Filters = {
  letters:       el => stripTo(el, /[^A-Za-z]/g, 30),
  nameSpaces:    el => stripTo(el, /[^A-Za-z ]/g, 30, s => s.replace(/^ +/, '').replace(/ {2,}/g, ' ')),
  lettersSpaces: (el, max) => stripTo(el, /[^A-Za-z ]/g, max || 60, s => s.replace(/^ +/, '').replace(/ {2,}/g, ' ')),
  digits:        (el, max) => stripTo(el, /\D/g, max),
  email: el => stripTo(el, /[^A-Za-z0-9@._%+\-]/g, 100, s => { const i = s.indexOf('@'); return i === -1 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/@/g, ''); }),
  // Fixed mask  *****-*******-*  : only digits are typed, the dashes are inserted automatically.
  cnic(el){
    const original = el.value;
    const raw = original.replace(/\D/g, '').slice(0, 13);
    let f = raw;
    if (raw.length > 5) f = raw.slice(0, 5) + '-' + raw.slice(5);
    if (raw.length > 12) f = raw.slice(0, 5) + '-' + raw.slice(5, 12) + '-' + raw.slice(12);
    const removed = /[^\d-]/.test(original) || original.replace(/\D/g, '').length > 13;
    if (f !== original){ el.value = f; try { el.setSelectionRange(f.length, f.length); } catch(e){} }
    return removed;
  }
};
window.Filters = Filters;
window.filterName = el => Filters.lettersSpaces(el, 30);   // profile name box (letters + spaces, max 30)

/* ---- showing the result under a field ---- */
// o: { err: message or '', show: bool (display the error), idle: text shown when empty/untouched, okText, note: transient "characters removed" message }
function paintField(input, hint, o){
  if (!input || !hint) return;
  const has = (input.value || '').length > 0;
  let msg, cls = 'field-hint', bad = false;
  if (o.note){ msg = o.note; cls += ' error-msg'; bad = true; }
  else if (o.err && o.show){ msg = o.err; cls += ' error-msg'; bad = true; }
  else if (!o.err && has){ msg = '✓ ' + (o.okText || 'Looks good'); cls += ' ok-msg'; }
  else msg = o.idle || '';
  input.classList.toggle('error', bad);
  if (bad) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  hint.textContent = msg;
  hint.className = cls;
}
window.paintField = paintField;

/* A self-contained field for static pages (sign-up): wires filter + validation + messages. */
function makeField(cfg){
  const el = $(cfg.input), hint = $(cfg.hint);
  let touched = false, note = '';
  function paint(){
    paintField(el, hint, { err: cfg.validate(el.value), show: touched, idle: typeof cfg.idle === 'function' ? cfg.idle(el.value) : cfg.idle, okText: cfg.okText, note });
  }
  el.addEventListener('input', () => { note = (cfg.filter && cfg.filter(el)) ? cfg.removedMsg : ''; paint(); if (cfg.onInput) cfg.onInput(); });
  el.addEventListener('blur', () => { touched = true; note = ''; paint(); });
  return {
    el, paint,
    check(){ touched = true; note = ''; paint(); return cfg.validate(el.value) === ''; },
    setError(msg){ touched = true; note = ''; paintField(el, hint, { err: msg, show: true }); },
    touch(){ if (touched) paint(); }
  };
}
window.makeField = makeField;
