<?php
/**
 * Router for PHP's built-in web server (`npm run dev`, START-LOCAL.bat).
 * The built-in server ignores .htaccess, so the protections those files give on Apache are repeated here:
 * source code, config, database files, private CNIC photos and tooling can never be fetched over HTTP.
 * Everything else is served normally (return false = "serve the requested file / run the PHP script").
 */
$path = rawurldecode((string)parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH));
$path = '/' . ltrim(str_replace('\\', '/', $path), '/');

$blocked = strpos($path, "\0") !== false || strpos($path, '..') !== false
    || preg_match('#^/(api/(storage|src|lib|tools)|scripts|database|node_modules|\.git)(/|$)#i', $path)
    || preg_match('#^/api/config(\.local|\.local\.sample)?\.php$#i', $path)
    || preg_match('#^/uploads/.*\.(php\d?|phtml|phar|pht|phps)$#i', $path)
    || preg_match('#\.(sqlite3?|db|log|sql|bat|sh|env)$#i', $path)
    || preg_match('#(^|/)(package(-lock)?\.json|\.gitignore|\.htaccess|\.env(\.example)?|README\.md|START-LOCAL\.bat)$#i', $path);

if ($blocked) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo "Forbidden\n";
    return true;
}

// Friendly shortcuts for auth pages and /admin
if ($path === '/signup') {
    header('Location: /pages/signup.html', true, 302);
    return true;
}
if ($path === '/login') {
    header('Location: /pages/login.html', true, 302);
    return true;
}
if ($path === '/admin') {
    header('Location: /admin/', true, 301);
    return true;
}

// Redirect accidental relative paths from /admin/ to root public paths
if (preg_match('#^/admin/pages/(.*)$#i', $path, $m)) {
    header('Location: /pages/' . $m[1], true, 302);
    return true;
}
if (preg_match('#^/admin/(img|css|js|assets|uploads)/(.*)$#i', $path, $m)) {
    header('Location: /' . $m[1] . '/' . $m[2], true, 302);
    return true;
}

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: same-origin');
return false;
