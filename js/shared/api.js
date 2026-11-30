'use strict';
// Site root, derived from where this script was loaded (works from / and /pages/).
const DP_ROOT = (function(){
  const s = document.currentScript && document.currentScript.src;
  return s ? s.replace(/\/js\/shared\/api\.js(\?.*)?$/, '') : '';
})();

// Thin client for the PHP backend (api/index.php). All calls send the session cookie and a CSRF token.
const api = (function(){
  let csrf = '';
  let bootTag = '', bootData = null;   // /bootstrap is polled: remember the last answer so an unchanged one costs almost nothing (HTTP 304)
  const url = path => DP_ROOT + '/api/index.php?r=' + encodeURIComponent(path).replace(/%2F/g, '/');
  async function call(method, path, body, retried){
    const opts = { method, credentials: 'same-origin', headers: { 'Accept': 'application/json' } };
    if (method === 'GET' && path === '/bootstrap' && bootTag) opts.headers['If-None-Match'] = bootTag;
    if (method !== 'GET'){
      opts.headers['Content-Type'] = 'application/json';
      opts.headers['X-CSRF-Token'] = csrf;
      opts.body = JSON.stringify(body || {});
    }
    if (location.protocol === 'file:'){
      const err = new Error('This page was opened as a local file (file://). It must be opened through a web server.');
      err.network = true; err.fileProtocol = true; throw err;
    }
    let res;
    try { res = await fetch(url(path), opts); }
    catch(e){ const err = new Error('Cannot reach the server. Start Apache and MySQL (XAMPP) and open the site from http://localhost/dastyabplus/'); err.network = true; err.down = true; throw err; }
    if (res.status === 304 && path === '/bootstrap' && bootData) return JSON.parse(JSON.stringify(bootData));
    let text = '', data = null;
    try { text = await res.text(); data = JSON.parse(text); } catch(e){ data = null; }
    if (data === null){
      const err = new Error();
      err.network = true; err.status = res.status; err.body = text.slice(0, 400);
      if (res.status >= 500){   // PHP answered but crashed (fatal error, bad database settings...): the real error is in the terminal running the server
        err.crashed = true;
        err.message = 'The PHP server crashed while handling this request (HTTP ' + res.status + ').';
      } else {                  // a plain file server answered (Live Server, python http.server, wrong folder...)
        err.notPhp = true;
        err.message = 'This address is not running the PHP backend.';
      }
      throw err;
    }
    if (res.status === 419 && !retried){ await api.session(); return call(method, path, body, true); }
    if (!res.ok){
      if (res.status === 401 && path.indexOf('/auth/') !== 0 && path !== '/session' && location.pathname.indexOf('/pages/') === -1){
        location.replace(DP_ROOT + '/pages/login.html');
      }
      const err = new Error((data && data.error) || ('Request failed (' + res.status + ')'));
      err.status = res.status; err.debug = data && data.debug; err.fields = (data && data.fields) || null; throw err;
    }
    if (data && data.csrf) csrf = data.csrf;
    if (method === 'GET' && path === '/bootstrap'){ bootTag = res.headers.get('ETag') || ''; bootData = data; }
    if (method === 'POST' && path.indexOf('/auth/') === 0){ bootTag = ''; bootData = null; }
    return data;
  }
  return {
    get:  p => call('GET', p),
    post: (p, b) => call('POST', p, b),
    async session(){ const d = await call('GET', '/session'); csrf = d.csrf; return d; }
  };
})();
