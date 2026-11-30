<?php
declare(strict_types=1);
ini_set('display_errors', '0');   // PHP notices must never end up inside the JSON (errors go to the server log / terminal)
ob_start();                       // ...and neither may stray output from an include
define('ROOT_DIR', dirname(__DIR__));
require __DIR__ . '/src/core.php';
require __DIR__ . '/src/EscrowSchema.php';
require __DIR__ . '/src/AdminSchema.php';
foreach (['auth', 'state', 'catalog', 'bookings', 'social', 'account', 'provider', 'payments'] as $m) require __DIR__ . "/src/routes/$m.php";

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header('Referrer-Policy: same-origin');
header('X-Frame-Options: DENY');
header("Permissions-Policy: camera=(), microphone=(), geolocation=(self)");
ini_set('display_errors', '0');

if (($_GET['r'] ?? '') === '/env.js') {
    while (ob_get_level() > 0) ob_end_clean();
    header('Content-Type: application/javascript; charset=utf-8');
    $envData = [
        'SUPABASE_URL' => getenv('SUPABASE_URL') ?: 'https://eaynqpcxfhtzjeyxhego.supabase.co',
        'SUPABASE_ANON_KEY' => getenv('SUPABASE_ANON_KEY') ?: 'sb_publishable_JrqXXvZgGsa1yln1vNii5w_F3XMQNuh',
    ];
    echo 'window.__ENV = ' . json_encode($envData, JSON_UNESCAPED_SLASHES) . ';';
    exit;
}

try {
    escrow_migrate();   // silent, and a no-op once the escrow tables exist (inside try: a database problem now returns JSON instead of a PHP crash page)
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $path = '/' . trim((string)($_GET['r'] ?? ''), '/');
    $handler = $GLOBALS['__routes'][$method . ' ' . $path] ?? null;
    if (!$handler) fail('Not found.', 404);
    boot_session();
    if ($method !== 'GET') {
        $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (!is_string($sent) || !hash_equals($_SESSION['csrf'], $sent)) fail('Session expired. Please retry.', 419);
    }
    process_auto_approvals();
    $handler();
    fail('No response.', 500);
} catch (HttpError $e) {
    out(['error' => $e->getMessage(), 'fields' => $e->fields], $e->status);
} catch (Throwable $e) {
    error_log('[dastyabplus] ' . $e);
    out(['error' => 'Server error. Please try again.'] + (cfg('env') === 'local' && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true) ? ['debug' => $e->getMessage()] : []), 500);
}

