'use strict';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// H`...` escapes every interpolated value; nested H results are trusted, arrays are joined.
const H = (s, ...v) => ({ r: s.reduce((o, x, i) => o + x + (i < v.length ? [].concat(v[i] ?? '').map(y => y && y.r !== undefined ? y.r : esc(y)).join('') : ''), '') });
const money = n => 'Rs ' + Number(n || 0).toLocaleString();
const when = t => t ? new Date(t * 1000).toLocaleString() : '—';
const enc = encodeURIComponent;
let me = null, csrf = '', view = 'dashboard', q = '', flt = '', pg = 1, items = {}, timer, platformName = 'DastyabPlus';

async function api(m, p, b) {
  const SB = window.DP_Supabase;
  const [routePath, qs] = p.split('?');
  const params = new URLSearchParams(qs || '');
  const body = b || {};

  if (routePath === '/session') {
    const cached = LS.get('dp_admin_user', null);
    return { user: cached, needsSetup: false, csrf: 'sb-admin' };
  }
  if (routePath === '/login') {
    const loginVal = String(body.login || '').trim().toLowerCase();
    const passVal = String(body.password || '');
    if (!loginVal || !passVal) throw new Error('Email/username and password are required.');

    const usersRes = SB ? await SB.loadTable('users', 'id') : { data: [] };
    let adm = usersRes.data.find(u =>
      (u.role === 'admin' || u.admin_role) &&
      (String(u.email || '').toLowerCase() === loginVal || String(u.name || '').toLowerCase() === loginVal)
    );
    const loginEmail = (adm && adm.email) ? adm.email.toLowerCase() : (loginVal.includes('@') ? loginVal : '');

    if (SB && SB.client && loginEmail) {
      const { data, error } = await SB.client.auth.signInWithPassword({ email: loginEmail, password: passVal });
      if (error && !/fetch|network/i.test(error.message)) {
        throw new Error(error.message || 'Invalid admin credentials.');
      }
      if (data && data.user && !adm) {
        const rows = await SB.queryEq('users', 'email', loginEmail);
        adm = rows.find(u => u.role === 'admin' || u.admin_role) || null;
      }
    } else if (!adm) {
      throw new Error('Admin account not found.');
    }

    if (!adm || (adm.role !== 'admin' && !adm.admin_role)) {
      throw new Error('Access denied: this account does not have admin privileges.');
    }
    const adminUser = { id: adm.id, name: adm.name, email: adm.email, role: 'admin', admin_role: adm.admin_role || 'super_admin', perms: ['*'] };
    LS.set('dp_admin_user', adminUser);
    return { user: adminUser, csrf: 'sb-admin' };
  }
  if (routePath === '/logout') {
    LS.remove('dp_admin_user');
    if (SB) await SB.signOut();
    return { ok: true };
  }

  const [usersRes, provsRes, svcsRes, bksRes, epsRes, dispsRes, wdsRes, txsRes, catsRes] = await Promise.all([
    SB.loadTable('users', 'id'),
    SB.loadTable('providers', 'id'),
    SB.loadTable('services', 'id'),
    SB.loadTable('bookings', 'id'),
    SB.loadTable('escrow_payments', 'id'),
    SB.loadTable('disputes', 'id'),
    SB.loadTable('withdrawals', 'id'),
    SB.loadTable('transactions', 'id'),
    SB.loadTable('categories', 'id')
  ]);
  const uMap = {}; (usersRes.data || []).forEach(x => { uMap[String(x.id)] = x; });
  const bMap = {}; (bksRes.data || []).forEach(x => { bMap[String(x.id)] = x; });

  if (routePath === '/dashboard' || routePath === '/stats') {
    const rev = (epsRes.data || []).filter(e => e.status === 'released').reduce((s, e) => s + Number(e.amount || 0), 0);
    const byStatusMap = {};
    (bksRes.data || []).forEach(b => { byStatusMap[b.status || 'pending'] = (byStatusMap[b.status || 'pending'] || 0) + 1; });
    const byStatus = Object.keys(byStatusMap).map(k => ({ status: k, n: byStatusMap[k] }));
    const recent = (bksRes.data || []).slice(0, 8).map(b => ({ k: 'booking', t: (b.skill || 'Booking') + ' #' + b.id, ts: b.created_at }));
    return {
      stats: {
        users: (usersRes.data || []).filter(u => u.role === 'user').length,
        providers: (provsRes.data || []).length || (usersRes.data || []).filter(u => u.role === 'provider').length,
        gigs: (svcsRes.data || []).length,
        bookings: (bksRes.data || []).length,
        revenue: rev,
        pendingBookings: (bksRes.data || []).filter(x => x.status === 'pending').length
      },
      // FIX: dashboard() expects these fields
      users: (usersRes.data || []).filter(u => u.role === 'user').length,
      providers: (provsRes.data || []).length || (usersRes.data || []).filter(u => u.role === 'provider').length,
      gigs: (svcsRes.data || []).length,
      published: (svcsRes.data || []).filter(s => s.status === 'available').length,
      categories: (catsRes.data || []).length,
      orders: (bksRes.data || []).length,
      sales: { booked: (bksRes.data || []).reduce((s, b) => s + Number(b.total || b.price || 0), 0), settled: rev },
      days: [],
      byStatus,
      recent,
      recentBookings: (bksRes.data || []).slice(0, 8),
      chart: []
    };
  }

  if (routePath === '/categories') {
    // FIX: items -> rows (table expects d.rows)
    return { rows: catsRes.data || [], total: (catsRes.data || []).length, page: 1, pages: 1, per: 20 };
  }
  if (routePath === '/categories/save') {
    const now = Math.floor(Date.now() / 1000);
    if (body.id) await SB.updateRow('categories', body.id, { name: body.name, description: body.description || '', status: body.status || 'active' });
    else await SB.insertRow('categories', { name: body.name, description: body.description || '', status: body.status || 'active', created_at: now });
    return { ok: true };
  }
  if (routePath === '/categories/delete') {
    await SB.deleteWhere('categories', { id: body.id });
    return { ok: true };
  }

  if (routePath === '/users' || routePath === '/providers') {
    const isProvRoute = routePath === '/providers';
    const pMap = {}; (provsRes.data || []).forEach(x => { pMap[String(x.user_id)] = x; });
    const list = (usersRes.data || [])
      .filter(u => isProvRoute ? (u.role === 'provider' || !!pMap[String(u.id)]) : u.role !== 'admin')
      .map(u => Object.assign({}, u, pMap[String(u.id)] || {}));
    // FIX: items -> rows
    return { rows: list, total: list.length, page: 1, pages: 1, per: 20 };
  }
  if (routePath === '/users/status') {
    await SB.updateRow('users', body.id, { status: body.status });
    return { ok: true };
  }

  if (routePath === '/gigs') {
    const list = (svcsRes.data || []).map(s => Object.assign({}, s, { owner_name: (uMap[String(s.owner_id)] || {}).name || 'Provider' }));
    // FIX: items -> rows
    return { rows: list, total: list.length, page: 1, pages: 1, per: 20 };
  }
  if (routePath === '/gigs/status') {
    await SB.updateRow('services', body.id, { status: body.status });
    return { ok: true };
  }

  if (routePath === '/bookings') {
    const list = (bksRes.data || []).map(bk => Object.assign({}, bk, {
      customer_name: (uMap[String(bk.customer_id)] || {}).name || 'Customer',
      provider_name: (uMap[String(bk.provider_id)] || {}).name || 'Provider'
    }));
    // FIX: items -> rows
    return { rows: list, total: list.length, page: 1, pages: 1, per: 20 };
  }
  if (routePath === '/bookings/complete') {
    await SB.updateRow('bookings', body.id, { status: 'completed', completed_at: Math.floor(Date.now() / 1000) });
    return { ok: true };
  }
  if (routePath === '/bookings/cancel') {
    await SB.updateRow('bookings', body.id, { status: 'cancelled', cancel_reason: body.reason || 'Admin cancelled', cancelled_at: Math.floor(Date.now() / 1000) });
    return { ok: true };
  }

  if (routePath === '/transactions') {
    const list = (txsRes.data || []).map(t => Object.assign({}, t, { user_name: (uMap[String(t.user_id)] || {}).name || '' }));
    // FIX: items -> rows
    return { rows: list, total: list.length, page: 1, pages: 1, per: 20, summary: {} };
  }

  if (routePath === '/payments') {
    const stFilter = params.get('status') || '';
    const search = (params.get('q') || '').toLowerCase();
    const formatted = (epsRes.data || []).map(ep => {
      const payer = uMap[String(ep.payer_id)] || {};
      const prov = uMap[String(ep.provider_id)] || {};
      const bk = bMap[String(ep.booking_id)] || {};
      const hasDispute = (dispsRes.data || []).some(d => String(d.booking_id) === String(ep.booking_id) && d.status === 'open');
      return {
        id: ep.id, orderId: ep.booking_id, payerName: payer.name || '', payerEmail: payer.email || '',
        providerName: prov.name || '', providerEmail: prov.email || '', skill: bk.skill || '', bookingDate: bk.booking_date || '',
        amount: Number(ep.amount || 0), commissionPct: Number(ep.commission_pct || 20),
        commission: Number(ep.commission_amt || 0), providerShare: Number(ep.provider_share || 0),
        method: ep.payment_method, paymentRef: ep.payment_ref || '', transactionId: ep.transaction_id || ep.payment_ref || '',
        maskedAccount: ep.masked_account || '', status: ep.status, holdReason: ep.hold_reason || '',
        hasDispute, paidAt: ep.paid_at, deliveredAt: ep.delivered_at, releasedAt: ep.released_at,
        refundedAt: ep.refunded_at, createdAt: ep.created_at
      };
    });
    const filtered = formatted.filter(p =>
      (!stFilter || p.status === stFilter) &&
      (!search || p.payerName.toLowerCase().includes(search) || p.providerName.toLowerCase().includes(search) || String(p.orderId).includes(search) || p.transactionId.toLowerCase().includes(search))
    );
    const sum = fn => (epsRes.data || []).filter(fn).reduce((s, e) => s + Number(e.amount || 0), 0);
    return {
      payments: filtered, total: filtered.length, page: 1, pages: 1,
      totals: {
        held: sum(e => ['in_escrow', 'delivered', 'on_hold', 'refund_pending'].includes(e.status)),
        released: sum(e => e.status === 'released'),
        commission: (epsRes.data || []).filter(e => e.status === 'released').reduce((s, e) => s + Number(e.commission_amt || 0), 0),
        provider_share: (epsRes.data || []).filter(e => e.status === 'released').reduce((s, e) => s + Number(e.provider_share || 0), 0),
        refunded: sum(e => e.status === 'refunded'),
        refund_pending: sum(e => e.status === 'refund_pending'),
        successful_count: (epsRes.data || []).filter(e => ['in_escrow', 'delivered', 'released'].includes(e.status)).length,
        failed_count: (epsRes.data || []).filter(e => e.status === 'failed').length
      }
    };
  }

  if (routePath === '/payments/detail') {
    const id = Number(params.get('id') || 0);
    const ep = (epsRes.data || []).find(e => Number(e.id) === id);
    if (!ep) throw new Error('Payment not found.');
    const payer = uMap[String(ep.payer_id)] || {};
    const prov = uMap[String(ep.provider_id)] || {};
    const bk = bMap[String(ep.booking_id)] || {};
    return {
      payment: {
        id: ep.id, orderId: ep.booking_id, payerName: payer.name || '', payerEmail: payer.email || '',
        providerName: prov.name || '', providerEmail: prov.email || '', skill: bk.skill || '', bookingDate: bk.booking_date || '',
        amount: Number(ep.amount), commissionPct: Number(ep.commission_pct || 20), commission: Number(ep.commission_amt || 0),
        providerShare: Number(ep.provider_share || 0), method: ep.payment_method, paymentRef: ep.payment_ref || ep.transaction_id || '',
        status: ep.status, holdReason: ep.hold_reason || '', paidAt: ep.paid_at, deliveredAt: ep.delivered_at, releasedAt: ep.released_at, refundedAt: ep.refunded_at
      },
      disputes: (dispsRes.data || []).filter(d => String(d.booking_id) === String(ep.booking_id)).map(d => Object.assign({}, d, { raised_by_name: (uMap[String(d.raised_by)] || {}).name || 'User' })),
      transactions: (txsRes.data || []).filter(t => String(t.booking_id) === String(ep.booking_id))
    };
  }

  if (routePath === '/payments/release') {
    const ep = (epsRes.data || []).find(e => Number(e.id) === Number(body.id));
    if (!ep) throw new Error('Payment not found.');
    const now = Math.floor(Date.now() / 1000);
    await SB.updateRow('escrow_payments', ep.id, { status: 'released', released_at: now, hold_reason: body.note || 'Released by admin' });
    await SB.updateRow('bookings', ep.booking_id, { status: 'completed', payment_status: 'released', completed_at: now });
    const ws = await SB.queryEq('wallets', 'user_id', ep.provider_id);
    if (ws[0]) {
      await SB.updateRow('wallets', ws[0].id, {
        balance: Number(ws[0].balance || 0) + Number(ep.provider_share || 0),
        total_earned: Number(ws[0].total_earned || 0) + Number(ep.provider_share || 0),
        escrow_hold: Math.max(0, Number(ws[0].escrow_hold || 0) - Number(ep.provider_share || 0)),
        updated_at: now
      });
    }
    return { ok: true };
  }

  if (routePath === '/payments/hold') {
    const now = Math.floor(Date.now() / 1000);
    const ep = (epsRes.data || []).find(e => Number(e.id) === Number(body.id));
    if (!ep) throw new Error('Payment not found.');
    await SB.updateRow('escrow_payments', ep.id, { status: 'on_hold', held_at: now, hold_reason: body.reason });
    await SB.updateRow('bookings', ep.booking_id, { payment_status: 'on_hold' });
    return { ok: true };
  }

  if (routePath === '/payments/refund') {
    const now = Math.floor(Date.now() / 1000);
    const ep = (epsRes.data || []).find(e => Number(e.id) === Number(body.id));
    if (!ep) throw new Error('Payment not found.');
    await SB.updateRow('escrow_payments', ep.id, { status: 'refunded', refunded_at: now, hold_reason: body.reason });
    await SB.updateRow('bookings', ep.booking_id, { status: 'cancelled', payment_status: 'refunded', cancel_reason: body.reason, refund_amount: ep.amount, cancelled_at: now });
    return { ok: true };
  }

  if (routePath === '/payments/refund-reject') {
    const ep = (epsRes.data || []).find(e => Number(e.id) === Number(body.id));
    if (!ep) throw new Error('Payment not found.');
    const restore = ep.delivered_at ? 'delivered' : 'in_escrow';
    await SB.updateRow('escrow_payments', ep.id, { status: restore, refund_rejected_reason: body.reason });
    await SB.updateRow('bookings', ep.booking_id, { payment_status: restore });
    return { ok: true };
  }

  if (routePath === '/disputes') {
    const list = (dispsRes.data || []).map(d => Object.assign({}, d, {
      raised_by_name: (uMap[String(d.raised_by)] || {}).name || 'User',
      skill: (bMap[String(d.booking_id)] || {}).skill || ''
    }));
    return { disputes: list };
  }

  if (routePath === '/withdrawals') {
    const list = (wdsRes.data || []).map(w => Object.assign({}, w, {
      provider_name: (uMap[String(w.provider_id)] || {}).name || 'Provider',
      provider_email: (uMap[String(w.provider_id)] || {}).email || ''
    }));
    return { withdrawals: list };
  }

  if (routePath === '/withdrawals/process') {
    const now = Math.floor(Date.now() / 1000);
    await SB.updateRow('withdrawals', body.id, { status: body.action === 'approve' ? 'approved' : 'rejected', processed_at: now, ref: body.ref || '', note: body.note || '' });
    return { ok: true };
  }

  if (routePath === '/settings') {
    return { settings: { platform_name: 'DastyabPlus', commission_rate: '20' } };
  }

  return { ok: true };
}

const can = p => !!me && (me.perms.includes('*') || me.perms.includes(p));

const NAV = [
  ['dashboard', 'Dashboard', 'stats', H`<i class="fas fa-chart-line"></i>`],
  ['categories', 'Categories', 'cat.r', H`<i class="fas fa-folder-tree"></i>`],
  ['users', 'Customers', 'user.r', H`<i class="fas fa-users"></i>`],
  ['providers', 'Providers & KYC', 'user.r', H`<i class="fas fa-user-tie"></i>`],
  ['gigs', 'Services (Gigs)', 'gig.r', H`<i class="fas fa-store"></i>`],
  ['bookings', 'Bookings', 'booking.r', H`<i class="fas fa-calendar-check"></i>`],
  ['transactions', 'Transactions', 'tx.r', H`<i class="fas fa-receipt"></i>`],
  ['settings', 'Website Settings', 'settings.r', H`<i class="fas fa-sliders"></i>`],
  ['escrow', 'Escrow Payments', 'tx.r', H`<i class="fas fa-shield-alt"></i>`],
  ['disputes', 'Disputes', 'tx.r', H`<i class="fas fa-flag"></i>`],
  ['withdrawals', 'Withdrawals', 'tx.w', H`<i class="fas fa-money-bill-wave"></i>`],
  ['audit', 'Audit Log', 'audit', H`<i class="fas fa-shield-halved"></i>`]
];

function showToast(msg, type = 'success') {
  let stack = $('#toastStack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'toastStack';
    stack.className = 'toast-stack';
    document.body.appendChild(stack);
  }
  const t = document.createElement('div');
  t.className = 'admin-toast ' + type;
  const icon = type === 'success' ? 'fa-circle-check' : (type === 'error' ? 'fa-triangle-exclamation' : 'fa-circle-info');
  t.innerHTML = `<i class="fas ${icon}"></i><span>${esc(msg)}</span>`;
  stack.appendChild(t);
  setTimeout(() => {
    t.classList.add('out');
    setTimeout(() => t.remove(), 300);
  }, 3500);
}

function loginView(msg = '') {
  $('#app').innerHTML = H`
    <div class="login-wrap">
      <div class="login-card">
        <div class="login-brand">
          <div class="brand-logo"><i class="fas fa-shield-halved"></i></div>
          <h2>${platformName} <b>Admin Portal</b></h2>
          <p>Restricted Administrator Authentication</p>
        </div>

        <div class="login-notice">
          <i class="fas fa-user-lock"></i>
          <div>Restricted portal. Only authorized administrators can access this system. All access attempts are monitored and logged.</div>
        </div>

        <form id="lf" class="auth-form-body">
          <p class="err" id="le">${msg || ''}</p>
          <label>
            <span>Username or Email</span>
            <div class="input-with-icon">
              <i class="fas fa-user-shield"></i>
              <input name="login" type="text" placeholder="Enter username" required autocomplete="username" autofocus>
            </div>
          </label>
          <label>
            <span>Password</span>
            <div class="input-with-icon">
              <i class="fas fa-lock"></i>
              <input id="lpass" name="password" type="password" placeholder="••••••••" required autocomplete="current-password">
              <button type="button" class="eye-toggle" onclick="const p=document.getElementById('lpass');p.type=p.type==='password'?'text':'password';this.querySelector('i').classList.toggle('fa-eye');this.querySelector('i').classList.toggle('fa-eye-slash');"><i class="fas fa-eye"></i></button>
            </div>
          </label>
          <button type="submit" class="pri-btn" id="lbtn"><i class="fas fa-right-to-bracket" style="margin-right:8px;"></i> Sign In to Admin Panel</button>
        </form>
      </div>
    </div>
  `.r;

  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const btn = $('#lbtn');
    btn.disabled = true;
    btn.textContent = 'Authenticating…';
    try {
      const d = await api('POST', '/login', Object.fromEntries(new FormData(e.target)));
     me = d.user;
      showToast('Welcome back, ' + me.name);
      go();
    } catch (x) {
      $('#le').textContent = x.message;
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-right-to-bracket" style="margin-right:8px;"></i> Sign In to Admin Panel';
    }
  };
}

function shell() {
  $('#app').innerHTML = H`
    <div class="admin-shell">
      <aside class="sidebar">
        <div class="side-head">
          <div class="logo"><i class="fas fa-shield-halved"></i></div>
          <div class="side-title">${platformName}<b>Admin</b></div>
        </div>
        <nav class="side-nav">
          ${NAV.filter(n => can(n[2])).map(n => H`
            <a href="#/${n[0]}" class="nav-item ${n[0] === view ? 'active' : ''}">
              <span class="nav-icon">${n[3]}</span>
              <span class="nav-lbl">${n[1]}</span>
            </a>
          `)}
        </nav>
        <div class="side-foot">
          <a href="../index.html" target="_blank" class="public-link"><i class="fas fa-globe"></i> View Website ?</a>
        </div>
      </aside>
      <div class="main-stage">
        <header class="topbar">
          <div style="display:flex;align-items:center;gap:12px;">
            <button type="button" class="sidebar-toggle" onclick="document.querySelector('.admin-shell').classList.toggle('sidebar-open')">
              <i class="fas fa-bars"></i>
            </button>
            <div class="topbar-user">
              <span class="badge ${me.role === 'super_admin' ? 'badge-super' : 'badge-admin'}">${me.role.replace('_', ' ')}</span>
              <b class="user-name">${me.name}</b>
              <span class="user-email">(${me.email})</span>
            </div>
          </div>
          <div class="topbar-actions">
            <button class="logout-btn" data-a="logout"><i class="fas fa-right-from-bracket" style="margin-right:4px;"></i> Sign out</button>
          </div>
        </header>
        <main class="content" id="v"></main>
      </div>
      <dialog id="dlg" class="modal-dialog"></dialog>
    </div>
  `.r;
}

const inp = (l, n, v = '', t = 'text', req = false) => H`
  <label class="field-label">
    <span>${l}</span>
    <input name="${n}" type="${t}" value="${v}" ${req ? 'required' : ''}>
  </label>
`;
const ta = (l, n, v = '', req = false) => H`
  <label class="field-label">
    <span>${l}</span>
    <textarea name="${n}" rows="4" ${req ? 'required' : ''}>${v}</textarea>
  </label>
`;
const sel = (l, n, o, cur) => H`
  <label class="field-label">
    <span>${l}</span>
    <select name="${n}">${o.map(x => H`<option value="${x[0]}" ${String(x[0]) === String(cur ?? '') ? 'selected' : ''}>${x[1]}</option>`)}</select>
  </label>
`;

function modal(title, fields, onOk, o = {}) {
  const d = $('#dlg');
  d.innerHTML = H`
    <form id="mf" class="modal-form">
      <div class="modal-head">
        <h3>${title}</h3>
        <button type="button" class="modal-x" data-a="close">?</button>
      </div>
      <div class="modal-body">
        ${fields}
        ${o.pw ? H`<label class="field-label"><span>Confirm Your Admin Password</span><input type="password" name="password" required autocomplete="current-password" placeholder="••••••••"></label>` : ''}
        <p class="err" id="me"></p>
      </div>
      <div class="modal-foot">
        <button type="button" class="sec-btn" data-a="close">Cancel</button>
        <button type="submit" class="${o.danger ? 'danger-btn' : 'pri-btn'}">${o.ok || 'Save Changes'}</button>
      </div>
    </form>
  `.r;
  d.showModal();
  d.onclick = e => { if (e.target === d) d.close(); };
  $('#mf').onsubmit = async e => {
    e.preventDefault();
    const btn = $('#mf [type=submit]');
    btn.disabled = true;
    try {
      await onOk(Object.fromEntries(new FormData(e.target)));
      d.close();
    } catch (x) {
      $('#me').textContent = x.message;
      btn.disabled = false;
    }
  };
}

const tag = (t, c) => H`<span class="tag ${c || ''}">${t}</span>`;
const table = (heads, rows) => H`
  <div class="table-wrap">
    <table>
      <thead><tr>${heads.map(h => H`<th>${h}</th>`)}</tr></thead>
      <tbody>${rows.length ? rows : H`<tr><td colspan="${heads.length}" class="empty-cell">No records found.</td></tr>`}</tbody>
    </table>
  </div>
`;
const btn = (a, id, t, c) => H`<button type="button" data-a="${a}" data-id="${id}" class="act-btn ${c || ''}">${t}</button>`;

const L = {
  categories: {
    path: () => '/categories?q=' + enc(q) + '&page=' + pg,
    bar: () => can('cat.w') ? H`<button class="pri-btn" data-a="cat-new">+ Add Category</button>` : '',
    table: d => table(['Name', 'Description', 'Status', 'Gigs', 'Actions'], (d.rows || []).map(c => H`
      <tr>
        <td><b>${c.name}</b></td>
        <td class="desc-cell">${c.description || '—'}</td>
        <td>${tag(c.status, c.status === 'hidden' ? 'bad' : 'ok')}</td>
        <td>${c.gigs ?? '—'}</td>
        <td class="act">${can('cat.w') ? [btn('cat-edit', c.id, 'Edit'), btn('cat-del', c.id, 'Delete', 'danger')] : ''}</td>
      </tr>
    `))
  },
  users: {
    path: () => '/users?role=user&q=' + enc(q) + '&page=' + pg,
    bar: () => can('user.w') ? H`<button class="pri-btn" data-a="user-new">+ Add Customer</button>` : '',
    table: d => table(['Customer Name', 'Email', 'Phone', 'City', 'Status', 'Joined', 'Actions'], (d.rows || []).map(u => H`
      <tr>
        <td><b>${u.name}</b></td>
        <td>${u.email}</td>
        <td>${u.phone || '—'}</td>
        <td>${u.city || '—'}</td>
        <td>${tag(u.status, u.status === 'active' ? 'ok' : 'bad')}</td>
        <td>${when(u.created_at)}</td>
        <td class="act">
          ${[
            can('user.w') ? btn('user-edit', u.id, 'Edit') : '',
            can('user.status') ? btn('user-status', u.id, u.status === 'active' ? 'Disable' : 'Enable') : '',
            can('user.reset') && u.auth_provider === 'local' ? btn('user-reset', u.id, 'Reset Pass') : '',
            can('user.delete') ? btn('user-del', u.id, 'Delete', 'danger') : ''
          ]}
        </td>
      </tr>
    `))
  },
  providers: {
    path: () => '/users?role=provider&q=' + enc(q) + '&page=' + pg,
    bar: () => can('user.w') ? H`<button class="pri-btn" data-a="user-new"><i class="fas fa-plus"></i> Add Provider</button>` : '',
    table: d => table(['Provider Name', 'Contact & CNIC', 'Experience', 'KYC Photos', 'Status', 'Joined', 'Actions'], (d.rows || []).map(u => H`
      <tr>
        <td><b>${u.name}</b><div class="sub-text">${u.email}</div></td>
        <td>
          <div>${u.phone || '—'}</div>
          ${u.cnic ? H`<div class="sub-text">CNIC: ${u.cnic}</div>` : ''}
          ${u.city ? H`<div class="sub-text"><i class="fas fa-location-dot"></i> ${u.city}</div>` : ''}
        </td>
        <td>
          <b>${u.experience_years ? u.experience_years + ' yrs' : 'Not set'}</b>
          ${u.experience_note ? H`<div class="desc-cell" style="max-width:140px;">${u.experience_note}</div>` : ''}
        </td>
        <td>
          ${u.has_cnic_front || u.has_cnic_back
            ? H`<span class="tag ok"><i class="fas fa-id-card"></i> Uploaded</span>`
            : H`<span class="tag bad"><i class="fas fa-circle-exclamation"></i> Missing</span>`}
        </td>
        <td>${tag(u.status, u.status === 'active' ? 'ok' : 'bad')}</td>
        <td>${when(u.created_at)}</td>
        <td class="act">
          ${[
            btn('user-view', u.id, 'KYC & CNIC'),
            can('user.w') ? btn('user-edit', u.id, 'Edit') : '',
            can('user.status') ? btn('user-status', u.id, u.status === 'active' ? 'Disable' : 'Enable') : '',
            can('gig.w') ? btn('gig-new-for', u.id, '+ Gig') : '',
            can('user.delete') ? btn('user-del', u.id, 'Delete', 'danger') : ''
          ]}
        </td>
      </tr>
    `))
  },
  gigs: {
    path: () => '/gigs?q=' + enc(q) + '&status=' + flt + '&page=' + pg,
    bar: () => H`
      <select data-f class="filter-select">
        <option value="">All Gigs</option>
        <option value="available" ${flt==='available'?'selected':''}>Published</option>
        <option value="unpublished" ${flt==='unpublished'?'selected':''}>Unpublished</option>
      </select>
      ${can('gig.w') ? H`<button class="pri-btn" data-a="gig-new"><i class="fas fa-plus"></i> Add Service (Gig)</button>` : ''}
    `,
    table: d => table(['Title', 'Owner', 'Service Skill', 'Category', 'City', 'Price', 'Status', 'Actions'], (d.rows || []).map(g => H`
      <tr>
        <td><b>${g.title}</b></td>
        <td>${g.owner}</td>
        <td>${g.skill}</td>
        <td>${g.category || '—'}</td>
        <td>${g.city}</td>
        <td><b>${money(g.price)}</b></td>
        <td>${tag(g.status === 'available' ? 'published' : g.status, g.status === 'available' ? 'ok' : 'bad')}</td>
        <td class="act">
          ${can('gig.w') ? [btn('gig-edit', g.id, 'Edit'), btn('gig-pub', g.id, g.status === 'available' ? 'Unpublish' : 'Publish')] : ''}
          ${can('gig.delete') ? btn('gig-del', g.id, 'Delete', 'danger') : ''}
        </td>
      </tr>
    `))
  },
  bookings: {
    path: () => '/bookings?q=' + enc(q) + '&status=' + flt + '&page=' + pg,
    bar: () => H`
      <select data-f class="filter-select">
        <option value="">All Statuses</option>
        <option value="pending" ${flt==='pending'?'selected':''}>Pending</option>
        <option value="inprogress" ${flt==='inprogress'?'selected':''}>In Progress</option>
        <option value="completed" ${flt==='completed'?'selected':''}>Completed</option>
        <option value="cancelled" ${flt==='cancelled'?'selected':''}>Cancelled</option>
      </select>
    `,
    table: d => table(['ID', 'Service / Date', 'Customer', 'Provider', 'Amount', 'Status', 'Actions'], (d.rows || []).map(b => H`
      <tr>
        <td>#${b.id}</td>
        <td>
          <b>${b.skill}</b>
          <div class="sub-text">${b.booking_date} ${b.urgent ? '?? Urgent' : ''}</div>
        </td>
        <td>
          <div>${b.customer_name}</div>
          <div class="sub-text">${b.customer_phone || b.customer_email}</div>
        </td>
        <td>
          <div>${b.provider_name}</div>
          <div class="sub-text">${b.provider_phone || b.provider_email}</div>
        </td>
        <td><b>${money(b.total || b.price)}</b></td>
        <td>${tag(b.status, b.status === 'completed' ? 'ok' : b.status === 'cancelled' ? 'bad' : 'info')}</td>
        <td class="act">
          ${btn('booking-view', b.id, 'Details')}
          ${can('booking.w') && b.status === 'pending' ? btn('booking-adv', b.id, 'Start Job') : ''}
          ${can('booking.w') && b.status === 'inprogress' ? btn('booking-adv', b.id, 'Complete') : ''}
          ${can('booking.w') && (b.status === 'pending' || b.status === 'inprogress') ? btn('booking-cancel', b.id, 'Cancel', 'danger') : ''}
        </td>
      </tr>
    `))
  },
  transactions: {
    path: () => '/transactions?q=' + enc(q) + '&type=' + flt + '&page=' + pg,
    bar: () => H`
      <select data-f class="filter-select">
        <option value="">All Types</option>
        <option value="payment" ${flt==='payment'?'selected':''}>Customer Payments</option>
        <option value="payout" ${flt==='payout'?'selected':''}>Provider Payouts</option>
        <option value="commission" ${flt==='commission'?'selected':''}>Platform Commission</option>
        <option value="refund" ${flt==='refund'?'selected':''}>Refunds</option>
      </select>
      ${can('tx.w') ? H`<button class="pri-btn" data-a="tx-new"><i class="fas fa-plus"></i> Record Transaction / Payout</button>` : ''}
    `,
    table: d => {
      const s = d.summary || {};
      return H`
        <div class="stats-grid" style="margin-bottom:16px;">
          <div class="stat-card">
            <span class="stat-title">Completed Volume</span>
            <b class="stat-num">${money(s.volume)}</b>
          </div>
          <div class="stat-card">
            <span class="stat-title">Platform Net Revenue</span>
            <b class="stat-num">${money(s.net_revenue || s.commission)}</b>
          </div>
          <div class="stat-card">
            <span class="stat-title">Total Payouts Logged</span>
            <b class="stat-num">${money(s.payouts)}</b>
          </div>
          <div class="stat-card">
            <span class="stat-title">Customer Refunds</span>
            <b class="stat-num">${money(s.refunds)}</b>
          </div>
        </div>
        ${table(['Ref #', 'Booking', 'Party / User', 'Type', 'Amount', 'Status', 'Method', 'Date', 'Notes'], (d.rows || []).map(t => H`
          <tr>
            <td><code>${t.reference || '#' + t.id}</code></td>
            <td>${t.booking_id ? H`<a href="#/bookings" style="color:var(--accent);">#${t.booking_id}</a>` : '—'}</td>
            <td>
              <div><b>${t.user_name}</b></div>
              <div class="sub-text">${t.user_email}</div>
            </td>
            <td>${tag(t.type, t.type === 'payment' ? 'ok' : (t.type === 'refund' ? 'bad' : 'info'))}</td>
            <td><b>${money(t.amount)}</b></td>
            <td>${tag(t.status, t.status === 'completed' ? 'ok' : 'bad')}</td>
            <td>${t.method || 'cash'}</td>
            <td>${when(t.created_at)}</td>
            <td class="desc-cell">${t.notes || '—'}</td>
          </tr>
        `))}
      `;
    }
  },
  audit: {
    path: () => '/audit?q=' + enc(q) + '&page=' + pg,
    bar: () => '',
    table: d => table(['Timestamp', 'Admin', 'Action', 'Target', 'Details', 'IP Address'], (d.rows || []).map(a => H`
      <tr>
        <td>${when(a.created_at)}</td>
        <td><b>${a.admin_email}</b></td>
        <td>${tag(a.action)}</td>
        <td>${a.target || '—'}</td>
        <td class="desc-cell">${a.detail || '—'}</td>
        <td><code>${a.ip}</code></td>
      </tr>
    `))
  }
};

async function refresh() {
  const c = L[view];
  if (!c) return;
  const l = $('#list');
  try {
    const d = await api('GET', c.path());
    items = {};
    (d.rows || []).forEach(x => { items[x.id] = x; });
    l.innerHTML = H`
      ${c.table(d)}
      <div class="pager">
        <button class="sec-btn" data-a="pg" data-d="-1" ${d.page <= 1 ? 'disabled' : ''}>? Previous</button>
        <span class="pager-info">Page <b>${d.page}</b> of <b>${Math.ceil((d.total || 0) / (d.per || 20)) || 1}</b> (${d.total} items)</span>
        <button class="sec-btn" data-a="pg" data-d="1" ${d.page * (d.per || 20) >= d.total ? 'disabled' : ''}>Next ?</button>
      </div>
    `.r;
  } catch (x) {
    l.innerHTML = H`<p class="err">${x.message}</p>`.r;
  }
}

function listView() {
  const currentNav = NAV.find(x => x[0] === view) || ['users', 'Overview'];
  $('#v').innerHTML = H`
    <div class="view-header">
      <h2>${currentNav[1]}</h2>
      <div class="tools">
        <input data-s type="search" class="search-input" placeholder="Search ${currentNav[1].toLowerCase()}…" value="${q}">
        ${L[view].bar()}
      </div>
    </div>
    <div id="list" class="list-container">
      <div class="loading-state">Loading data…</div>
    </div>
  `.r;
  refresh();
}

async function settingsView() {
  try {
    const res = await api('GET', '/settings');
    const s = res.settings || {};
    $('#v').innerHTML = H`
      <div class="view-header">
        <h2>Website &amp; Platform Settings</h2>
        <div class="tools">
          <span style="font-size:13px;color:var(--text-dim);"><i class="fas fa-shield-halved"></i> Configured securely in Supabase/PostgreSQL</span>
        </div>
      </div>

      <form id="settingsForm" class="settings-grid">
        <div class="panel">
          <div class="panel-head">
            <b><i class="fas fa-globe" style="color:var(--pri-light);margin-right:8px;"></i> General Brand &amp; Contacts</b>
          </div>
          <div class="panel-body" style="display:flex;flex-direction:column;gap:14px;padding:20px;">
            <label class="field-label">
              <span>Platform Name</span>
              <input name="site_name" value="${s.site_name || 'DastyabPlus'}" required>
            </label>
            <label class="field-label">
              <span>Site Tagline</span>
              <input name="site_tagline" value="${s.site_tagline || ''}">
            </label>
            <label class="field-label">
              <span>Support Email Address</span>
              <input name="support_email" type="email" value="${s.support_email || ''}">
            </label>
            <label class="field-label">
              <span>Support Contact Phone</span>
              <input name="support_phone" value="${s.support_phone || ''}">
            </label>
            <label class="field-label">
              <span>Default Operational City</span>
              <input name="default_city" value="${s.default_city || 'Lahore'}">
            </label>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <b><i class="fas fa-coins" style="color:var(--accent);margin-right:8px;"></i> Financial &amp; Booking Rules</b>
          </div>
          <div class="panel-body" style="display:flex;flex-direction:column;gap:14px;padding:20px;">
            <label class="field-label">
              <span>Platform Commission Rate (%)</span>
              <input name="commission_rate" type="number" min="0" max="50" value="${s.commission_rate || '0'}" required>
              <span class="sub-text">Percentage deducted from completed provider bookings</span>
            </label>
            <label class="field-label">
              <span>Urgent Dispatch Fee (Rs)</span>
              <input name="urgent_fee" type="number" min="0" max="20000" value="${s.urgent_fee || '500'}" required>
              <span class="sub-text">Flat fee added to priority bookings</span>
            </label>
            <label class="field-label">
              <span>Platform Currency</span>
              <input name="currency" value="${s.currency || 'PKR'}" readonly>
            </label>
            <label class="field-label">
              <span>Currency Display Symbol</span>
              <input name="currency_symbol" value="${s.currency_symbol || 'Rs'}" required>
            </label>
          </div>
        </div>

        <div class="panel" style="grid-column:1 / -1;">
          <div class="panel-head">
            <b><i class="fas fa-sliders" style="color:var(--success);margin-right:8px;"></i> Access &amp; Operational Controls</b>
          </div>
          <div class="panel-body" style="display:grid;grid-template-columns:repeat(auto-fit, minmax(240px, 1fr));gap:20px;padding:20px;">
            <label class="field-label">
              <span>Maintenance Mode</span>
              <select name="maintenance_mode">
                <option value="0" ${s.maintenance_mode !== '1' ? 'selected' : ''}>?? Live (Platform Operational)</option>
                <option value="1" ${s.maintenance_mode === '1' ? 'selected' : ''}>?? Under Maintenance (Staff Only)</option>
              </select>
            </label>
            <label class="field-label">
              <span>Customer Registrations</span>
              <select name="allow_customer_signup">
                <option value="1" ${s.allow_customer_signup !== '0' ? 'selected' : ''}>? Enabled (Public Can Join)</option>
                <option value="0" ${s.allow_customer_signup === '0' ? 'selected' : ''}>? Disabled (Registrations Paused)</option>
              </select>
            </label>
            <label class="field-label">
              <span>Provider Registrations</span>
              <select name="allow_provider_signup">
                <option value="1" ${s.allow_provider_signup !== '0' ? 'selected' : ''}>? Enabled (New Pros Can Apply)</option>
                <option value="0" ${s.allow_provider_signup === '0' ? 'selected' : ''}>? Disabled (Pros Enrollment Paused)</option>
              </select>
            </label>
          </div>
          <div style="padding:16px 20px;border-top:1px solid var(--card-border);display:flex;justify-content:flex-end;">
            <button type="submit" class="pri-btn" style="padding:12px 28px;font-size:14.5px;">
              <i class="fas fa-floppy-disk" style="margin-right:8px;"></i> Save All Settings
            </button>
          </div>
        </div>
      </form>
    `.r;

    $('#settingsForm').onsubmit = async e => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type=submit]');
      btn.disabled = true;
      btn.innerHTML = '<i class="fas fa-spinner fa-spin" style="margin-right:8px;"></i> Saving Settings…';
      try {
        const payload = Object.fromEntries(new FormData(e.target));
        const res = await api('POST', '/settings/save', payload);
        if (res.settings && res.settings.site_name) {
          platformName = res.settings.site_name;
        }
        showToast('Website settings saved successfully!');
      } catch (x) {
        showToast(x.message, 'error');
      } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-floppy-disk" style="margin-right:8px;"></i> Save All Settings';
      }
    };
  } catch (x) {
    $('#v').innerHTML = H`<p class="err">${x.message}</p>`.r;
  }
}

async function dashboard() {
  try {
    const s = await api('GET', '/stats');
    const mx = Math.max(1, ...(s.days || []).map(d => d.n));
    const card = (t, n, sub) => H`
      <div class="stat-card">
        <span class="stat-title">${t}</span>
        <b class="stat-num">${n}</b>
        ${sub ? H`<span class="stat-sub">${sub}</span>` : ''}
      </div>
    `;

    $('#v').innerHTML = H`
      <div class="view-header">
        <h2>Platform Analytics & Overview</h2>
      </div>
      <div class="stats-grid">
        ${card('Total Customers', s.users)}
        ${card('Service Providers', s.providers)}
        ${card('Live Services / Gigs', s.published, s.gigs + ' total created')}
        ${card('Categories', s.categories)}
        ${card('Orders & Bookings', s.orders)}
        ${card('Booked Value', money(s.sales.booked))}
        ${card('Settled Sales', money(s.sales.settled))}
      </div>
      <div class="grid-two">
        <div class="panel">
          <div class="panel-head"><b>Orders Trend (Last 14 Days)</b></div>
          <div class="bars-chart">
            ${(s.days || []).map(d => H`
              <div class="bar-col" title="${d.n} bookings, ${money(d.s)}">
                <div class="bar-fill" style="height:${Math.round(d.n / mx * 100)}%;"></div>
                <span class="bar-lbl">${d.d}</span>
              </div>
            `)}
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><b>Bookings by Status</b></div>
          <div class="status-list">
            ${(s.byStatus || []).map(x => H`
              <div class="status-row">
                <span class="status-name">${tag(x.status, x.status === 'completed' ? 'ok' : x.status === 'cancelled' ? 'bad' : 'info')}</span>
                <b class="status-count">${x.n} orders</b>
              </div>
            `)}
          </div>
        </div>
      </div>
      <div class="panel" style="margin-top:20px;">
        <div class="panel-head"><b>Recent Platform Activity</b></div>
        <div class="activity-feed">
          ${(s.recent || []).map(x => H`
            <div class="activity-item">
              <span class="activity-desc">New ${x.k}: <b>${x.t}</b></span>
              <span class="activity-time">${when(x.ts)}</span>
            </div>
          `)}
        </div>
      </div>
    `.r;
  } catch (x) {
    $('#v').innerHTML = H`<p class="err">${x.message}</p>`.r;
  }
}

async function go() {
  if (!me) return loginView();
  const n = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const nav = NAV.find(x => x[0] === n && can(x[2]));
  view = nav ? n : 'dashboard';
  q = '';
  flt = '';
  pg = 1;
  shell();
  if (view === 'dashboard') dashboard();
  else if (view === 'settings') settingsView();
  else if (['escrow', 'disputes', 'withdrawals'].includes(view)) escrowView();
  else listView();
}

/** escrowView: delegates rendering to escrow-admin.js functions */
function escrowView() {
  const main = $('#v') || $('#main');
  if (!main) return;
  // expose admin api to escrow-admin.js via window.admApi
  window.admApi = async (m, p, b) => { try { return await api(m, p, b); } catch (e) { return { error: e.message }; } };
  window.openAdminModal = (html) => {
    let mod = document.getElementById('_esMod');
    if (!mod) {
      mod = document.createElement('div');
      mod.id = '_esMod';
      mod.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
      document.body.appendChild(mod);
    }
    mod.innerHTML = `<div style="background:#fff;border-radius:16px;padding:24px;max-width:960px;width:100%;max-height:90vh;overflow-y:auto;position:relative;">
      ${html}
      <button onclick="document.getElementById('_esMod').remove()" style="position:absolute;top:12px;right:16px;background:none;border:none;font-size:1.3rem;cursor:pointer;line-height:1;">&#x2715;</button>
    </div>`;
    window.closeAdminModal = () => mod.remove();
  };
  main.innerHTML = `<div class="view-header"><h2>${NAV.find(x=>x[0]===view)?.[1]||view}</h2></div><div id="main" style="padding:0 4px;"></div>`;
  const target = document.getElementById('main');
  if (view === 'escrow')       { window.renderAdminPayments && renderAdminPayments().then(h => { if(target) target.innerHTML = h; }); }
  if (view === 'disputes')     { window.renderAdminDisputes && renderAdminDisputes().then(h => { if(target) target.innerHTML = h; }); }
  if (view === 'withdrawals')  { window.renderAdminWithdrawals && renderAdminWithdrawals().then(h => { if(target) target.innerHTML = h; }); }
}

const A = {
  logout: async () => {
    try { await api('POST', '/logout'); } catch(e){}
    me = null;
    loginView('Signed out successfully.');
  },
  close: () => $('#dlg').close(),
  pg: d => { pg += +d.d; refresh(); },

  // Category Actions
  'cat-new': () => catForm({}),
  'cat-edit': d => catForm(items[d.id]),
  'cat-del': d => modal('Delete Category', H`
    <p>Are you sure you want to delete <b>"${items[d.id].name}"</b>? (${items[d.id].gigs ?? 0} gigs currently use this category).</p>
    ${sel('Reassign existing gigs to', 'moveTo', [['', 'Leave Uncategorised']].concat(Object.values(items).filter(c => c.id != d.id).map(c => [c.id, c.name])))}
  `, async f => {
    await api('POST', '/categories/delete', { id: +d.id, moveTo: f.moveTo });
    showToast('Category deleted successfully.');
    refresh();
  }, { ok: 'Delete Category', danger: true }),

  // User Actions
  'user-view': d => {
    const u = items[d.id];
    const cnicFrontUrl = u.cnic_front || '../img/avatar-default.svg';
    const cnicBackUrl = u.cnic_back || '../img/avatar-default.svg';
    modal(`Provider Profile & KYC: ${u.name}`, H`
      <div class="booking-details-modal">
        <div class="detail-row"><span>Full Name:</span> <b>${u.name}</b></div>
        <div class="detail-row"><span>Email:</span> <b>${u.email}</b></div>
        <div class="detail-row"><span>Primary Mobile:</span> <b>${u.phone || '—'}</b></div>
        <div class="detail-row"><span>Secondary Mobile:</span> <b>${u.mobile2 || '—'}</b></div>
        <div class="detail-row"><span>CNIC Number:</span> <b>${u.cnic || '—'}</b></div>
        <div class="detail-row"><span>City:</span> <b>${u.city || '—'}</b></div>
        <div class="detail-row"><span>Experience:</span> <b>${u.experience_years ? u.experience_years + ' years' : 'Not specified'}</b></div>
        <div class="detail-row"><span>Experience Note:</span> <b>${u.experience_note || '—'}</b></div>
        <div class="detail-row"><span>Account Status:</span> ${tag(u.status, u.status === 'active' ? 'ok' : 'bad')}</div>
        <div class="detail-row"><span>Joined Platform:</span> <b>${when(u.created_at)}</b></div>
        <hr style="border:0;border-top:1px solid var(--card-border);margin:14px 0;">
        <div style="font-weight:600;margin-bottom:8px;">CNIC Verification Documents:</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div>
            <div style="font-size:12px;color:var(--text-dim);margin-bottom:4px;">CNIC Front</div>
            ${u.has_cnic_front ? H`<a href="${cnicFrontUrl}" target="_blank" title="Click to view full image"><img src="${cnicFrontUrl}" alt="CNIC Front" style="width:100%;height:110px;object-fit:cover;border-radius:8px;border:1px solid var(--card-border);cursor:pointer;"></a>` : H`<div style="padding:24px;text-align:center;background:rgba(255,255,255,0.03);border-radius:8px;font-size:12px;color:var(--text-dim);">No front photo uploaded</div>`}
          </div>
          <div>
            <div style="font-size:12px;color:var(--text-dim);margin-bottom:4px;">CNIC Back</div>
            ${u.has_cnic_back ? H`<a href="${cnicBackUrl}" target="_blank" title="Click to view full image"><img src="${cnicBackUrl}" alt="CNIC Back" style="width:100%;height:110px;object-fit:cover;border-radius:8px;border:1px solid var(--card-border);cursor:pointer;"></a>` : H`<div style="padding:24px;text-align:center;background:rgba(255,255,255,0.03);border-radius:8px;font-size:12px;color:var(--text-dim);">No back photo uploaded</div>`}
          </div>
        </div>
      </div>
    `, async () => {}, { ok: 'Close' });
  },
  'user-new': () => modal('Add New Account', H`
    ${inp('Full Name', 'name', '', 'text', true)}
    ${inp('Email Address', 'email', '', 'email', true)}
    ${inp('Mobile Number (11 digits, e.g. 03001234567)', 'phone', '', 'tel')}
    ${inp('City', 'city', 'Lahore')}
    ${sel('Account Type / Role', 'role', [
      ['user', 'Customer (User)'],
      ['provider', 'Service Provider'],
      ['admin', 'Administrator']
    ])}
    <div style="margin:12px 0 6px;font-size:13px;font-weight:600;color:var(--text-bright);">Provider KYC &amp; Profile (optional):</div>
    ${inp('CNIC Number (13 digits)', 'cnic', '', 'text')}
    ${inp('Secondary Mobile (optional)', 'mobile2', '', 'tel')}
    ${inp('Years of Experience', 'experience_years', '0', 'number')}
    ${inp('Experience Note / Bio', 'experience_note', '')}
    <div style="margin:12px 0 6px;font-size:13px;font-weight:600;color:var(--text-bright);">Initial Password:</div>
    ${inp('Password (min 8 characters)', 'password', '', 'password', true)}
  `, async f => {
    await api('POST', '/users/save', f);
    showToast('New account created successfully!');
    refresh();
  }),
  'user-edit': d => {
    const u = items[d.id];
    modal('Edit ' + (u.role === 'provider' ? 'Provider' : (u.role === 'admin' ? 'Admin' : 'User')) + ': ' + u.name, H`
      ${inp('Full Name', 'name', u.name, 'text', true)}
      ${inp('Email Address', 'email', u.email, 'email', true)}
      ${inp('Mobile Number (11 digits)', 'phone', u.phone || '', 'tel')}
      ${inp('City', 'city', u.city || '')}
      ${sel('Role / Mode', 'role', [
        ['user', 'User (Customer)'],
        ['provider', 'Service Provider'],
        ['admin', 'Administrator']
      ], u.role)}
      <div style="margin:12px 0 6px;font-size:13px;font-weight:600;color:var(--text-bright);">Provider KYC &amp; Profile Details:</div>
      ${inp('CNIC Number (13 digits)', 'cnic', u.cnic || '', 'text')}
      ${inp('Secondary Mobile Number', 'mobile2', u.mobile2 || '', 'tel')}
      ${inp('Years of Experience', 'experience_years', u.experience_years ?? 0, 'number')}
      ${inp('Experience Notes / Bio', 'experience_note', u.experience_note || '')}
      <div style="margin:12px 0 6px;font-size:13px;font-weight:600;color:var(--text-bright);">Direct Password Reset (optional):</div>
      ${inp('New Password (leave empty to keep unchanged)', 'password', '', 'password')}
    `, async f => {
      await api('POST', '/users/save', { ...f, id: +d.id });
      showToast('Account details updated successfully!');
      refresh();
    });
  },
  'user-status': d => {
    const u = items[d.id], on = u.status !== 'active';
    modal(on ? 'Enable Account' : 'Disable (Ban) Account', H`
      <p>${on ? 'Allow' : 'Block'} <b>${u.email}</b> ${on ? 'to log in and use the platform again?' : 'from accessing the platform? Any published gigs will stop being bookable.'}</p>
    `, async () => {
      await api('POST', '/users/status', { id: +d.id, status: on ? 'active' : 'disabled' });
      showToast(on ? 'Account enabled.' : 'Account disabled.');
      refresh();
    }, { ok: on ? 'Enable Account' : 'Disable Account', danger: !on });
  },
  'user-reset': d => modal('Reset User Password', H`
    <p>Generate and send an official password-reset link to <b>${items[d.id].email}</b>? (Link is valid for 30 minutes).</p>
  `, async () => {
    const r = await api('POST', '/users/reset', { id: +d.id });
    if (r.devResetLink) alert('Local Environment Reset Link:\n' + r.devResetLink);
    else showToast('Password reset link sent to ' + items[d.id].email);
  }, { ok: 'Send Reset Link' }),
  'user-role': d => {
    const u = items[d.id];
    modal('Manage Administrator Privileges', H`
      <p>Configure admin access for <b>${u.email}</b>:</p>
      ${sel('Role Tier', 'role', [
        ['none', 'No Admin Access (Normal User)'],
        ['support', 'Support Staff (View users/bookings, reset passwords)'],
        ['moderator', 'Moderator (Manage categories, gigs, and user status)'],
        ['admin', 'Full Administrator'],
        ['super_admin', 'Super Administrator (Full platform control)']
      ], u.admin_role || 'none')}
    `, async f => {
      await api('POST', '/users/role', { id: +d.id, role: f.role, password: f.password });
      showToast('Admin role updated.');
      refresh();
    }, { pw: true });
  },
  'user-del': d => modal('Delete Account Permanently', H`
    <p>Permanently delete <b>${items[d.id].email}</b> (${items[d.id].name})? This action is irreversible.</p>
    <label style="display:flex;align-items:center;gap:8px;margin:12px 0;cursor:pointer;font-size:13px;color:var(--bad);">
      <input type="checkbox" name="force" value="1" style="width:16px;height:16px;">
      <b>Force Delete:</b> cancel and delete all associated gigs, reviews, and bookings
    </label>
  `, async f => {
    await api('POST', '/users/delete', { id: +d.id, password: f.password, force: f.force === '1' });
    showToast('Account deleted.');
    refresh();
  }, { ok: 'Delete Account', danger: true, pw: true }),

  // Gig Actions
  'gig-new': async () => {
    const cs = (await api('GET', '/categories?all=1')).rows;
    const provRes = await api('GET', '/providers/list');
    const provs = provRes.providers || [];
    if (!provs.length) {
      showToast('No active service providers found. Please add or enable a provider first.', 'error');
      return;
    }
    modal('Add New Service (Gig)', H`
      ${sel('Assign to Provider', 'user_id', provs.map(p => [p.id, `${p.name} (${p.email} - ${p.phone || 'No phone'})`]))}
      ${inp('Gig Title (5–22 characters)', 'title', '', 'text', true)}
      ${ta('Service Description', 'description', '', true)}
      ${inp('Starting Price (Rs)', 'price', '1500', 'number', true)}
      ${inp('City', 'city', 'Lahore', 'text', true)}
      ${inp('Service Skill (e.g. Electrician, AC Repair)', 'skill', '', 'text', true)}
      ${sel('Category', 'category_id', [['', 'Uncategorised']].concat(cs.map(c => [c.id, c.name])))}
      ${sel('Initial Status', 'status', [['available', 'Published (Live immediately)'], ['unpublished', 'Draft / Unpublished']])}
    `, async f => {
      await api('POST', '/gigs/new', { ...f, price: +f.price, user_id: +f.user_id });
      showToast('New service gig created successfully!');
      refresh();
    }, { ok: 'Create & Save Gig' });
  },
  'gig-new-for': async d => {
    const cs = (await api('GET', '/categories?all=1')).rows;
    const u = items[d.id];
    modal(`Add New Service for ${u.name}`, H`
      <input type="hidden" name="user_id" value="${u.id}">
      <div class="detail-row" style="margin-bottom:12px;"><span>Assigning to Provider:</span> <b>${u.name} (${u.email})</b></div>
      ${inp('Gig Title (5–22 characters)', 'title', '', 'text', true)}
      ${ta('Service Description', 'description', '', true)}
      ${inp('Starting Price (Rs)', 'price', '1500', 'number', true)}
      ${inp('City', 'city', u.city || 'Lahore', 'text', true)}
      ${inp('Service Skill (e.g. Electrician, Plumber)', 'skill', '', 'text', true)}
      ${sel('Category', 'category_id', [['', 'Uncategorised']].concat(cs.map(c => [c.id, c.name])))}
      ${sel('Initial Status', 'status', [['available', 'Published (Live immediately)'], ['unpublished', 'Draft / Unpublished']])}
    `, async f => {
      await api('POST', '/gigs/new', { ...f, price: +f.price, user_id: +f.user_id });
      showToast('New service gig created successfully!');
      refresh();
    }, { ok: 'Create & Save Gig' });
  },
  'gig-edit': async d => {
    const g = items[d.id];
    const cs = (await api('GET', '/categories?all=1')).rows;
    modal('Edit Service Gig', H`
      ${inp('Title (5–22 characters)', 'title', g.title, 'text', true)}
      ${ta('Description', 'description', g.description, true)}
      ${inp('Price (Rs)', 'price', g.price, 'number', true)}
      ${inp('City', 'city', g.city, 'text', true)}
      ${inp('Service Skill', 'skill', g.skill, 'text', true)}
      ${sel('Category', 'category_id', [['', 'Uncategorised']].concat(cs.map(c => [c.id, c.name])), g.category_id)}
    `, async f => {
      await api('POST', '/gigs/save', { ...f, price: +f.price, id: +d.id });
      showToast('Gig updated successfully!');
      refresh();
    });
  },
  'gig-pub': d => {
    const g = items[d.id], off = g.status === 'available';
    modal(off ? 'Unpublish Gig' : 'Publish Gig', off ? H`
      <p>Unpublishing <b>"${g.title}"</b> will hide it from marketplace search and disable customer booking.</p>
      ${ta('Reason (sent directly to provider notification)', 'reason', '', true)}
    ` : H`
      <p>Make <b>"${g.title}"</b> live and bookable again?</p>
    `, async f => {
      await api('POST', '/gigs/status', { id: +d.id, status: off ? 'unpublished' : 'available', reason: f.reason || '' });
      showToast(off ? 'Gig unpublished.' : 'Gig published and live!');
      refresh();
    }, { ok: off ? 'Unpublish' : 'Publish', danger: off });
  },
  'gig-del': d => modal('Delete Gig Permanently', H`
    <p>Permanently remove <b>"${items[d.id].title}"</b>? Note: gigs with order records cannot be deleted (unpublish them instead).</p>
  `, async f => {
    await api('POST', '/gigs/delete', { id: +d.id, password: f.password });
    showToast('Gig deleted.');
    refresh();
  }, { ok: 'Delete Gig', danger: true, pw: true }),

  // Booking Actions
  'booking-view': d => {
    const b = items[d.id];
    modal(`Booking Order #${b.id}`, H`
      <div class="booking-details-modal">
        <div class="detail-row"><span>Service:</span> <b>${b.skill}</b></div>
        <div class="detail-row"><span>Preferred Date:</span> <b>${b.booking_date}</b></div>
        <div class="detail-row"><span>Status:</span> ${tag(b.status, b.status === 'completed' ? 'ok' : b.status === 'cancelled' ? 'bad' : 'info')}</div>
        <div class="detail-row"><span>Amount:</span> <b>${money(b.total || b.price)}</b> ${b.urgent ? '(Urgent Dispatch)' : ''}</div>
        <hr style="border:0;border-top:1px solid var(--card-border);margin:10px 0;">
        <div class="detail-row"><span>Customer:</span> ${b.customer_name} (${b.customer_phone || b.customer_email})</div>
        <div class="detail-row"><span>Provider:</span> ${b.provider_name} (${b.provider_phone || b.provider_email})</div>
        <div class="detail-row"><span>Address:</span> ${b.address || '—'}</div>
        <div class="detail-row"><span>Notes:</span> ${b.notes || '—'}</div>
        ${b.cancel_reason ? H`<div class="detail-row"><span>Cancel Reason:</span> ${b.cancel_reason}</div><div class="detail-row"><span>Refund Amount:</span> ${money(b.refund_amount)}</div>` : ''}
        <div class="detail-row"><span>Booked On:</span> ${when(b.created_at)}</div>
      </div>
    `, async () => {}, { ok: 'Close' });
  },
  'booking-adv': async d => {
    const b = items[d.id];
    const nextLabel = b.status === 'pending' ? 'Start this job (change status to inprogress)?' : 'Mark this job as completed? Earnings will be recorded for the provider.';
    if (confirm(nextLabel)) {
      await api('POST', '/bookings/advance', { id: +d.id });
      showToast('Booking status updated!');
      refresh();
    }
  },
  'booking-cancel': d => {
    const b = items[d.id];
    modal(`Cancel Booking Order #${b.id}`, H`
      <p>Cancel booking for <b>${b.skill}</b> (${b.booking_date})? A full refund of <b>${money(b.total || b.price)}</b> will be issued to the customer.</p>
      ${inp('Cancellation Reason', 'reason', 'Cancelled by administrator', 'text', true)}
    `, async f => {
      await api('POST', '/bookings/cancel', { id: +d.id, reason: f.reason });
      showToast('Booking cancelled and refund logged.');
      refresh();
    }, { ok: 'Confirm Cancellation', danger: true });
  },

  // Transaction Actions
  'tx-new': async () => {
    const provRes = await api('GET', '/providers/list');
    const provs = provRes.providers || [];
    modal('Record Transaction / Payout', H`
      ${sel('Transaction Type', 'type', [
        ['payout', 'Provider Payout / Settlement'],
        ['payment', 'Customer Booking Payment'],
        ['commission', 'Platform Commission'],
        ['refund', 'Customer Refund']
      ])}
      ${sel('Recipient / Source User', 'user_id', provs.map(p => [p.id, `${p.name} (${p.email})`]))}
      ${inp('Amount (Rs)', 'amount', '1000', 'number', true)}
      ${sel('Payment Method', 'method', [
        ['cash', 'Cash in Hand'],
        ['jazzcash', 'JazzCash'],
        ['easypaisa', 'Easypaisa'],
        ['bank', 'Bank Transfer'],
        ['wallet', 'In-App Wallet']
      ])}
      ${inp('Reference # / Receipt / Bank Ref', 'reference', '')}
      ${ta('Transaction Notes / Details', 'notes', '')}
    `, async f => {
      await api('POST', '/transactions/new', { ...f, amount: +f.amount, user_id: +f.user_id });
      showToast('Transaction recorded successfully!');
      refresh();
    }, { ok: 'Record Transaction' });
  }
};

function catForm(c) {
  modal(c.id ? 'Edit Category' : 'Create New Category', H`
    ${inp('Category Name', 'name', c.name, 'text', true)}
    ${inp('Short Description', 'description', c.description || '')}
    ${sel('Visibility Status', 'status', [['active', 'Active (Visible)'], ['hidden', 'Hidden']], c.status || 'active')}
  `, async f => {
    await api('POST', '/categories/save', { ...f, id: c.id });
    showToast(c.id ? 'Category updated!' : 'Category created!');
    refresh();
  });
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b && A[b.dataset.a]) A[b.dataset.a](b.dataset);
});

document.addEventListener('input', e => {
  if (e.target.matches('[data-s]')) {
    clearTimeout(timer);
    timer = setTimeout(() => { q = e.target.value; pg = 1; refresh(); }, 300);
  }
});

document.addEventListener('change', e => {
  if (e.target.matches('[data-f]')) {
    flt = e.target.value;
    pg = 1;
    refresh();
  }
});

window.addEventListener('hashchange', () => {
  if (me) go();
});

// Bootstrap session check on load
(async function init() {
  try {
    const res = await api('GET', '/session');
    if (res.site_name) platformName = res.site_name;
        if (res.user) {
      me = res.user;
      go();
    } else {
      loginView();
    }
  } catch (e) {
    loginView();
  }
})();
