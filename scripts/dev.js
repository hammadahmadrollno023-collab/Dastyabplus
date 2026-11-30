#!/usr/bin/env node
'use strict';
/*
 * DastyabPlus.pk development launcher  -  `npm run dev`
 *
 * There is nothing to build and nothing to `npm install`: the site is plain HTML/CSS/JS served by PHP.
 * This script only
 *   1. finds PHP 8.1+ (PHP_BIN, PATH, XAMPP, Homebrew ...),
 *   2. prepares the database (local default: the built-in SQLite file - no setup needed; DP_DB_DRIVER=pgsql uses Supabase/PostgreSQL from api/config.local.php),
 *   3. starts PHP's built-in web server on http://localhost:8080 (next free port if that one is busy).
 *
 * Other commands (all prepare the database the same way):
 *   npm run install-db                      create / upgrade the tables
 *   npm run make-admin -- you@example.com   create or promote the first admin
 *   npm run remove-demo-data [-- --yes]     delete the old demo accounts (preview first)
 *
 * Options / environment:  PORT=3000  HOST=0.0.0.0  PHP_BIN=/path/to/php  DP_DB_DRIVER=sqlite|pgsql  --open
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const IS_WIN = process.platform === 'win32';
const argv = process.argv.slice(2);
const command = ['install', 'make-admin', 'remove-demo-data'].includes(argv[0]) ? argv[0] : 'serve';
const rest = command === 'serve' ? argv : argv.slice(1);

const c = (code, s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const info = s => console.log(c(36, '›') + ' ' + s);
const ok = s => console.log(c(32, '✓') + ' ' + s);
const warn = s => console.log(c(33, '!') + ' ' + s);
function die(msg){ console.error('\n' + c(31, '✗ ' + msg) + '\n'); process.exit(1); }

/* ---------- 1. find PHP ---------- */
function phpCandidates(){
  const list = [];
  if (process.env.PHP_BIN) list.push(process.env.PHP_BIN);
  list.push('php');
  if (IS_WIN) {
    for (const d of ['C:\\xampp\\php', 'D:\\xampp\\php', 'C:\\wamp64\\bin\\php', 'C:\\laragon\\bin\\php', 'C:\\php']) {
      list.push(path.join(d, 'php.exe'));
      try { // WAMP / Laragon keep one folder per PHP version
        for (const sub of fs.readdirSync(d)) list.push(path.join(d, sub, 'php.exe'));
      } catch (e) { /* folder not present */ }
    }
  } else {
    list.push('/opt/lampp/bin/php', '/opt/homebrew/bin/php', '/usr/local/bin/php', '/usr/bin/php', '/Applications/XAMPP/xamppfiles/bin/php');
  }
  return list;
}
function probePhp(bin){
  const r = spawnSync(bin, ['-r', 'echo PHP_VERSION_ID, "|", implode(",", array_map("strtolower", get_loaded_extensions()));'], { encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  const [id, exts] = String(r.stdout).trim().split('|');
  return { bin, id: parseInt(id, 10), ext: new Set((exts || '').split(',')) };
}
function findPhp(){
  let best = null;
  for (const bin of phpCandidates()) {
    const p = probePhp(bin);
    if (!p) continue;
    if (p.id >= 80100) return p;
    if (!best) best = p;
  }
  if (best) die(`PHP ${Math.floor(best.id / 10000)}.${Math.floor(best.id / 100) % 100} was found (${best.bin}) but PHP 8.1 or newer is required.\nUpdate XAMPP / PHP, or point PHP_BIN at a newer php executable.`);
  die('PHP was not found.\n\n  • Windows: install XAMPP (https://www.apachefriends.org) - it is detected automatically.\n  • macOS:   brew install php\n  • Linux:   sudo apt install php-cli php-sqlite3 php-pgsql php-mbstring php-gd\n\nThen run  npm run dev  again (or set PHP_BIN to the php executable).');
}

/* ---------- 2. database ---------- */
function runPhp(php, args, env, stdio){
  return spawnSync(php.bin, args, { cwd: ROOT, env: Object.assign({ DP_ENV: 'local', DP_MAIL_DRIVER: 'log' }, process.env, env), stdio: stdio || 'inherit', encoding: 'utf8' });
}
function installDb(php, driver){
  const env = driver ? { DP_DB_DRIVER: driver } : {};
  const r = runPhp(php, [path.join('api', 'install.php')], env, 'pipe');
  return { ok: r.status === 0, out: String(r.stdout || '') + String(r.stderr || '') };
}
// Returns the environment overrides the server must run with (so it talks to the database that was just prepared).
// Local default = SQLite: no database server, no internet, nothing to configure. Set DP_DB_DRIVER=pgsql to use
// Supabase / PostgreSQL with the credentials from api/config.local.php (or the DP_DB_* variables).
function prepareDatabase(php){
  const forced = String(process.env.DP_DB_DRIVER || '').toLowerCase();
  const driver = ['pgsql', 'postgres', 'postgresql', 'mysql'].includes(forced) ? 'pgsql' : 'sqlite';
  const ext = driver === 'sqlite' ? 'pdo_sqlite' : 'pdo_pgsql';
  if (!php.ext.has(ext)) die(`The PHP extension "${ext}" is not enabled.\nEnable it in php.ini (XAMPP: remove the ";" before extension=${ext.replace('pdo_', 'pdo_')}).` + (driver === 'pgsql' ? '\nOr unset DP_DB_DRIVER to use the built-in SQLite database for local testing.' : ''));
  const r = installDb(php, driver);
  if (!r.ok) {
    if (driver === 'pgsql') die('Could not connect to the PostgreSQL / Supabase database:\n' + r.out.trim() + '\n\nTip: unset DP_DB_DRIVER to use the built-in SQLite database for local testing.');
    die('Could not prepare the SQLite database:\n' + r.out.trim());
  }
  if (driver === 'sqlite') {
    ok('Database ready (built-in SQLite file: api/storage/dastyab.sqlite - no database server needed).');
    info('To use Supabase / PostgreSQL instead, start with DP_DB_DRIVER=pgsql (PowerShell:  $env:DP_DB_DRIVER="pgsql"; npm run dev).');
  } else ok('Database ready (PostgreSQL / Supabase, settings from api/config.local.php).');
  return { DP_DB_DRIVER: driver };
}
function checkExtensions(php){
  const missing = ['pdo', 'mbstring', 'openssl', 'json'].filter(e => !php.ext.has(e));
  if (missing.length) die('These required PHP extensions are not enabled: ' + missing.join(', ') + '.\nEnable them in php.ini (XAMPP: remove the ";" before the extension line) and run again.');
  if (!php.ext.has('gd')) warn('The PHP "gd" extension is not enabled - photo uploads (avatars, gigs, CNIC pictures) will fail until you enable it in php.ini.');
}

/* ---------- 3. web server ---------- */
function portFree(host, port){
  return new Promise(resolve => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.once('listening', () => s.close(() => resolve(true)));
    s.listen(port, host);
  });
}
async function pickPort(host, wanted){
  for (let p = wanted; p < wanted + 25; p++) if (await portFree(host, p)) return p;
  die(`No free port found between ${wanted} and ${wanted + 24}. Set PORT to a free one.`);
}

async function main(){
  const php = findPhp();
  checkExtensions(php);
  info(`PHP ${Math.floor(php.id / 10000)}.${Math.floor(php.id / 100) % 100}.${php.id % 100} (${php.bin})`);
  const dbEnv = prepareDatabase(php);

  if (command === 'install') { ok('Done.'); return; }
  if (command === 'make-admin') {
    const r = runPhp(php, [path.join('api', 'tools', 'make-admin.php'), ...rest], dbEnv, 'inherit');
    process.exit(r.status === null ? 1 : r.status);
  }
  if (command === 'remove-demo-data') {
    const r = runPhp(php, [path.join('api', 'tools', 'remove-demo-data.php'), ...rest], dbEnv, 'inherit');
    process.exit(r.status === null ? 1 : r.status);
  }

  const host = process.env.HOST || 'localhost';
  const wanted = parseInt(process.env.PORT || '8080', 10) || 8080;
  const port = await pickPort(host, wanted);
  if (port !== wanted) warn(`Port ${wanted} is busy - using ${port} instead.`);
  const shown = host === '0.0.0.0' || host === '::' ? 'localhost' : host;
  const url = `http://${shown}:${port}/`;

  console.log('\n' + c(1, '  DastyabPlus.pk is running'));
  console.log('  ' + c(36, url));
  console.log('  Sign up from the login page, or create the first admin with:');
  console.log('  ' + c(2, 'npm run make-admin -- you@example.com'));
  console.log('  Press Ctrl+C to stop.\n');

  const server = spawn(php.bin, ['-S', `${host}:${port}`, '-t', ROOT, path.join('scripts', 'dev-router.php')], {
    cwd: ROOT, stdio: 'inherit', env: Object.assign({ DP_ENV: 'local', DP_MAIL_DRIVER: 'log' }, process.env, dbEnv)
  });
  server.on('error', e => die('Could not start the PHP server: ' + e.message));
  server.on('exit', code => process.exit(code === null ? 0 : code));
  const stop = () => { try { server.kill(); } catch (e) { /* already gone */ } };
  process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('exit', stop);

  if (argv.includes('--open')) {
    const opener = IS_WIN ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    try { spawn(opener[0], opener[1], { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch (e) { /* no browser available */ }
  }
}
main().catch(e => die(e && e.message ? e.message : String(e)));
