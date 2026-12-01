'use strict';
/**
 * js/supabase.js — Main Supabase Database & Auth Client with IndexedDB Offline Fallback
 *
 * Pure static-site architecture (no PHP). Reads SUPABASE_URL and SUPABASE_ANON_KEY
 * from environment variables (window.__ENV / window.SUPABASE_URL) or defaults.
 */
(function () {
  const env = window.__ENV || {};
  const SUPABASE_URL = env.SUPABASE_URL || window.SUPABASE_URL || 'https://eaynqpcxfhtzjeyxhego.supabase.co';
  const SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY || window.SUPABASE_ANON_KEY || 'sb_publishable_JrqXXvZgGsa1yln1vNii5w_F3XMQNuh';

  let client = null;
  if (window.supabase && typeof window.supabase.createClient === 'function') {
    try {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    } catch (e) {
      console.warn('[Supabase] Client init failed, using offline IndexedDB fallback:', e);
    }
  }

  const OFFLINE_DB = 'dastyabplus_offline_v2';
  const STORES = [
    'users', 'providers', 'services', 'bookings', 'wallets',
    'escrow_payments', 'payment_receipts', 'disputes', 'withdrawals',
    'transactions', 'notifications', 'reviews', 'favorites', 'messages', 'categories'
  ];
  let offlineDbPromise = null;

  function openOfflineDB() {
    if (offlineDbPromise) return offlineDbPromise;
    offlineDbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('IndexedDB not supported')); return; }
      const req = indexedDB.open(OFFLINE_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        STORES.forEach(name => {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: 'id', autoIncrement: true });
          }
        });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return offlineDbPromise;
  }

  async function idbGetAll(table) {
    if (!STORES.includes(table)) return [];
    try {
      const db = await openOfflineDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(table, 'readonly');
        const req = tx.objectStore(table).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return [];
    }
  }

  async function idbPutAll(table, rows) {
    if (!STORES.includes(table) || !Array.isArray(rows)) return;
    try {
      const db = await openOfflineDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(table, 'readwrite');
        const store = tx.objectStore(table);
        rows.forEach((r, idx) => {
          const item = Object.assign({}, r);
          if (item.id == null) item.id = Date.now() + idx;
          store.put(item);
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {}
  }

  async function idbPutOne(table, record) {
    if (!STORES.includes(table) || !record) return record;
    const item = Object.assign({}, record);
    if (item.id == null) item.id = Date.now() + Math.floor(Math.random() * 1000);
    try {
      const db = await openOfflineDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(table, 'readwrite');
        tx.objectStore(table).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {}
    return item;
  }

  async function idbDeleteWhere(table, match) {
    if (!STORES.includes(table)) return;
    try {
      const all = await idbGetAll(table);
      const db = await openOfflineDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(table, 'readwrite');
        const store = tx.objectStore(table);
        all.forEach(row => {
          const ok = Object.keys(match).every(k => String(row[k]) === String(match[k]));
          if (ok && row.id != null) store.delete(row.id);
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {}
  }

  async function loadTable(table, orderCol) {
    if (client) {
      try {
        let q = client.from(table).select('*');
        if (orderCol) q = q.order(orderCol, { ascending: false });
        const { data, error } = await q.limit(500);
        if (!error && Array.isArray(data)) {
          await idbPutAll(table, data);
          return { data, source: 'supabase' };
        }
      } catch (e) {}
    }
    const localRows = await idbGetAll(table);
    if (orderCol) localRows.sort((a, b) => (b[orderCol] || 0) - (a[orderCol] || 0));
    return { data: localRows, source: 'indexeddb' };
  }

  async function queryEq(table, col, val) {
    if (client) {
      try {
        const { data, error } = await client.from(table).select('*').eq(col, val);
        if (!error && Array.isArray(data)) {
          await idbPutAll(table, data);
          return data;
        }
      } catch (e) {}
    }
    const all = await idbGetAll(table);
    return all.filter(r => String(r[col]) === String(val));
  }

  async function insertRow(table, record) {
    const clean = Object.assign({}, record);
    if (client) {
      try {
        const { data, error } = await client.from(table).insert(clean).select().single();
        if (!error && data) {
          await idbPutOne(table, data);
          return data;
        }
      } catch (e) {}
    }
    return await idbPutOne(table, clean);
  }

  async function updateRow(table, id, patch) {
    if (client) {
      try {
        const { data, error } = await client.from(table).update(patch).eq('id', id).select().single();
        if (!error && data) {
          await idbPutOne(table, data);
          return data;
        }
      } catch (e) {}
    }
    const all = await idbGetAll(table);
    const cur = all.find(r => String(r.id) === String(id)) || { id };
    const merged = Object.assign({}, cur, patch);
    await idbPutOne(table, merged);
    return merged;
  }

  async function upsertRow(table, record, conflictCol) {
    const clean = Object.assign({}, record);
    if (client) {
      try {
        const opts = conflictCol ? { onConflict: conflictCol } : undefined;
        const { data, error } = await client.from(table).upsert(clean, opts).select().single();
        if (!error && data) {
          await idbPutOne(table, data);
          return data;
        }
      } catch (e) {}
    }
    return await idbPutOne(table, clean);
  }

  async function deleteWhere(table, match) {
    if (client) {
      try {
        let q = client.from(table).delete();
        Object.keys(match).forEach(k => { q = q.eq(k, match[k]); });
        await q;
      } catch (e) {}
    }
    await idbDeleteWhere(table, match);
  }

  async function signUp({ name, email, mobile, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const now = Math.floor(Date.now() / 1000);
    let authUser = null;

    if (client) {
      try {
        const { data, error } = await client.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { name, mobile } }
        });
        if (error && !/already registered/i.test(error.message)) {
          throw new Error(error.message);
        }
        if (data && data.user) authUser = data.user;
      } catch (e) {
        if (e && e.message && !/fetch|network/i.test(e.message)) throw e;
      }
    }

    const existing = await queryEq('users', 'email', cleanEmail);
    if (existing.length > 0) {
      throw new Error('An account with this email already exists.');
    }

    const publicId = 'u_' + Math.random().toString(36).slice(2, 10);
    const referral = 'US-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    const userRow = await insertRow('users', {
      auth_id: authUser ? authUser.id : null,
      public_id: publicId,
      email: cleanEmail,
      password_hash: '',
      role: 'user',
      status: 'active',
      name,
      avatar: 'img/avatar-default.svg',
      phone: mobile || '',
      city: '',
      referral,
      created_at: now
    });

    await insertRow('notifications', {
      user_id: userRow.id,
      title: 'Welcome to DastyabPlus',
      message: 'Browse verified pros and book in seconds with Escrow protection.',
      is_read: 0,
      created_at: now
    });

    LS.set('dp_session_user', userRow);
    return { ok: true, user: userRow, authUser };
  }

  async function signIn({ email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    let authUser = null;

    if (client) {
      try {
        const { data, error } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password: password
});
        if (error) {
          if (!/fetch|network/i.test(error.message)) {
            throw new Error(error.message || 'Wrong email or password.');
          }
        } else if (data && data.user) {
          authUser = data.user;
        }
      } catch (e) {
        if (e && e.message && !/fetch|network/i.test(e.message)) throw e;
      }
    }

    let rows = await queryEq('users', 'email', cleanEmail);
    let user = rows[0] || null;
    if (!user && authUser) {
      user = await insertRow('users', {
        auth_id: authUser.id,
        public_id: 'u_' + Math.random().toString(36).slice(2, 10),
        email: cleanEmail,
        role: 'user',
        status: 'active',
        name: (authUser.user_metadata && authUser.user_metadata.name) || cleanEmail.split('@')[0],
        avatar: 'img/avatar-default.svg',
        phone: (authUser.user_metadata && authUser.user_metadata.mobile) || '',
        referral: 'US-' + Math.random().toString(36).slice(2, 6).toUpperCase(),
        created_at: Math.floor(Date.now() / 1000)
      });
    }
    if (!user) throw new Error('Wrong details. Please check your email and password.');
    if (user.status && user.status !== 'active') throw new Error('This account has been disabled.');

    LS.set('dp_session_user', user);
    return { ok: true, user, authUser };
  }

  async function signOut() {
    LS.remove('dp_session_user');
    if (client) {
      try { await client.auth.signOut(); } catch (e) {}
    }
  }

  async function getSessionUser() {
    const cached = LS.get('dp_session_user', null);
    if (cached && cached.email) {
      try {
        const rows = await queryEq('users', 'email', cached.email);
        if (rows[0]) {
          LS.set('dp_session_user', rows[0]);
          return rows[0];
        }
      } catch (e) {}
      return cached;
    }
    if (client) {
      try {
        const { data } = await client.auth.getUser();
        if (data && data.user && data.user.email) {
          const rows = await queryEq('users', 'email', data.user.email.toLowerCase());
          if (rows[0]) {
            LS.set('dp_session_user', rows[0]);
            return rows[0];
          }
        }
      } catch (e) {}
    }
    return null;
  }
    async function saveRow(table, record, maybeRecord) {
    // Book Service kabhi saveRow('bookings', data) bhejta hai,
    // kabhi saveRow('bookings', id, data) bhejta hai - dono handle kar liye
    let data = record;
    if (maybeRecord) {
      data = Object.assign({}, maybeRecord, { id: record });
    }
    if (data && data.id != null && data.id !== '') {
      return await updateRow(table, data.id, data);
    }
    return await insertRow(table, data);
  }

  async function getRow(table, id) {
    const all = await loadTable(table);
    return (all.data || []).find(r => String(r.id) === String(id)) || null;
  }

  window.DP_Supabase = {
    url: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    client,
    loadTable,
    saveRow,
    getRow,
    queryEq,
    insertRow,
    updateRow,
    upsertRow,
    deleteWhere,
    idbGetAll,
    idbPutAll,
    idbPutOne,
    signUp,
    signIn,
    signOut,
    getSessionUser
  };
})();
