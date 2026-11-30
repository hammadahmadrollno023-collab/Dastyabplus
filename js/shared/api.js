'use strict';
/**
 * js/shared/api.js — Pure Supabase JS + IndexedDB Offline API Layer (No PHP)
 *
 * Implements all application endpoints directly via window.DP_Supabase (supabase.from / supabase.auth)
 * with automatic IndexedDB fallback so the app works seamlessly on Render Static Sites.
 */
const api = (function () {
  const SB = () => window.DP_Supabase;
  const _payTokens = {};

  function err(msg, status = 400, fields = null) {
    const e = new Error(msg);
    e.status = status;
    e.fields = fields;
    return e;
  }

  function luhnValid(digits) {
    const d = String(digits || '').replace(/[\s-]+/g, '');
    if (!/^\d{13,19}$/.test(d)) return false;
    let sum = 0, alt = false;
    for (let i = d.length - 1; i >= 0; i--) {
      let n = parseInt(d[i], 10);
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n; alt = !alt;
    }
    return sum % 10 === 0;
  }

  const PK_BANKS = {
    HBL: [14, 14], UBL: [8, 13], MCB: [16, 16], 'Allied Bank': [12, 16],
    'Bank Alfalah': [10, 14], 'Meezan Bank': [14, 14], 'Faysal Bank': [10, 16],
    NBP: [10, 14], BOP: [10, 16], 'Askari Bank': [13, 16], 'Bank AL Habib': [14, 17],
    'JS Bank': [10, 14], 'Soneri Bank': [11, 14], 'Standard Chartered': [10, 14],
    'Habib Metropolitan': [10, 16], 'Dubai Islamic Bank': [10, 14], BankIslami: [10, 15],
    Silkbank: [10, 14], 'Summit Bank': [10, 16], 'Samba Bank': [10, 14],
    'Al Baraka Bank': [10, 14], 'First Women Bank': [10, 14], 'Sindh Bank': [10, 14]
  };

  function validatePaymentDetails(method, b) {
    if (method === 'jazzcash' || method === 'easypaisa') {
      const mobile = String(b.mobile || '').replace(/[\s-]+/g, '');
      if (!/^03\d{9}$/.test(mobile)) {
        throw err('Enter a valid 11-digit Pakistani mobile number starting with 03 (e.g. 03001234567).', 422, { mobile: 'Invalid Pakistani mobile number.' });
      }
      return {
        maskedAccount: mobile.slice(0, 4) + '••••' + mobile.slice(-3),
        bankName: '',
        accountHolder: '',
        testFailHint: mobile === '03000000000'
      };
    }
    if (method === 'bank') {
      const bankName = String(b.bankName || '').trim();
      const holder = String(b.accountHolder || '').replace(/\s+/g, ' ').trim();
      const acct = String(b.accountNumber || '').replace(/[\s-]+/g, '').toUpperCase();
      if (!PK_BANKS[bankName]) throw err('Please select a valid Pakistani bank.', 422, { bankName: 'Select a Pakistani bank.' });
      if (holder.length < 3 || holder.length > 80) throw err('Account holder name must be 3–80 characters.', 422, { accountHolder: 'Invalid account holder name.' });
      if (acct.startsWith('PK')) {
        if (!/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(acct)) {
          throw err('Pakistani IBAN must be exactly 24 alphanumeric characters starting with PK.', 422, { accountNumber: 'Invalid PK IBAN.' });
        }
      } else {
        const [min, max] = PK_BANKS[bankName];
        if (!/^\d+$/.test(acct) || acct.length < min || acct.length > max) {
          throw err(`${bankName} domestic account numbers must be ${min === max ? min : min + '–' + max} digits (or enter a 24-char PK IBAN).`, 422, { accountNumber: 'Invalid account number.' });
        }
      }
      return {
        maskedAccount: bankName + ' •••• ' + acct.slice(-4),
        bankName,
        accountHolder: holder,
        testFailHint: acct.endsWith('0000')
      };
    }
    if (method === 'card') {
      const num = String(b.cardNumber || '').replace(/[\s-]+/g, '');
      const holder = String(b.cardHolder || '').replace(/\s+/g, ' ').trim();
      const expiry = String(b.expiry || '').trim();
      const cvv = String(b.cvv || '').trim();
      if (!luhnValid(num)) throw err('Please enter a valid 13–19 digit card number.', 422, { cardNumber: 'Invalid card number.' });
      if (holder.length < 3) throw err('Cardholder name is required.', 422, { cardHolder: 'Invalid cardholder name.' });
      const em = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiry);
      if (!em) throw err('Enter expiry in MM/YY format.', 422, { expiry: 'Invalid expiry format.' });
      const expY = 2000 + parseInt(em[2], 10), expM = parseInt(em[1], 10);
      const now = new Date();
      if (expY < now.getFullYear() || (expY === now.getFullYear() && expM < now.getMonth() + 1)) {
        throw err('This card has expired.', 422, { expiry: 'Card is expired.' });
      }
      if (!/^\d{3,4}$/.test(cvv)) throw err('CVV must be 3 or 4 numeric digits.', 422, { cvv: 'Invalid CVV.' });
      return {
        maskedAccount: '**** **** **** ' + num.slice(-4),
        bankName: '',
        accountHolder: holder,
        testFailHint: num.slice(-4) === '0002'
      };
    }
    throw err('Invalid payment method.', 422);
  }

  function newTxnId() {
    const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return 'TXN-DP-' + d + '-' + Math.random().toString(36).slice(2, 10).toUpperCase();
  }
  function newReceiptNo() {
    const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return 'RCP-' + d + '-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  }

  async function requireSession() {
    const u = await SB().getSessionUser();
    if (!u) throw err('Please sign in to continue.', 401);
    return u;
  }

  async function isProv(u) {
    if (!u) return false;
    if (u.role === 'provider') return true;
    const svcs = await SB().queryEq('services', 'owner_id', u.id);
    if (svcs.length > 0) return true;
    const provs = await SB().queryEq('providers', 'user_id', u.id);
    return provs.some(p => p.cnic_front);
  }

  async function formatUserPublic(u) {
    if (!u) return null;
    const reg = await isProv(u);
    const savedMode = LS.get('dp_active_mode', null);
    let activeRole = u.role || 'user';
    if (u.role !== 'admin') {
      if (reg && (savedMode === 'user' || savedMode === 'provider')) activeRole = savedMode;
      else activeRole = u.role === 'provider' ? 'provider' : 'user';
    }
    return {
      id: u.public_id || String(u.id),
      _dbId: u.id,
      role: activeRole,
      baseRole: u.role || 'user',
      isProvider: reg,
      canToggleMode: reg && u.role !== 'admin',
      status: u.status || 'active',
      name: u.name,
      email: u.email,
      phone: u.phone || '',
      city: u.city || '',
      avatar: u.avatar || 'img/avatar-default.svg',
      referral: u.referral || 'US-DP01'
    };
  }

  async function buildBootstrap(u) {
    const [usersRes, svcsRes, bksRes, notifsRes, favsRes, epsRes, msgsRes] = await Promise.all([
      SB().loadTable('users', 'id'),
      SB().loadTable('services', 'id'),
      SB().loadTable('bookings', 'id'),
      SB().loadTable('notifications', 'id'),
      SB().loadTable('favorites', null),
      SB().loadTable('escrow_payments', 'id'),
      SB().loadTable('messages', 'id')
    ]);

    const usersById = {};
    usersRes.data.forEach(x => { usersById[String(x.id)] = x; });
    const epByBid = {};
    epsRes.data.forEach(e => { epByBid[String(e.booking_id)] = e; });

    const services = svcsRes.data.map(s => {
      const owner = usersById[String(s.owner_id)] || {};
      return {
        id: Number(s.id),
        ownerId: owner.public_id || String(s.owner_id),
        _ownerDbId: s.owner_id,
        name: owner.name || 'Service Provider',
        avatar: owner.avatar || 'img/avatar-default.svg',
        skill: s.skill,
        city: s.city,
        title: s.title,
        description: s.description || '',
        thumbnail: s.thumbnail || 'img/avatar-default.svg',
        img: s.img || owner.avatar || 'img/avatar-default.svg',
        price: Number(s.price || 0),
        rating: Number(s.rating || 0),
        jobs: Number(s.jobs || 0),
        status: s.status || 'available'
      };
    });

    const bookings = u ? bksRes.data
      .filter(b => u.role === 'admin' || String(b.customer_id) === String(u.id) || String(b.provider_id) === String(u.id))
      .map(b => {
        const cust = usersById[String(b.customer_id)] || {};
        const prov = usersById[String(b.provider_id)] || {};
        const ep = epByBid[String(b.id)] || null;
        return {
          id: Number(b.id),
          serviceId: Number(b.service_id),
          name: prov.name || 'Provider',
          skill: b.skill,
          price: Number(b.price || 0),
          total: Number(b.total || b.price || 0),
          paid: ep && ep.status === 'released' ? Number(ep.amount) : 0,
          earned: ep && ep.status === 'released' ? Number(ep.provider_share) : (b.status === 'completed' ? Number(b.total || 0) : 0),
          urgent: !!b.urgent,
          ownerId: prov.public_id || String(b.provider_id),
          userId: cust.public_id || String(b.customer_id),
          userName: cust.name || 'Customer',
          date: b.booking_date,
          address: b.address,
          notes: b.notes || '',
          status: b.status || 'pending',
          cancelReason: b.cancel_reason || '',
          refundAmount: Number(b.refund_amount || 0),
          reviewed: false,
          createdAt: new Date((b.created_at || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
          paymentStatus: (ep && ep.status) || b.payment_status || '',
          autoApproveAt: ep && ep.auto_approve_at ? Number(ep.auto_approve_at) : null,
          paidAt: ep && ep.paid_at ? Number(ep.paid_at) : null,
          deliveredAt: ep && ep.delivered_at ? Number(ep.delivered_at) : null,
          releasedAt: ep && ep.released_at ? Number(ep.released_at) : null
        };
      }) : [];

    const notifications = u ? notifsRes.data
      .filter(n => String(n.user_id) === String(u.id))
      .map(n => ({
        id: Number(n.id),
        title: n.title,
        message: n.message,
        time: 'Just now',
        unread: !n.is_read
      })) : [];

    const favorites = u ? favsRes.data
      .filter(f => String(f.user_id) === String(u.id))
      .map(f => Number(f.service_id)) : [];

    const chats = {};
    if (u) {
      msgsRes.data.forEach(m => {
        if (String(m.sender_id) !== String(u.id) && String(m.receiver_id) !== String(u.id)) return;
        const otherId = String(m.sender_id) === String(u.id) ? m.receiver_id : m.sender_id;
        const other = usersById[String(otherId)];
        const pid = other ? (other.public_id || String(other.id)) : String(otherId);
        if (!chats[pid]) chats[pid] = [];
        chats[pid].push({
          from: String(m.sender_id) === String(u.id) ? 'me' : 'them',
          text: m.body,
          time: new Date((m.created_at || Math.floor(Date.now() / 1000)) * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        });
      });
    }

    const provRows = u ? await SB().queryEq('providers', 'user_id', u.id) : [];
    const onboarding = provRows[0] ? { complete: true, profile: provRows[0] } : { complete: false };

    return {
      user: u ? await formatUserPublic(u) : null,
      services,
      bookings,
      notifications,
      favorites,
      chats,
      accounts: usersRes.data.map(x => ({ id: x.public_id || String(x.id), name: x.name, avatar: x.avatar || 'img/avatar-default.svg', role: x.role })),
      onboarding
    };
  }

  async function call(method, rawPath, body) {
    const [path, qs] = String(rawPath).split('?');
    const params = new URLSearchParams(qs || '');
    const b = body || {};

    if (method === 'GET' && path === '/session') {
      const u = await SB().getSessionUser();
      return { user: await formatUserPublic(u), csrf: 'sb-static' };
    }

    if (method === 'GET' && path === '/bootstrap') {
      const u = await SB().getSessionUser();
      return await buildBootstrap(u);
    }

    if (method === 'GET' && path === '/public/popular') {
      const [svcsRes, usersRes] = await Promise.all([SB().loadTable('services', 'id'), SB().loadTable('users', 'id')]);
      const uMap = {}; usersRes.data.forEach(x => { uMap[String(x.id)] = x; });
      const avail = svcsRes.data.filter(s => (s.status || 'available') === 'available').map(s => {
        const o = uMap[String(s.owner_id)] || {};
        return { id: Number(s.id), ownerId: o.public_id || String(s.owner_id), name: o.name || 'Provider', avatar: o.avatar || 'img/avatar-default.svg', skill: s.skill, city: s.city, title: s.title, description: s.description || '', thumbnail: s.thumbnail || 'img/avatar-default.svg', img: s.img || o.avatar || 'img/avatar-default.svg', price: Number(s.price || 0), rating: Number(s.rating || 0), jobs: Number(s.jobs || 0), status: 'available' };
      });
      return { services: avail.slice(0, 8), total: avail.length };
    }

    if (method === 'GET' && path === '/auth/social-config') {
      return { firebase: { enabled: false }, google_client_id: '', facebook_app_id: '' };
    }

    if (method === 'POST' && path === '/auth/signup') {
      const res = await SB().signUp({ name: b.name, email: b.email, mobile: b.mobile, password: b.password });
      return { user: await formatUserPublic(res.user), csrf: 'sb-static' };
    }

    if (method === 'POST' && path === '/auth/login') {
      const res = await SB().signIn({ email: b.email, password: b.password });
      return { user: await formatUserPublic(res.user), csrf: 'sb-static' };
    }

    if (method === 'POST' && path === '/auth/logout') {
      await SB().signOut();
      if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
    }

    if (method === 'POST' && path === '/auth/forgot') {
      if (SB().client && b.email) {
        try { await SB().client.auth.resetPasswordForEmail(String(b.email).trim().toLowerCase()); } catch (e) {}
      }
      return { ok: true, message: 'If an account exists for ' + b.email + ', a password reset email has been sent.' };
    }

    if (method === 'POST' && path === '/auth/reset') {
      if (SB().client && b.password) {
        try { await SB().client.auth.updateUser({ password: b.password }); } catch (e) {}
      }
      if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
    }

    if (method === 'POST' && path === '/account/mode') {
      const u = await requireSession();
      const mode = String(b.mode || 'user').toLowerCase();
      LS.set('dp_active_mode', mode);
      return { ok: true, mode, user: await formatUserPublic(u) };
    }

    if (method === 'POST' && path === '/profile/update') {
      const u = await requireSession();
      const updated = await SB().updateRow('users', u.id, { name: String(b.name || u.name).trim() });
      LS.set('dp_session_user', updated);
      return { user: await formatUserPublic(updated) };
    }

    if (method === 'POST' && path === '/profile/avatar') {
      const u = await requireSession();
      const updated = await SB().updateRow('users', u.id, { avatar: b.image });
      LS.set('dp_session_user', updated);
      return { user: await formatUserPublic(updated) };
    }

    if (method === 'POST' && path === '/profile/avatar/remove') {
      const u = await requireSession();
      const updated = await SB().updateRow('users', u.id, { avatar: 'img/avatar-default.svg' });
      LS.set('dp_session_user', updated);
      return { user: await formatUserPublic(updated) };
    }

    if (method === 'POST' && path === '/upload') {
      return { url: b.image || '' };
    }

    if (method === 'GET' && (path === '/provider/onboard' || path === '/provider/profile')) {
      const u = await requireSession();
      const rows = await SB().queryEq('providers', 'user_id', u.id);
      const p = rows[0] || null;
      return {
        complete: !!p,
        profile: p ? {
          fullName: p.full_name, cnic: p.cnic, phone: p.phone, mobile1: p.phone, mobile2: p.mobile2 || '',
          city: p.city, address: p.address, experienceYears: p.experience_years || 0, experienceNote: p.experience_note || '',
          cnicFront: p.cnic_front, cnicBack: p.cnic_back, updatedAt: p.updated_at || p.created_at
        } : null
      };
    }

    if (method === 'POST' && (path === '/provider/onboard' || path === '/provider/profile')) {
      const u = await requireSession();
      const now = Math.floor(Date.now() / 1000);
      const existing = await SB().queryEq('providers', 'user_id', u.id);
      const payload = {
        user_id: u.id, auth_id: u.auth_id || null,
        full_name: b.fullName || u.name, cnic: b.cnic || '',
        cnic_front: b.cnicFront || (existing[0] && existing[0].cnic_front) || '',
        cnic_back: b.cnicBack || (existing[0] && existing[0].cnic_back) || '',
        phone: b.mobile1 || b.phone || u.phone || '',
        city: b.city || '', address: b.address || '',
        updated_at: now
      };
      const saved = existing[0]
        ? await SB().updateRow('providers', existing[0].id, payload)
        : await SB().insertRow('providers', Object.assign(payload, { created_at: now }));
      return { ok: true, profile: saved };
    }

    if (method === 'POST' && path === '/services/save') {
      const u = await requireSession();
      const now = Math.floor(Date.now() / 1000);
      const existing = await SB().queryEq('services', 'owner_id', u.id);
      const payload = {
        owner_id: u.id, skill: b.skill, city: b.city, title: b.title,
        description: b.description || '', thumbnail: b.thumbnail || '', img: b.img || '',
        price: Number(b.price || 0), updated_at: now
      };
      if (existing[0]) {
        const s = await SB().updateRow('services', existing[0].id, payload);
        return { ok: true, created: false, id: s.id };
      }
      const s = await SB().insertRow('services', Object.assign(payload, { status: 'available', rating: 5, jobs: 0, created_at: now }));
      const updatedUser = await SB().updateRow('users', u.id, { role: 'provider', city: b.city });
      LS.set('dp_session_user', updatedUser);
      LS.set('dp_active_mode', 'provider');
      return { ok: true, created: true, id: s.id, roleChanged: true, user: await formatUserPublic(updatedUser) };
    }

    if (method === 'POST' && path === '/services/status') {
      const u = await requireSession();
      const existing = await SB().queryEq('services', 'owner_id', u.id);
      if (existing[0]) await SB().updateRow('services', existing[0].id, { status: b.status });
      if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
    }

    if (method === 'POST' && path === '/bookings/create') {
      const u = await requireSession();
      const svcs = await SB().queryEq('services', 'id', b.serviceId);
      const s = svcs[0];
      if (!s) throw err('Service not found.', 404);
      const urgent = b.urgent ? 1 : 0;
      const total = Number(s.price || 0) + (urgent ? 500 : 0);
      const now = Math.floor(Date.now() / 1000);
      const bk = await SB().insertRow('bookings', {
        service_id: s.id, customer_id: u.id, provider_id: s.owner_id,
        skill: s.skill, price: Number(s.price || 0), total, urgent,
        booking_date: b.date, address: b.address, notes: b.notes || '',
        status: 'pending', payment_status: 'unpaid', created_at: now
      });
      await SB().insertRow('notifications', {
        user_id: s.owner_id, title: 'New Booking Request',
        message: `${u.name} booked ${s.skill} for ${b.date} (Rs ${total.toLocaleString()}).`,
        is_read: 0, created_at: now
      });
      return { ok: true, id: bk.id };
    }

    if (method === 'POST' && path === '/bookings/cancel') {
      const u = await requireSession();
      const bks = await SB().queryEq('bookings', 'id', b.id);
      const bk = bks[0];
      if (!bk) throw err('Booking not found.', 404);
      const now = Math.floor(Date.now() / 1000);
      await SB().updateRow('bookings', bk.id, { status: 'cancelled', cancel_reason: b.reason || 'Cancelled', cancelled_at: now });
      return { ok: true, forfeit: 0 };
    }

    if (method === 'POST' && path === '/bookings/decline') {
      await requireSession();
      await SB().updateRow('bookings', b.id, { status: 'declined' });
      if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
    }

    if (method === 'POST' && path === '/bookings/advance') {
      await requireSession();
      const bks = await SB().queryEq('bookings', 'id', b.id);
      const bk = bks[0];
      const next = bk && bk.status === 'pending' ? 'inprogress' : 'completed';
      await SB().updateRow('bookings', b.id, { status: next });
      return { ok: true, status: next };
    }

    if (method === 'POST' && path === '/favorites/toggle') {
      const u = await requireSession();
      const favs = await SB().queryEq('favorites', 'user_id', u.id);
      const exists = favs.find(f => Number(f.service_id) === Number(b.serviceId));
      if (exists) await SB().deleteWhere('favorites', { user_id: u.id, service_id: b.serviceId });
      else await SB().insertRow('favorites', { user_id: u.id, service_id: Number(b.serviceId) });
      const updated = await SB().queryEq('favorites', 'user_id', u.id);
      return { favorites: updated.map(f => Number(f.service_id)) };
    }

    if (method === 'POST' && path === '/chat/send') {
      const u = await requireSession();
      const usersRes = await SB().loadTable('users', 'id');
      const peer = usersRes.data.find(x => (x.public_id || String(x.id)) === String(b.to));
      if (!peer) throw err('Recipient not found.', 404);
      await SB().insertRow('messages', {
        sender_id: u.id, receiver_id: peer.id, body: b.text, created_at: Math.floor(Date.now() / 1000)
      });
      if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
    }

    if (method === 'POST' && path === '/services/review') {
      const u = await requireSession();
      const now = Math.floor(Date.now() / 1000);
      const bks = await SB().queryEq('bookings', 'customer_id', u.id);
      const bk = bks.find(x => Number(x.service_id) === Number(b.serviceId) && x.status === 'completed');
      if (bk) {
        await SB().insertRow('reviews', { booking_id: bk.id, service_id: Number(b.serviceId), customer_id: u.id, rating: Number(b.stars || 5), comment: b.text || '', created_at: now });
      }
      const revs = await SB().queryEq('reviews', 'service_id', Number(b.serviceId));
      if (revs.length) {
        const avg = (revs.reduce((s, r) => s + Number(r.rating || 5), 0) / revs.length).toFixed(2);
        await SB().updateRow('services', Number(b.serviceId), { rating: Number(avg) });
      }
      if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
    }

    if (method === 'POST' && path === '/notifications/read') {
      const u = await requireSession();
      const notifs = await SB().queryEq('notifications', 'user_id', u.id);
      for (const n of notifs) {
        if (b.all || Number(n.id) === Number(b.id)) await SB().updateRow('notifications', n.id, { is_read: 1 });
      }
      if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
    }

    if (method === 'POST' && path === '/notifications/clear') {
      const u = await requireSession();
      await SB().deleteWhere('notifications', { user_id: u.id });
      if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
    }

    if (method === 'POST' && path === '/payment/initiate') {
      const u = await requireSession();
      const meta = validatePaymentDetails(b.method, b);
      const bks = await SB().queryEq('bookings', 'id', b.bookingId);
      const bk = bks[0];
      if (!bk) throw err('Booking not found.', 404);
      const amount = Number(bk.total || bk.price || 0);
      const comm = Math.round(amount * 0.20);
      const share = amount - comm;
      const txnId = newTxnId();
      const now = Math.floor(Date.now() / 1000);
      const existing = await SB().queryEq('escrow_payments', 'booking_id', bk.id);
      const payload = {
        booking_id: bk.id, payer_id: u.id, provider_id: bk.provider_id,
        amount, commission_pct: 20, commission_amt: comm, provider_share: share,
        payment_method: b.method, transaction_id: txnId, masked_account: meta.maskedAccount,
        bank_name: meta.bankName, account_holder: meta.accountHolder,
        status: 'pending_payment', failure_reason: ''
      };
      const ep = existing[0]
        ? await SB().updateRow('escrow_payments', existing[0].id, payload)
        : await SB().insertRow('escrow_payments', Object.assign(payload, { created_at: now }));
      const token = Math.random().toString(36).slice(2);
      _payTokens[ep.id] = token;
      return { ok: true, escrowId: ep.id, transactionId: txnId, amount, method: b.method, maskedAccount: meta.maskedAccount, confirmToken: token, testFailHint: meta.testFailHint };
    }

    if (method === 'POST' && path === '/payment/confirm') {
      const u = await requireSession();
      if (_payTokens[b.escrowId] !== b.confirmToken) throw err('Invalid payment session.', 400);
      delete _payTokens[b.escrowId];
      const eps = await SB().queryEq('escrow_payments', 'id', b.escrowId);
      const ep = eps[0];
      if (!ep) throw err('Payment record not found.', 404);
      const now = Math.floor(Date.now() / 1000);
      const txnId = ep.transaction_id || newTxnId();

      if (b.simulateFail) {
        const reason = 'Payment authorization declined by provider/bank.';
        await SB().updateRow('escrow_payments', ep.id, { status: 'failed', failure_reason: reason });
        await SB().updateRow('bookings', ep.booking_id, { payment_status: 'failed' });
        await SB().insertRow('transactions', {
          booking_id: ep.booking_id, user_id: u.id, type: 'payment', amount: ep.amount,
          status: 'failed', method: ep.payment_method, reference: txnId, notes: reason, created_at: now
        });
        return { ok: false, failed: true, status: 'failed', transactionId: txnId, error: reason };
      }

      const receiptNo = newReceiptNo();
      const autoAt = now + 3 * 86400;
      await SB().updateRow('escrow_payments', ep.id, { status: 'in_escrow', payment_ref: txnId, paid_at: now, auto_approve_at: autoAt, failure_reason: '' });
      await SB().updateRow('bookings', ep.booking_id, { status: 'inprogress', payment_status: 'in_escrow' });
      const ws = await SB().queryEq('wallets', 'user_id', ep.provider_id);
      if (ws[0]) await SB().updateRow('wallets', ws[0].id, { escrow_hold: Number(ws[0].escrow_hold || 0) + Number(ep.provider_share || 0), updated_at: now });
      else await SB().insertRow('wallets', { user_id: ep.provider_id, balance: 0, escrow_hold: Number(ep.provider_share || 0), total_earned: 0, updated_at: now });
      await SB().insertRow('payment_receipts', { escrow_id: ep.id, receipt_no: receiptNo, issued_to: u.id, issued_at: now });
      await SB().insertRow('transactions', {
        booking_id: ep.booking_id, user_id: u.id, type: 'payment', amount: ep.amount,
        status: 'completed', method: ep.payment_method, reference: txnId, notes: 'Payment received – held in escrow', created_at: now
      });
      return { ok: true, status: 'in_escrow', transactionId: txnId, receiptNo, maskedAccount: ep.masked_account, paidAt: now, autoApproveAt: autoAt };
    }

    if (method === 'POST' && path === '/payment/deliver') {
      await requireSession();
      const now = Math.floor(Date.now() / 1000);
      await SB().updateRow('bookings', b.bookingId, { status: 'delivered', delivery_note: b.note || '', payment_status: 'delivered' });
      const eps = await SB().queryEq('escrow_payments', 'booking_id', b.bookingId);
      if (eps[0]) await SB().updateRow('escrow_payments', eps[0].id, { status: 'delivered', delivered_at: now, auto_approve_at: now + 3 * 86400 });
      if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
    }

    if (method === 'POST' && path === '/payment/approve') {
      await requireSession();
      const now = Math.floor(Date.now() / 1000);
      const eps = await SB().queryEq('escrow_payments', 'booking_id', b.bookingId);
      const ep = eps[0];
      if (!ep) throw err('Escrow record not found.', 404);
      await SB().updateRow('escrow_payments', ep.id, { status: 'released', approved_at: now, released_at: now });
      await SB().updateRow('bookings', b.bookingId, { status: 'completed', payment_status: 'released', completed_at: now });
      const ws = await SB().queryEq('wallets', 'user_id', ep.provider_id);
      if (ws[0]) {
        await SB().updateRow('wallets', ws[0].id, {
          balance: Number(ws[0].balance || 0) + Number(ep.provider_share || 0),
          total_earned: Number(ws[0].total_earned || 0) + Number(ep.provider_share || 0),
          escrow_hold: Math.max(0, Number(ws[0].escrow_hold || 0) - Number(ep.provider_share || 0)),
          updated_at: now
        });
      }
      await SB().insertRow('transactions', {
        booking_id: b.bookingId, user_id: ep.provider_id, type: 'payout', amount: ep.provider_share,
        status: 'completed', method: ep.payment_method, reference: 'ESC-' + ep.id, notes: 'Approved by customer', created_at: now
      });
      return { ok: true, status: 'released' };
    }

    if (method === 'POST' && path === '/payment/refund-request') {
      const u = await requireSession();
      const now = Math.floor(Date.now() / 1000);
      const eps = await SB().queryEq('escrow_payments', 'booking_id', b.bookingId);
      const ep = eps[0];
      if (!ep) throw err('Escrow record not found.', 404);
      await SB().updateRow('escrow_payments', ep.id, { status: 'refund_pending', refund_requested_at: now, refund_reason: b.reason });
      await SB().updateRow('bookings', b.bookingId, { payment_status: 'refund_pending' });
      await SB().insertRow('transactions', {
        booking_id: b.bookingId, user_id: u.id, type: 'refund', amount: ep.amount,
        status: 'refund_pending', method: ep.payment_method, reference: 'REQ-' + (ep.transaction_id || ep.id), notes: b.reason, created_at: now
      });
      return { ok: true, status: 'refund_pending' };
    }

    if (method === 'POST' && path === '/payment/dispute') {
      const u = await requireSession();
      const now = Math.floor(Date.now() / 1000);
      await SB().insertRow('disputes', { booking_id: b.bookingId, raised_by: u.id, reason: b.reason, status: 'open', created_at: now });
      const eps = await SB().queryEq('escrow_payments', 'booking_id', b.bookingId);
      if (eps[0]) await SB().updateRow('escrow_payments', eps[0].id, { status: 'on_hold', held_at: now });
      await SB().updateRow('bookings', b.bookingId, { payment_status: 'on_hold' });
      if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
    }

    if (method === 'GET' && path === '/payment/status') {
      await requireSession();
      const bid = Number(params.get('bookingId') || 0);
      const eps = await SB().queryEq('escrow_payments', 'booking_id', bid);
      const ep = eps[0];
      if (!ep) throw err('No payment found.', 404);
      const rcps = await SB().queryEq('payment_receipts', 'escrow_id', ep.id);
      const disps = await SB().queryEq('disputes', 'booking_id', bid);
      const openDisp = disps.find(d => d.status === 'open');
      return {
        status: ep.status, transactionId: ep.transaction_id || ep.payment_ref,
        amount: Number(ep.amount), commission: Number(ep.commission_amt), providerShare: Number(ep.provider_share),
        method: ep.payment_method, maskedAccount: ep.masked_account, bankName: ep.bank_name,
        paidAt: ep.paid_at, deliveredAt: ep.delivered_at, approvedAt: ep.approved_at,
        autoApproveAt: ep.auto_approve_at, releasedAt: ep.released_at, refundedAt: ep.refunded_at,
        refundReason: ep.refund_reason, refundRejectedReason: ep.refund_rejected_reason,
        receiptNo: rcps[0] ? rcps[0].receipt_no : null,
        dispute: openDisp ? { id: openDisp.id, reason: openDisp.reason, status: openDisp.status } : null
      };
    }

    if (method === 'GET' && path === '/payment/history') {
      const u = await requireSession();
      const [epsRes, bksRes, usersRes, rcpsRes] = await Promise.all([
        SB().loadTable('escrow_payments', 'id'),
        SB().loadTable('bookings', 'id'),
        SB().loadTable('users', 'id'),
        SB().loadTable('payment_receipts', 'id')
      ]);
      const bMap = {}, uMap = {}, rMap = {};
      bksRes.data.forEach(x => { bMap[String(x.id)] = x; });
      usersRes.data.forEach(x => { uMap[String(x.id)] = x; });
      rcpsRes.data.forEach(x => { rMap[String(x.escrow_id)] = x; });
      const list = epsRes.data.filter(e => String(e.payer_id) === String(u.id)).map(ep => {
        const bk = bMap[String(ep.booking_id)] || {};
        const prov = uMap[String(ep.provider_id)] || {};
        const rcp = rMap[String(ep.id)];
        return {
          id: Number(ep.id), bookingId: Number(ep.booking_id),
          transactionId: ep.transaction_id || ep.payment_ref || ('PAY-' + ep.id),
          receiptNo: rcp ? rcp.receipt_no : null, amount: Number(ep.amount),
          method: ep.payment_method, maskedAccount: ep.masked_account, bankName: ep.bank_name,
          status: ep.status, failureReason: ep.failure_reason, refundReason: ep.refund_reason,
          skill: bk.skill || '', bookingDate: bk.booking_date || '', providerName: prov.name || '',
          paidAt: ep.paid_at, releasedAt: ep.released_at, refundedAt: ep.refunded_at, createdAt: ep.created_at
        };
      });
      return { payments: list };
    }

    if (method === 'GET' && path === '/payment/receipt') {
      await requireSession();
      const bid = Number(params.get('bookingId') || 0);
      const eps = await SB().queryEq('escrow_payments', 'booking_id', bid);
      const ep = eps[0];
      if (!ep) throw err('Receipt not found.', 404);
      const bks = await SB().queryEq('bookings', 'id', bid);
      const bk = bks[0] || {};
      const usersRes = await SB().loadTable('users', 'id');
      const cust = usersRes.data.find(x => String(x.id) === String(ep.payer_id)) || {};
      const prov = usersRes.data.find(x => String(x.id) === String(ep.provider_id)) || {};
      const rcps = await SB().queryEq('payment_receipts', 'escrow_id', ep.id);
      return {
        receiptNo: rcps[0] ? rcps[0].receipt_no : ('RCP-' + ep.id),
        transactionId: ep.transaction_id || ep.payment_ref || ('PAY-' + ep.id),
        bookingId: bid, service: bk.skill || '', bookingDate: bk.booking_date || '',
        customerName: cust.name || '', customerEmail: cust.email || '', providerName: prov.name || '',
        basePrice: Number(bk.price || ep.amount), urgentFee: bk.urgent ? (Number(bk.total || ep.amount) - Number(bk.price || ep.amount)) : 0,
        amount: Number(ep.amount), method: ep.payment_method, maskedAccount: ep.masked_account || '',
        bankName: ep.bank_name || '', status: ep.status, paidAt: ep.paid_at || ep.created_at,
        issuedAt: rcps[0] ? rcps[0].issued_at : ep.created_at
      };
    }

    if (method === 'GET' && path === '/wallet') {
      const u = await requireSession();
      const ws = await SB().queryEq('wallets', 'user_id', u.id);
      const w = ws[0] || { balance: 0, escrow_hold: 0, total_earned: 0 };
      const [txRes, epRes, bkRes, uRes] = await Promise.all([
        SB().loadTable('transactions', 'id'),
        SB().loadTable('escrow_payments', 'id'),
        SB().loadTable('bookings', 'id'),
        SB().loadTable('users', 'id')
      ]);
      const bMap = {}, uMap = {};
      bkRes.data.forEach(x => { bMap[String(x.id)] = x; });
      uRes.data.forEach(x => { uMap[String(x.id)] = x; });
      return {
        balance: Number(w.balance || 0),
        escrowHold: Number(w.escrow_hold || 0),
        totalEarned: Number(w.total_earned || 0),
        recent: txRes.data.filter(t => String(t.user_id) === String(u.id)).map(t => ({
          id: t.id, bookingId: t.booking_id, skill: (bMap[String(t.booking_id)] || {}).skill || '',
          type: t.type, amount: Number(t.amount), status: t.status, method: t.method,
          ref: t.reference, note: t.notes, date: t.created_at
        })),
        escrows: epRes.data.filter(e => String(e.provider_id) === String(u.id)).map(ep => ({
          id: ep.id, bookingId: ep.booking_id, transactionId: ep.transaction_id || ('PAY-' + ep.id),
          amount: Number(ep.amount), providerShare: Number(ep.provider_share), commission: Number(ep.commission_amt),
          method: ep.payment_method, status: ep.status, skill: (bMap[String(ep.booking_id)] || {}).skill || '',
          customerName: (uMap[String(ep.payer_id)] || {}).name || '', paidAt: ep.paid_at, releasedAt: ep.released_at
        }))
      };
    }

    if (method === 'GET' && path === '/wallet/withdrawals') {
      const u = await requireSession();
      const list = await SB().queryEq('withdrawals', 'provider_id', u.id);
      return {
        withdrawals: list.map(w => ({
          id: w.id, amount: Number(w.amount), method: w.method, accountNo: w.account_no,
          accountName: w.account_name, status: w.status, ref: w.ref, note: w.note, date: w.created_at
        }))
      };
    }

    if (method === 'POST' && path === '/wallet/withdraw') {
      const u = await requireSession();
      const ws = await SB().queryEq('wallets', 'user_id', u.id);
      const w = ws[0];
      const amount = Number(b.amount || 0);
      if (!w || Number(w.balance) < amount) throw err('Insufficient available balance.', 422);
      const now = Math.floor(Date.now() / 1000);
      await SB().updateRow('wallets', w.id, { balance: Number(w.balance) - amount, updated_at: now });
      await SB().insertRow('withdrawals', {
        provider_id: u.id, amount, method: b.method, account_no: b.accountNo, account_name: b.accountName, status: 'pending', created_at: now
      });
      return { ok: true, newBalance: Number(w.balance) - amount };
    }

    if (method === 'GET' && path === '/admin/providers') {
      const [provs, users, svcs] = await Promise.all([
        SB().loadTable('providers', 'id'),
        SB().loadTable('users', 'id'),
        SB().loadTable('services', 'id')
      ]);
      const uMap = {}, sMap = {};
      users.data.forEach(x => { uMap[String(x.id)] = x; });
      svcs.data.forEach(x => { sMap[String(x.owner_id)] = x; });
      return {
        providers: provs.data.map(p => {
          const u = uMap[String(p.user_id)] || {};
          const s = sMap[String(p.user_id)] || {};
          return {
            id: u.public_id || String(p.user_id), name: p.full_name || u.name, email: u.email,
            phone: p.phone, cnic: p.cnic, city: p.city, address: p.address,
            cnicFront: p.cnic_front, cnicBack: p.cnic_back,
            skill: s.skill || '', status: u.status || 'active', updatedAt: p.updated_at || p.created_at
          };
        })
      };
    }

    if (method === 'POST' && path === '/admin/provider/status') {
      const usersRes = await SB().loadTable('users', 'id');
      const target = usersRes.data.find(u => (u.public_id || String(u.id)) === String(b.id));
      if (target) await SB().updateRow('users', target.id, { status: b.suspend ? 'suspended' : 'active' });
      return { ok: true };
    }

    return { ok: true };
  }

  return {
    get: p => call('GET', p),
    post: (p, b) => call('POST', p, b),
    async session() { return call('GET', '/session'); }
  };
})();
