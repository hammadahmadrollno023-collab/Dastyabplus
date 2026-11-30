'use strict';
function showToast(msg, type){
  const t = document.createElement('div');
  const cls = type === true || type === 'error' ? ' error' : (type === 'info' ? ' info' : '');
  const icon = type === true || type === 'error' ? 'circle-exclamation' : (type === 'info' ? 'circle-info' : 'check-circle');
  t.className = 'toast-new' + cls;
  t.innerHTML = '<i class="fas fa-' + icon + '"></i><span></span>';
  t.querySelector('span').textContent = msg;
  $('toastStack').appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 500); }, 3000);
}
window.showToast = showToast;
const money = n => 'Rs ' + Number(n||0).toLocaleString();
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Safe JS-string escape for values embedded in inline handlers inside HTML attributes.
const escJs = s => String(s == null ? '' : s)
  .replace(/\\/g, '\\\\')
  .replace(/'/g, "\\'")
  .replace(/\n/g, '\\n')
  .replace(/\r/g, '\\r')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');
const uid = () => Date.now() + Math.floor(Math.random()*1000);
const highlight = (text, q) => {
  if (!q) return esc(text);
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return esc(text);
  return esc(text.slice(0, idx)) + '<mark>' + esc(text.slice(idx, idx + q.length)) + '</mark>' + esc(text.slice(idx + q.length));
};

function gigSlug(s){
  const base = (s.name + '-' + s.skill + '-' + (s.city || ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 55);
  return (base || 'provider') + '-' + s.id;
}
function gigUrl(s){ return location.origin + location.pathname + '#/gig/' + gigSlug(s); }
function idFromGigHash(hash){ const m = String(hash || '').match(/^gig\/.*-(\d+)$/); return m ? parseInt(m[1], 10) : null; }

function trustSignalsHTML(s){
  const chips = [];
  if (s.verified || s.jobs > 0) chips.push('<span class="trust-chip" title="CNIC verified"><i class="fas fa-shield-halved"></i>CNIC</span>');
  const rt = s.responseTime || (s.jobs > 150 ? '1h' : s.jobs > 50 ? '2h' : s.jobs > 0 ? '4h' : null);
  if (rt) chips.push('<span class="trust-chip" title="Typical response time"><i class="fas fa-bolt"></i>' + esc(rt) + '</span>');
  const wk = s.weeklyBookings != null ? s.weeklyBookings : (s.jobs ? Math.min(20, Math.max(1, Math.round(s.jobs / 25))) : 0);
  if (wk >= 3) chips.push('<span class="trust-chip hot" title="Bookings this week"><i class="fas fa-fire"></i>' + wk + '/wk</span>');
  return chips.length ? '<div class="gig-trust">' + chips.join('') + '</div>' : '';
}
function emptyState(opts){
  return '<div class="empty-state">' +
    '<i class="fas ' + esc(opts.icon || 'fa-inbox') + '"></i>' +
    '<h3>' + esc(opts.title || 'Nothing here yet') + '</h3>' +
    (opts.body ? '<p>' + esc(opts.body) + '</p>' : '') +
    (opts.cta ? '<button class="primary empty-cta" onclick="' + opts.cta.action + '">' + esc(opts.cta.label) + '</button>' : '') +
  '</div>';
}

let _shareTarget = null;
window.openShare = function(id){
  const s = state.services.find(x => x.id === id);
  if (!s) return;
  const isOwn = state.session && state.session.id === s.ownerId;
  if (!isUser() && !isOwn) return showToast('Only customers can share providers', true);
  _shareTarget = s;
  $('sharePop').classList.add('show');
};
window.closeShare = function(){ $('sharePop').classList.remove('show'); };
window.shareViaWhatsApp = function(){
  const s = _shareTarget; if (!s) return;
  const text = s.name + ' — ' + s.skill + ' on DastyabPlus.pk\nStarting at ' + money(s.price) + '\n' + gigUrl(s);
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  window.closeShare();
};
window.shareCopyLink = async function(){
  const s = _shareTarget; if (!s) return;
  const url = gigUrl(s);
  try {
    if (navigator.clipboard && window.isSecureContext){
      await navigator.clipboard.writeText(url);
      showToast('Link copied');
    } else {
      const ta = document.createElement('textarea');
      ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); document.body.removeChild(ta);
      showToast('Link copied');
    }
  } catch(e){ showToast('Could not copy', true); }
  window.closeShare();
};

async function safeCall(promise, opts){
  opts = opts || {};
  try { return await promise; }
  catch(err){
    console.error('[api]', err);
    if (opts.onError) opts.onError(err);
    else showToast(opts.errorMsg || 'Something went wrong', true);
    return opts.fallback;
  }
}
function safeRender(fn, fallback){
  try { return fn(); }
  catch(err){
    console.error('[render]', err);
    return fallback || errorScreenHTML(err);
  }
}
// Explains, step by step, why the site cannot reach its PHP backend and how to fix it.
function serverHelpHTML(err){
  err = err || {};
  let title, intro, steps;
  if (err.fileProtocol){
    title = 'Open the site through a web server';
    intro = 'You opened this page straight from a folder (the address starts with <b>file://</b>). DastyabPlus has a PHP + MySQL backend, so it only works when served by Apache/PHP.';
    steps = ['Install <b>XAMPP</b>, open its Control Panel and start <b>Apache</b> and <b>MySQL</b>.',
             'Copy the whole <b>dastyabplus</b> folder into <code>C:\\xampp\\htdocs\\</code>',
             'First time only: open <a href="http://localhost/dastyabplus/api/install.php">http://localhost/dastyabplus/api/install.php</a>',
             'Open <a href="http://localhost/dastyabplus/">http://localhost/dastyabplus/</a> and sign in.'];
  } else if (err.notPhp){
    title = 'PHP is not running at this address';
    intro = 'The page loaded, but this address is a plain file server (for example VS Code <b>Live Server</b> or <b>python -m http.server</b>), so the PHP backend cannot answer.';
    steps = ['Start <b>Apache</b> and <b>MySQL</b> in XAMPP and put the folder in <code>htdocs</code>.',
             'Open <a href="http://localhost/dastyabplus/">http://localhost/dastyabplus/</a> instead of this address.',
             'Or double-click <b>START-LOCAL.bat</b> in the project folder (Windows).'];
  } else if (err.down){
    title = "Can't reach the server";
    intro = 'The page loaded, but the PHP backend did not answer.';
    steps = ['Open XAMPP and check that <b>Apache</b> and <b>MySQL</b> both show <b>Running</b>.',
             'Open the site as <a href="http://localhost/dastyabplus/">http://localhost/dastyabplus/</a> (not from your Downloads folder).',
             'New install? Run <a href="http://localhost/dastyabplus/api/install.php">api/install.php</a> once.'];
  } else {
    title = 'The server reported a problem';
    intro = esc(err.message || 'Unexpected error.') + (err.debug ? '<br><small><code>' + esc(err.debug) + '</code></small>' : '');
    steps = ['Look at the terminal window that is running the site (<b>START-LOCAL.bat</b> or <code>npm run dev</code>): PHP prints the exact error there.',
             'Local testing uses the built-in SQLite database. To use Supabase / PostgreSQL instead, set <code>DP_DB_DRIVER=pgsql</code> and check the <code>db</code> block in <code>api/config.local.php</code>.',
             'Run the installer once: <a href="' + esc(DP_ROOT) + '/api/install.php">api/install.php</a> (or <code>php api/install.php</code>), then reload.'];
  }
  return '<div class="error-screen" style="max-width:640px;">' +
    '<div class="error-icon"><i class="fas fa-plug-circle-xmark"></i></div>' +
    '<h2>' + title + '</h2>' +
    '<p>' + intro + '</p>' +
    (err.debug ? '<code>' + esc(err.debug) + '</code>' : '') +
    '<ol style="text-align:left;display:inline-block;max-width:100%;line-height:1.9;font-size:calc(13px * var(--font-scale, 1));color:var(--text-dim);padding-left:20px;margin-bottom:20px;">' +
      steps.map(x => '<li>' + x + '</li>').join('') + '</ol>' +
    '<div><button class="primary" style="width:auto;padding:12px 24px;" onclick="location.reload()"><i class="fas fa-rotate"></i> Try again</button></div>' +
  '</div>';
}
function errorScreenHTML(err){
  return '<div class="view-inner"><div class="error-screen">' +
    '<div class="error-icon"><i class="fas fa-triangle-exclamation"></i></div>' +
    '<h2>Something went wrong</h2>' +
    '<p>An unexpected error occurred while rendering this screen. You can try reloading — your data is saved locally.</p>' +
    '<code>' + esc(err && err.message ? err.message : String(err)) + '</code>' +
    '<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">' +
      '<button class="primary" style="width:auto;padding:12px 22px;" onclick="location.reload()"><i class="fas fa-rotate"></i> Reload</button>' +
      '<button class="secondary" style="width:auto;padding:12px 22px;" onclick="window.navigate(\'home\')"><i class="fas fa-house"></i> Go Home</button>' +
    '</div></div></div>';
}
function compressImage(file, maxW, quality){
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('Not an image'));
    if (file.size > 8 * 1024 * 1024) return reject(new Error('Image too large (max 8MB)'));
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width, h = img.height;
        if (w > maxW){ h = Math.round(h * maxW / w); w = maxW; }
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality || 0.82));
      };
      img.onerror = () => reject(new Error('Could not read image'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}
window.compressImage = compressImage;

