'use strict';
// Unified sign-up: ONE form for everybody. Every new account is a customer; providers upgrade later from inside the app.
let _busy = false;
let F = {};

document.addEventListener('DOMContentLoaded', () => {
  F.name = makeField({ input: 'signupName', hint: 'nameHint', idle: v => v ? v.length + '/30 characters' : 'Letters and spaces only (A–Z), 4 to 30 characters.', okText: 'Looks good',
    validate: V.name, filter: Filters.nameSpaces, removedMsg: 'Only letters and spaces are allowed — other characters were removed.' });
  F.email = makeField({ input: 'signupEmail', hint: 'emailHint', idle: 'e.g. name@gmail.com — letters, numbers and . _ % + - are fine.', okText: 'Valid email',
    validate: V.email, filter: Filters.email, removedMsg: 'That character is not allowed in an email — it was removed.' });
  F.mobile = makeField({ input: 'signupMobile', hint: 'mobileHint', idle: v => v ? v.length + '/11 digits' : 'Exactly 11 digits — e.g. 03001234567.', okText: 'Valid number',
    validate: v => V.phone(v), filter: el => Filters.digits(el, 11), removedMsg: 'Only digits (0–9) are allowed — other characters were removed.' });
  F.password = makeField({ input: 'signupPass', hint: 'passHint', idle: 'At least 8 characters.', okText: 'Password accepted',
    validate: V.password, onInput: () => F.confirm.touch() });
  F.confirm = makeField({ input: 'signupPass2', hint: 'pass2Hint', idle: 'Type the same password again.', okText: 'Passwords match',
    validate: v => V.confirm($('signupPass').value, v) });
  document.querySelector('.auth-form-wrap').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); signupUser(); } });
});

async function signupUser(){
  if (_busy) return;
  $('signupError').style.display = 'none';
  const order = ['name', 'email', 'mobile', 'password', 'confirm'];
  const results = order.map(k => [k, F[k].check()]);   // check() paints every field so all errors show at once
  const firstBad = results.find(r => !r[1]);
  if (firstBad){ F[firstBad[0]].el.focus(); return authError('signupError', 'Please fix the highlighted fields.'); }

  const btn = $('signupBtn');
  _busy = true; btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating account…';
  const name = F.name.el.value.trim().replace(/\s+/g, ' ');
  const email = F.email.el.value.trim().toLowerCase();
  const mobile = F.mobile.el.value.trim();
  const password = F.password.el.value;
  try {
    if (window.DP_Supabase) {
      window.DP_Supabase.signUp({ name, email, mobile, password }).catch(e => console.warn('[Supabase signUp]', e));
    }
    await api.post('/auth/signup', {
      name, email, mobile, password, confirmPassword: F.confirm.el.value
    });
    goToApp('Account created. Welcome, ' + name + '!');   // the server already signed the new user in -> straight to the home screen
  } catch(err){
    if (err && err.network && window.DP_Supabase) {
      try {
        const sbRes = await window.DP_Supabase.signUp({ name, email, mobile, password });
        if (sbRes && sbRes.ok) {
          LS.set('dp_offline_user', sbRes.user);
          goToApp('Account created (offline mode). Welcome, ' + name + '!');
          return;
        }
      } catch(e2) {}
    }
    const map = { name: 'name', email: 'email', mobile: 'mobile', password: 'password', confirmPassword: 'confirm' };
    let shown = false;
    Object.keys(err.fields || {}).forEach(k => { if (map[k] && F[map[k]]){ F[map[k]].setError(err.fields[k]); shown = true; } });
    authError('signupError', shown ? 'Please fix the highlighted fields.' : err.message);
    btn.disabled = false; btn.innerHTML = '<i class="fas fa-user-plus"></i> Create Account'; _busy = false;
  }
}
window.signupUser = signupUser;
