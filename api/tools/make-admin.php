<?php
declare(strict_types=1);
/**
 * Create an admin account, or promote an existing one. Command line only.
 *   php api/tools/make-admin.php you@yourdomain.pk                 (prompts for name/password if the account is new)
 *   php api/tools/make-admin.php you@yourdomain.pk --name="Atif Khan"
 *   php api/tools/make-admin.php you@yourdomain.pk --reset-password
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
define('ROOT_DIR', dirname(__DIR__, 2));
require __DIR__ . '/../src/core.php';
if (file_exists(__DIR__ . '/../src/AdminSchema.php')) {
    require_once __DIR__ . '/../src/AdminSchema.php';
    if (function_exists('adm_migrate')) { adm_migrate(); }
}

function opt(string $name): ?string { global $argv; foreach ($argv as $a) if (str_starts_with($a, "--$name=")) return substr($a, strlen($name) + 3); return null; }
function flag(string $name): bool { global $argv; return in_array("--$name", $argv, true); }
function ask(string $label, bool $secret = false): string {
    echo $label;
    $hide = $secret && stripos(PHP_OS, 'WIN') !== 0 && function_exists('shell_exec') && trim((string)@shell_exec('command -v stty')) !== '';
    if ($hide) shell_exec('stty -echo');
    $v = trim((string)fgets(STDIN));
    if ($hide) { shell_exec('stty echo'); echo "\n"; }
    return $v;
}
function bail(string $m): never { fwrite(STDERR, "$m\n"); exit(1); }

$email = strtolower((string)($argv[1] ?? ''));
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) bail('Usage: php api/tools/make-admin.php you@yourdomain.pk [--name="Full Name"] [--reset-password]');
try { $u = row('SELECT * FROM users WHERE email = ?', [$email]); }
catch (Throwable $e) { bail('Cannot read the database: ' . $e->getMessage() . "\nRun php api/install.php first and check api/config.local.php."); }

function new_password(): string {
    $p = opt('password') ?? ask('Password (min 8 characters): ', true);
    if (!valid_password($p)) bail(PASSWORD_RULE);
    if (opt('password') === null && ask('Repeat password: ', true) !== $p) bail('Passwords do not match.');
    return $p;
}

if ($u) {
    if ($u['role'] !== 'admin' || empty($u['admin_role'])) {
        q("UPDATE users SET role = 'admin', admin_role = 'super_admin', status = 'active' WHERE id = ?", [$u['id']]);
        echo "{$u['email']} is now a Super Administrator.\n";
    } else {
        echo "{$u['email']} is already an admin (role: " . ($u['admin_role'] ?? 'super_admin') . ").\n";
    }
    if (flag('reset-password')) {
        q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash(new_password(), PASSWORD_DEFAULT), $u['id']]);
        echo "Password updated.\n";
    }
    echo "Dedicated Admin Panel: http://localhost:8080/admin/\n";
    exit(0);
}
$name = opt('name') ?? ask('Full name (letters and spaces): ');
if (!preg_match('/^[A-Za-z ]{2,60}$/', $name)) bail('Name must be 2-60 letters/spaces.');
$pass = new_password();
q('INSERT INTO users (public_id, email, password_hash, role, admin_role, name, avatar, referral, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
  [new_public_id(), $email, password_hash($pass, PASSWORD_DEFAULT), 'admin', 'super_admin', $name, default_avatar('admin'), ref_code('admin'), time()]);
echo "Super Admin account created for $email.\n";
echo "Access the Dedicated Admin Panel at:\n  http://localhost:8080/admin/\nOr the main site login at:\n  http://localhost:8080/pages/login.html\n";
