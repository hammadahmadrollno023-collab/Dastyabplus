'use strict';
// Define DP_ROOT globally in one place (works from / and /pages/).
window.DP_ROOT = (function(){
  const s = document.currentScript && document.currentScript.src;
  return s ? s.replace(/\/js\/shared\/storage\.js(\?.*)?$/, '') : '';
})();
var DP_ROOT = window.DP_ROOT;
const $ = id => {
  if (typeof id === 'string' && (id.startsWith('#') || id.startsWith('.') || id.includes(' '))) return document.querySelector(id);
  return document.getElementById(id);
};
const LS = {
  get(k,d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } },
  set(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)); return true; }catch(e){ console.warn('[LS.set]', k, e); return false; } },
  remove(k){ try{ localStorage.removeItem(k); }catch(e){} }
};

const idb = (function(){
  const DB_NAME = 'dp_images', STORE = 'imgs', VERSION = 1;
  let dbp = null;
  function open(){
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      if (!window.indexedDB){ rej(new Error('IndexedDB unavailable')); return; }
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    return dbp;
  }
  return {
    put(k, v){ return open().then(db => new Promise((res, rej) => { const tx = db.transaction(STORE,'readwrite'); tx.objectStore(STORE).put(v, k); tx.oncomplete = () => res(k); tx.onerror = () => rej(tx.error); })); },
    get(k){ return open().then(db => new Promise((res, rej) => { const tx = db.transaction(STORE,'readonly'); const r = tx.objectStore(STORE).get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); },
    getAll(){ return open().then(db => new Promise((res, rej) => { const tx = db.transaction(STORE,'readonly'); const store = tx.objectStore(STORE); const keysReq = store.getAllKeys(); const valsReq = store.getAll(); tx.oncomplete = () => { const out = {}; keysReq.result.forEach((k,i) => { out[k] = valsReq.result[i]; }); res(out); }; tx.onerror = () => rej(tx.error); })); },
    del(k){ return open().then(db => new Promise((res, rej) => { const tx = db.transaction(STORE,'readwrite'); tx.objectStore(STORE).delete(k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); })); },
    clear(){ return open().then(db => new Promise((res, rej) => { const tx = db.transaction(STORE,'readwrite'); tx.objectStore(STORE).clear(); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); })); }
  };
})();

const imageCache = {};
const PLACEHOLDER_IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">' +
  '<rect fill="#141a2e" width="40" height="40"/>' +
  '<circle cx="20" cy="15" r="6" fill="#6366f1" opacity="0.55"/>' +
  '<path d="M6 40c0-8 6-14 14-14s14 6 14 14" fill="#6366f1" opacity="0.55"/>' +
  '</svg>'
);
function resolveImg(k){
  if (!k) return PLACEHOLDER_IMG;
  if (typeof k !== 'string') return PLACEHOLDER_IMG;
  if (k.startsWith('data:') || k.startsWith('http') || k.startsWith('blob:')) return k;
  if (k.startsWith('uploads/') || k.startsWith('img/')) return DP_ROOT + '/' + k;
  return imageCache[k] || PLACEHOLDER_IMG;
}
async function putImage(key, dataUrl){
  imageCache[key] = dataUrl;
  try { await idb.put(key, dataUrl); } catch(e){ console.warn('IDB put failed', e); }
}
async function hydrateImages(){
  try { const all = await idb.getAll(); Object.assign(imageCache, all); } catch(e){ console.warn('IDB load failed', e); }
}

// Delegated image error handler — replaces broken images with the placeholder once.
document.addEventListener('error', e => {
  const t = e.target;
  if (!t || t.tagName !== 'IMG') return;
  if (t.dataset && t.dataset.fallback === '1') return;
  if (t.dataset) t.dataset.fallback = '1';
  t.src = PLACEHOLDER_IMG;
}, true);

