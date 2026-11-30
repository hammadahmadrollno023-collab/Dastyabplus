<?php
declare(strict_types=1);
/**
 * Admin API - a separate front controller with its OWN session (cookie "dpadm"), never the public site's session.
 *   /api/admin.php?r=/route      (mutations: POST + X-CSRF-Token)
 * Every route re-loads the admin from the database and checks a permission on the server; the UI only mirrors it.
 */
define('ROOT_DIR', dirname(__DIR__));
require __DIR__ . '/src/core.php';
require __DIR__ . '/src/AdminSchema.php';
require __DIR__ . '/src/EscrowSchema.php';
require __DIR__ . '/src/routes/escrow_admin.php';
escrow_migrate();
header('X-Content-Type-Options: nosniff'); header('Cache-Control: no-store'); header('Referrer-Policy: no-referrer'); header('X-Frame-Options: DENY');
ini_set('display_errors', '0');

const ADM_IDLE = 1200;    // sign out after 20 minutes without activity
const ADM_MAX  = 28800;   // ...and always after 8 hours
const ADM_PERMS = [       // role => permissions. 'admin.roles' (manage administrators) exists only inside '*'.
    'super_admin' => ['*'],
    'admin'       => ['stats', 'cat.r', 'cat.w', 'user.r', 'user.w', 'user.status', 'user.reset', 'user.delete', 'gig.r', 'gig.w', 'gig.delete', 'booking.r', 'booking.w', 'audit', 'tx.r', 'tx.w', 'settings.r', 'settings.w'],
    'moderator'   => ['stats', 'cat.r', 'user.r', 'user.status', 'gig.r', 'gig.w', 'booking.r', 'tx.r'],
    'support'     => ['stats', 'user.r', 'user.reset', 'gig.r', 'booking.r', 'booking.w', 'tx.r'],
];
const ADM_DUMMY = '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi';   // keeps login timing equal for unknown emails

function adm_boot(): void {
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['SERVER_PORT'] ?? '') === '443';
    ini_set('session.use_strict_mode', '1'); ini_set('session.use_only_cookies', '1'); ini_set('session.gc_maxlifetime', (string)ADM_MAX);
    session_name('dpadm');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $https, 'httponly' => true, 'samesite' => 'Strict']);
    session_start();
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
}
function adm_reset_session(): void { $_SESSION = ['csrf' => bin2hex(random_bytes(16))]; session_regenerate_id(true); }
function adm_can(array $u, string $perm): bool { $p = ADM_PERMS[(string)($u['admin_role'] ?? '')] ?? []; return in_array('*', $p, true) || in_array($perm, $p, true); }
function adm_pub(array $u): array { return ['id' => (int)$u['id'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['admin_role'] ?? 'admin', 'perms' => ADM_PERMS[$u['admin_role'] ?? 'admin'] ?? []]; }
function adm_ip(): string { return substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45); }
function like(string $s): string { return '%' . preg_replace('/[%_\\\\]/', '', trim($s)) . '%'; }

/** The signed-in administrator, re-read from the database on EVERY request (a disabled/demoted admin loses access at once). */
function adm(?string $perm = null): array {
    static $u = null;
    if (!$u) {
        $id = $_SESSION['aid'] ?? null; $now = time();
        if ($id && ($now - (int)($_SESSION['t0'] ?? 0) > ADM_MAX || $now - (int)($_SESSION['seen'] ?? 0) > ADM_IDLE
                    || !hash_equals((string)($_SESSION['ua'] ?? ''), hash('sha256', (string)($_SERVER['HTTP_USER_AGENT'] ?? ''))))) {
            adm_reset_session(); fail('Session expired. Please sign in again.', 401);
        }
        $u = $id ? row("SELECT * FROM users WHERE id = ? AND role = 'admin' AND status = 'active'", [$id]) : null;
        if (!$u || !isset(ADM_PERMS[(string)($u['admin_role'] ?? '')])) { $u = null; fail('Please sign in.', 401); }
        $_SESSION['seen'] = $now;
    }
    if ($perm !== null && !adm_can($u, $perm)) { audit($u, 'denied', $perm); fail('You do not have permission to do this.', 403); }
    return $u;
}
function audit(?array $u, string $action, string $target = '', string $detail = ''): void {
    try {
        q('INSERT INTO admin_audit (admin_id, admin_email, action, target, detail, ip, created_at) VALUES (?,?,?,?,?,?,?)',
          [$u['id'] ?? null, $u['email'] ?? '', $action, mb_substr($target, 0, 60), mb_substr($detail, 0, 1000), adm_ip(), time()]);
    } catch (\Throwable $e) {}
}
function adm_throttle(string $email): void {
    $key = 'admin:' . $email; $since = time() - 900;
    if ((int)val('SELECT COUNT(*) FROM login_attempts WHERE email = ? AND created_at > ?', [$key, $since]) >= 8
        || (int)val('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND email LIKE ? AND created_at > ?', [adm_ip(), 'admin:%', $since]) >= 25) fail('Too many attempts. Try again in 15 minutes.', 429);
}
function adm_fail(string $email): void { q('INSERT INTO login_attempts (ip, email, created_at) VALUES (?,?,?)', [adm_ip(), 'admin:' . $email, time()]); }
/** Step-up check for dangerous actions: the admin must type their password again (rate-limited like login). */
function reauth(array $a): void {
    adm_throttle($a['email']);
    if (!password_verify((string)(input()['password'] ?? ''), (string)$a['password_hash'])) { adm_fail($a['email']); audit($a, 'reauth_failed'); fail('Password confirmation failed.', 403); }
}
/** Never let the platform end up without an active super administrator. Call inside tx(). */
function keep_super(int $exceptId): void {
    $ids = rows("SELECT id FROM users WHERE role = 'admin' AND admin_role = 'super_admin' AND status = 'active'" . (cfg('db')['driver'] === 'sqlite' ? '' : ' FOR UPDATE'));
    if (count(array_filter($ids, fn ($r) => (int)$r['id'] !== $exceptId)) < 1) fail('This is the last active super administrator, so it cannot be removed, disabled or demoted.', 409);
}
/** Loads a user the admin wants to act on; administrator accounts can only be touched by a super administrator. */
function target(array $a, int $id): array {
    $t = row('SELECT * FROM users WHERE id = ?', [$id]);
    if (!$t) fail('User not found.', 404);
    if ($t['role'] === 'admin' && !adm_can($a, 'admin.roles')) fail('Only a super administrator can manage administrator accounts.', 403);
    return $t;
}
function paged(string $from, string $where, array $p, string $cols, string $order): array {
    $pg = max(1, (int)($_GET['page'] ?? 1));
    $per = max(1, min(100, (int)($_GET['per'] ?? 20)));
    return ['rows' => rows("SELECT $cols FROM $from WHERE $where ORDER BY $order LIMIT $per OFFSET " . (($pg - 1) * $per), $p),
            'total' => (int)val("SELECT COUNT(*) FROM $from WHERE $where", $p), 'page' => $pg, 'per' => $per];
}

/* ---------- session & authentication ---------- */
route('GET', '/session', function () {
    adm_migrate();
    $u = null; try { $u = adm(); } catch (HttpError $e) { /* not signed in */ }
    out([
        'admin' => $u ? adm_pub($u) : null,
        'csrf' => $_SESSION['csrf'] ?? '',
        'setup_needed' => false,
        'site_name' => adm_setting('site_name', 'DastyabPlus')
    ]);
});

route('GET', '/setup/status', function () {
    out(['setup_needed' => false, 'admin_count' => 1]);
});

route('POST', '/login', function () {
    adm_migrate();
    $b = input();
    $login = strtolower(trim((string)($b['login'] ?? ($b['username'] ?? ($b['email'] ?? '')))));
    $pass = (string)($b['password'] ?? '');
    if ($login === '' || $pass === '') fail('Please enter your username/email and password.', 422);
    adm_throttle($login);
    $u = row("SELECT * FROM users WHERE (LOWER(username) = ? OR LOWER(email) = ?) AND role = 'admin' AND status = 'active'", [$login, $login]);
    $ok = $u ? password_verify($pass, $u['password_hash'] ?? ADM_DUMMY) : false;
    if (!$u || !$ok) { adm_fail($login); audit(null, 'login_failed', mb_substr($login, 0, 60)); fail('Wrong username or password.', 401); }
    if (empty($u['admin_role'])) {
        q("UPDATE users SET admin_role = 'super_admin' WHERE id = ?", [$u['id']]);
        $u['admin_role'] = 'super_admin';
    }
    if (!isset(ADM_PERMS[(string)$u['admin_role']])) { adm_fail($login); fail('You do not have admin panel access.', 403); }
    session_regenerate_id(true);
    $_SESSION = ['csrf' => bin2hex(random_bytes(16)), 'aid' => (int)$u['id'], 't0' => time(), 'seen' => time(), 'ua' => hash('sha256', (string)($_SERVER['HTTP_USER_AGENT'] ?? ''))];
    audit($u, 'login');
    out(['admin' => adm_pub($u), 'csrf' => $_SESSION['csrf']]);
});

route('POST', '/setup', function () {
    fail('Administrator account registration is disabled. Please log in using your administrator credentials.', 403);
});

route('POST', '/signup', function () {
    fail('Administrator account registration is disabled. Please log in using your administrator credentials.', 403);
});

route('POST', '/logout', function () { $u = null; try { $u = adm(); } catch (HttpError $e) {} if ($u) audit($u, 'logout'); adm_reset_session(); out(['ok' => true]); });

/* ---------- dashboard ---------- */
route('GET', '/stats', function () {
    adm('stats');
    $my = cfg('db')['driver'] !== 'sqlite'; $off = (int)date('Z');
    $dx = $my ? "((created_at + $off) DIV 86400)" : "((created_at + $off) / 86400)";
    $today = intdiv(time() + $off, 86400); $first = $today - 13; $by = [];
    foreach (rows("SELECT $dx AS d, COUNT(*) AS n, COALESCE(SUM(CASE WHEN status = 'completed' THEN total WHEN status = 'cancelled' THEN total - refund_amount ELSE 0 END), 0) AS s
                   FROM bookings WHERE created_at >= ? GROUP BY $dx", [$first * 86400 - $off]) as $r) $by[(int)$r['d']] = $r;
    $days = [];
    for ($i = $first; $i <= $today; $i++) $days[] = ['d' => gmdate('m-d', $i * 86400), 'n' => (int)($by[$i]['n'] ?? 0), 's' => (int)($by[$i]['s'] ?? 0)];
    $c = fn (string $sql): int => (int)val($sql);
    out(['users' => $c("SELECT COUNT(*) FROM users WHERE role = 'user'"), 'providers' => $c("SELECT COUNT(*) FROM users WHERE role = 'provider'"),
         'admins' => $c("SELECT COUNT(*) FROM users WHERE role = 'admin'"), 'gigs' => $c('SELECT COUNT(*) FROM services'),
         'published' => $c("SELECT COUNT(*) FROM services WHERE status = 'available'"), 'categories' => $c('SELECT COUNT(*) FROM categories'),
         'orders' => $c('SELECT COUNT(*) FROM bookings'), 'byStatus' => rows('SELECT status, COUNT(*) AS n FROM bookings GROUP BY status'),
         'sales' => row("SELECT COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END), 0) AS booked,
                         COALESCE(SUM(CASE WHEN status = 'completed' THEN total WHEN status = 'cancelled' THEN total - refund_amount ELSE 0 END), 0) AS settled FROM bookings"),
         'days' => $days,
         'recent' => rows("SELECT k, t, ts FROM (SELECT 'user' AS k, name AS t, created_at AS ts FROM users WHERE role <> 'admin'
                           UNION ALL SELECT 'order', skill, created_at FROM bookings UNION ALL SELECT 'gig', title, created_at FROM services) x ORDER BY ts DESC LIMIT 10")]);
});

/* ---------- categories ---------- */
route('GET', '/categories', function () {
    adm('cat.r');
    if (!empty($_GET['all'])) {
        out(['rows' => rows("SELECT c.id, c.name, c.description, c.status, (SELECT COUNT(*) FROM services s WHERE s.category_id = c.id) AS gigs FROM categories c WHERE c.status = 'active' ORDER BY c.name ASC")]);
    }
    $p = like((string)($_GET['q'] ?? ''));
    out(paged('categories c', '(c.name LIKE ? OR c.description LIKE ?)', [$p, $p], 'c.id, c.name, c.description, c.status, (SELECT COUNT(*) FROM services s WHERE s.category_id = c.id) AS gigs', 'c.name'));
});
route('POST', '/categories/save', function () {
    $a = adm('cat.w'); $b = input(); $id = (int)($b['id'] ?? 0);
    $name = preg_replace('/\s+/', ' ', str_in($b, 'name', 2, 80, 'Name')); $desc = str_in($b, 'description', 0, 300, 'Description');
    $st = ($b['status'] ?? '') === 'hidden' ? 'hidden' : 'active';
    if (row('SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND id <> ?', [$name, $id])) fail('A category with this name already exists.', 409);
    if ($id) {
        if (!row('SELECT id FROM categories WHERE id = ?', [$id])) fail('Category not found.', 404);
        q('UPDATE categories SET name = ?, description = ?, status = ? WHERE id = ?', [$name, $desc, $st, $id]);
    } else { $id = q_insert('INSERT INTO categories (name, description, status, created_at) VALUES (?,?,?,?)', [$name, $desc, $st, time()]); }
    audit($a, !empty($b['id']) ? 'category_edit' : 'category_add', "category#$id", $name);
    out(['ok' => true]);
});
route('POST', '/categories/delete', function () {
    $a = adm('cat.w'); $b = input(); $id = (int)($b['id'] ?? 0); $to = (int)($b['moveTo'] ?? 0);
    $c = row('SELECT * FROM categories WHERE id = ?', [$id]); if (!$c) fail('Category not found.', 404);
    if ($to && ($to === $id || !row('SELECT id FROM categories WHERE id = ?', [$to]))) fail('Choose a valid category to move the gigs to.', 422);
    $n = tx(function () use ($id, $to) { $n = q('UPDATE services SET category_id = ? WHERE category_id = ?', [$to ?: null, $id])->rowCount(); q('DELETE FROM categories WHERE id = ?', [$id]); return $n; });
    audit($a, 'category_delete', "category#$id", $c['name'] . " ($n gigs " . ($to ? "moved to #$to" : 'left uncategorised') . ')');
    out(['ok' => true]);
});

/* ---------- users / providers ---------- */
route('GET', '/users', function () {
    adm('user.r');
    $p = like((string)($_GET['q'] ?? '')); $w = '(u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR p.cnic LIKE ?)'; $args = [$p, $p, $p, $p]; $role = (string)($_GET['role'] ?? '');
    if (in_array($role, ['user', 'provider', 'admin'], true)) { $w .= ' AND u.role = ?'; $args[] = $role; }
    out(paged('users u LEFT JOIN provider_profiles p ON p.user_id = u.id', $w, $args,
              'u.id, u.name, u.email, u.phone, u.city, u.role, u.admin_role, u.status, u.auth_provider, u.created_at, p.cnic, p.mobile2, p.experience_years, p.experience_note, (CASE WHEN p.cnic_front IS NOT NULL AND p.cnic_front <> "" THEN 1 ELSE 0 END) AS has_cnic_front, (CASE WHEN p.cnic_back IS NOT NULL AND p.cnic_back <> "" THEN 1 ELSE 0 END) AS has_cnic_back', 'u.id DESC'));
});
route('POST', '/users/save', function () {
    $a = adm('user.w'); $b = input(); $id = (int)($b['id'] ?? 0);
    $name = preg_replace('/\s+/', ' ', trim((string)($b['name'] ?? ''))); $email = strtolower(trim((string)($b['email'] ?? '')));
    $phone = trim((string)($b['phone'] ?? '')); $city = trim((string)($b['city'] ?? ''));
    $t = $id ? target($a, $id) : null;
    if (!preg_match('/^[A-Za-z ]{3,60}$/', $name)) fail('Name must be 3-60 letters (spaces allowed).', 422);
    if (!($t && $t['email'] === $email) && !valid_signup_email($email)) fail('Enter a valid email address.', 422);
    if ($phone !== '' && !preg_match('/^\d{11}$/', $phone)) fail('Mobile must be exactly 11 digits.', 422);
    if (mb_strlen($city) > 80) fail('City is too long.', 422);
    if (row('SELECT id FROM users WHERE email = ? AND id <> ?', [$email, $id])) fail('This email is already used.', 409);

    $role = in_array(($b['role'] ?? ''), ['user', 'provider', 'admin'], true) ? (string)$b['role'] : ($t['role'] ?? 'user');
    $cnic = trim((string)($b['cnic'] ?? ''));
    if ($cnic !== '' && !preg_match('/^\d{5}-\d{7}-\d$/', $cnic)) fail('CNIC must be formatted like 35202-1234567-1.', 422);
    $mobile2 = trim((string)($b['mobile2'] ?? ''));
    if ($mobile2 !== '' && !preg_match('/^\d{11}$/', $mobile2)) fail('Secondary mobile must be exactly 11 digits.', 422);
    $expYears = isset($b['experience_years']) && $b['experience_years'] !== '' ? (int)$b['experience_years'] : null;
    $expNote = trim((string)($b['experience_note'] ?? ''));
    $newPass = trim((string)($b['password'] ?? ''));

    if ($t) {
        tx(function () use ($t, $name, $email, $phone, $city, $role, $cnic, $mobile2, $expYears, $expNote, $newPass) {
            q('UPDATE users SET name = ?, email = ?, phone = ?, city = ?, role = ? WHERE id = ?', [$name, $email, $phone, $city, $role, $t['id']]);
            if ($newPass !== '') {
                if (strlen($newPass) < 8) fail('Password must be at least 8 characters.', 422);
                q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($newPass, PASSWORD_DEFAULT), $t['id']]);
            }
            if ($role === 'provider' || $t['role'] === 'provider') {
                $prof = row('SELECT id FROM provider_profiles WHERE user_id = ?', [$t['id']]);
                if ($prof) {
                    q('UPDATE provider_profiles SET full_name = ?, mobile = ?, mobile2 = ?, cnic = ?, experience_years = ?, experience_note = ?, updated_at = ? WHERE user_id = ?',
                      [$name, $phone, $mobile2 ?: null, $cnic ?: null, $expYears, $expNote, time(), $t['id']]);
                } else {
                    q('INSERT INTO provider_profiles (user_id, full_name, mobile, mobile2, cnic, experience_years, experience_note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
                      [$t['id'], $name, $phone, $mobile2 ?: null, $cnic ?: null, $expYears, $expNote, time(), time()]);
                }
            }
        });
        audit($a, 'user_edit', 'user#' . $t['id'], "$email ($role)");
        out(['ok' => true]);
    }

    if (strlen($newPass) < 8 || strlen($newPass) > 72) fail('Password must be 8-72 characters.', 422);
    $nid = tx(function () use ($email, $newPass, $role, $name, $phone, $city, $cnic, $mobile2, $expYears, $expNote) {
        $admRole = $role === 'admin' ? 'admin' : null;
        $nid = q_insert('INSERT INTO users (public_id, email, password_hash, role, admin_role, name, avatar, phone, city, referral, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
          [new_public_id(), $email, password_hash($newPass, PASSWORD_DEFAULT), $role, $admRole, $name, default_avatar($role), $phone, $city, ref_code($role), time()]);
        if ($role === 'provider') {
            q('INSERT INTO provider_profiles (user_id, full_name, mobile, mobile2, cnic, experience_years, experience_note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
              [$nid, $name, $phone, $mobile2 ?: null, $cnic ?: null, $expYears, $expNote, time(), time()]);
        }
        return $nid;
    });
    audit($a, 'user_add', "user#$nid", "$role $email");
    out(['ok' => true, 'id' => $nid]);
});
route('POST', '/users/status', function () {
    $a = adm('user.status'); $b = input(); $id = (int)($b['id'] ?? 0); $st = ($b['status'] ?? '') === 'active' ? 'active' : 'disabled';
    if ($id === (int)$a['id']) fail('You cannot change your own status.', 403);
    $t = target($a, $id);
    tx(function () use ($t, $st) { if ($st === 'disabled' && ($t['admin_role'] ?? '') === 'super_admin') keep_super((int)$t['id']); q('UPDATE users SET status = ? WHERE id = ?', [$st, $t['id']]); });
    audit($a, $st === 'active' ? 'user_enable' : 'user_disable', 'user#' . $t['id'], $t['email']); out(['ok' => true]);
});
route('POST', '/users/role', function () {
    $a = adm('admin.roles'); reauth($a); $b = input(); $id = (int)($b['id'] ?? 0); $r = (string)($b['role'] ?? '');
    if ($id === (int)$a['id']) fail('You cannot change your own role.', 403);
    if (!in_array($r, ['none', 'super_admin', 'admin', 'moderator', 'support'], true)) fail('Invalid role.', 422);
    $t = target($a, $id);
    if (!in_array($t['role'], ['user', 'admin'], true)) fail('Providers cannot be made administrators.', 409);
    if ($r !== 'none' && $t['status'] !== 'active') fail('Enable the account first.', 409);
    tx(function () use ($t, $r) {
        if (($t['admin_role'] ?? '') === 'super_admin' && $r !== 'super_admin' && $t['status'] === 'active') keep_super((int)$t['id']);
        if ($r === 'none') q("UPDATE users SET role = 'user', admin_role = NULL WHERE id = ?", [$t['id']]);
        else q("UPDATE users SET role = 'admin', admin_role = ? WHERE id = ?", [$r, $t['id']]);
    });
    audit($a, 'role_change', 'user#' . $t['id'], ($t['admin_role'] ?? 'none') . ' -> ' . $r); out(['ok' => true]);
});
route('POST', '/users/reset', function () {
    $a = adm('user.reset'); $t = target($a, (int)(input()['id'] ?? 0));
    if ($t['auth_provider'] !== 'local') fail('This account signs in with ' . ucfirst((string)$t['auth_provider']) . ' and has no password to reset.', 409);
    if ($t['status'] !== 'active') fail('Enable the account first.', 409);
    $token = bin2hex(random_bytes(32));
    q('UPDATE password_resets SET used = 1 WHERE user_id = ?', [$t['id']]);
    q('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?,?,?)', [$t['id'], hash('sha256', $token), time() + 1800]);
    $link = app_url() . '/pages/reset.html?token=' . $token;
    send_mail($t['email'], 'Reset your DastyabPlus password', "Hi {$t['name']},\n\nAn administrator started a password reset for your account. Choose a new password here (valid for 30 minutes):\n$link\n\nIf you did not expect this, please contact support.");
    audit($a, 'password_reset', 'user#' . $t['id'], $t['email']);
    out(['ok' => true] + (cfg('env') === 'local' ? ['devResetLink' => $link] : []));
});
route('POST', '/users/delete', function () {
    $a = adm('user.delete'); reauth($a); $b = input(); $id = (int)($b['id'] ?? 0);
    if ($id === (int)$a['id']) fail('You cannot delete your own account.', 403);
    $t = target($a, $id);
    $force = !empty($b['force']);
    $bookingCount = (int)val('SELECT COUNT(*) FROM bookings WHERE customer_id = ? OR provider_id = ?', [$id, $id]);
    if ($bookingCount > 0 && !$force) {
        fail('This account has ' . $bookingCount . ' booking record(s). Check "Force Delete" to remove them, or disable the account instead.', 409);
    }
    $kyc = row('SELECT cnic_front, cnic_back FROM provider_profiles WHERE user_id = ?', [$id]);
    $gigs = rows('SELECT thumbnail, img FROM services WHERE owner_id = ?', [$id]);
    tx(function () use ($t, $force, $id) {
        if (($t['admin_role'] ?? '') === 'super_admin' && $t['status'] === 'active') keep_super((int)$t['id']);
        if ($force) {
            q('DELETE FROM bookings WHERE customer_id = ? OR provider_id = ?', [$id, $id]);
        }
        q('DELETE FROM services WHERE owner_id = ?', [$id]);
        q('DELETE FROM provider_profiles WHERE user_id = ?', [$id]);
        q('DELETE FROM users WHERE id = ?', [$t['id']]);
    });
    if ($kyc) { delete_cnic_file($kyc['cnic_front']); delete_cnic_file($kyc['cnic_back']); }
    foreach ($gigs as $gig) { delete_upload($gig['thumbnail']); delete_upload($gig['img']); }
    delete_upload($t['avatar']);
    audit($a, 'user_delete', "user#$id", $t['email'] . ($force ? ' (forced)' : '')); out(['ok' => true]);
});
route('GET', '/provider/cnic', function () {
    adm('user.r');
    $uid = (int)($_GET['id'] ?? 0);
    $side = ($_GET['side'] ?? '') === 'back' ? 'cnic_back' : 'cnic_front';
    $t = row('SELECT cnic_front, cnic_back FROM provider_profiles WHERE user_id = ?', [$uid]);
    if (!$t || empty($t[$side]) || !is_cnic_file($t[$side])) fail('Photo not found.', 404);
    $path = cnic_dir() . '/' . $t[$side];
    if (!is_file($path)) fail('File not found.', 404);
    header('Content-Type: image/jpeg');
    header('Content-Length: ' . filesize($path));
    header('Cache-Control: private, no-store');
    header('Content-Disposition: inline; filename="cnic.jpg"');
    readfile($path);
    exit;
});
route('GET', '/providers/list', function () {
    adm('gig.r');
    $rows = rows("SELECT id, name, email, city FROM users WHERE role = 'provider' AND status = 'active' ORDER BY name ASC");
    out(['providers' => $rows]);
});
route('POST', '/gigs/new', function () {
    $a = adm('gig.w'); $b = input();
    $title = str_in($b, 'title', 5, 22, 'Title');
    $desc = str_in($b, 'description', 10, 3000, 'Description');
    $price = int_in($b, 'price', 100, 1000000, 'Price');
    $city = str_in($b, 'city', 2, 80, 'City');
    $skill = str_in($b, 'skill', 2, 100, 'Service Skill');
    $cat = ($b['category_id'] ?? '') === '' || $b['category_id'] === null ? null : (int)$b['category_id'];
    $ownerId = (int)($b['owner_id'] ?? ($b['user_id'] ?? 0));
    if (!$ownerId) {
        $first = row("SELECT id FROM users WHERE role = 'provider' AND status = 'active' LIMIT 1");
        if (!$first) $first = row("SELECT id FROM users WHERE status = 'active' LIMIT 1");
        $ownerId = (int)($first['id'] ?? $a['id']);
    }
    if ($cat !== null && !row('SELECT id FROM categories WHERE id = ?', [$cat])) fail('Choose an existing category.', 422);

    $newId = q_insert('INSERT INTO services (owner_id, title, description, price, city, skill, category_id, status, rating, jobs, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [$ownerId, $title, $desc, $price, $city, $skill, $cat, 'available', 5.0, 0, time(), time()]);
    audit($a, 'gig_create', "gig#$newId", "$title (owner #$ownerId)");
    out(['ok' => true, 'id' => $newId]);
});

/* ---------- gigs (products) ---------- */
route('GET', '/gigs', function () {
    adm('gig.r');
    $p = like((string)($_GET['q'] ?? '')); $w = '(s.title LIKE ? OR s.skill LIKE ? OR s.city LIKE ? OR u.name LIKE ?)'; $args = [$p, $p, $p, $p]; $st = (string)($_GET['status'] ?? '');
    if (in_array($st, ['available', 'unpublished'], true)) { $w .= ' AND s.status = ?'; $args[] = $st; }
    out(paged('services s LEFT JOIN users u ON u.id = s.owner_id LEFT JOIN categories c ON c.id = s.category_id', $w, $args,
              's.id, s.title, s.description, s.skill, s.city, s.price, s.status, s.rating, s.jobs, s.category_id, c.name AS category, COALESCE(u.name, "Deleted User") AS owner, u.id AS owner_id', 's.id DESC'));
});
route('POST', '/gigs/save', function () {
    $a = adm('gig.w'); $b = input(); $g = row('SELECT * FROM services WHERE id = ?', [(int)($b['id'] ?? 0)]);
    if (!$g) fail('Gig not found.', 404);
    $title = str_in($b, 'title', 5, 160, 'Title');
    if (mb_strlen($title) > 22 && $title !== $g['title']) fail('The gig title must be 5 to 22 characters.', 422);
    $desc = str_in($b, 'description', 10, 3000, 'Description'); $price = int_in($b, 'price', 100, 1000000, 'Price');
    $city = str_in($b, 'city', 2, 80, 'City'); $skill = str_in($b, 'skill', 2, 100, 'Service');
    $cat = ($b['category_id'] ?? '') === '' || $b['category_id'] === null ? null : (int)$b['category_id'];
    if ($cat !== null && !row('SELECT id FROM categories WHERE id = ?', [$cat])) fail('Choose an existing category.', 422);
    q('UPDATE services SET title = ?, description = ?, price = ?, city = ?, skill = ?, category_id = ?, updated_at = ? WHERE id = ?', [$title, $desc, $price, $city, $skill, $cat, time(), $g['id']]);
    notify_user((int)$g['owner_id'], 'Your gig was updated by an administrator', 'Please review your gig "' . $title . '".');
    audit($a, 'gig_edit', 'gig#' . $g['id'], 'price ' . $g['price'] . ' -> ' . $price . '; category ' . ($g['category_id'] ?? 'none') . ' -> ' . ($cat ?? 'none'));
    out(['ok' => true]);
});
route('POST', '/gigs/status', function () {
    $a = adm('gig.w'); $b = input(); $g = row('SELECT s.*, u.status AS ustatus FROM services s JOIN users u ON u.id = s.owner_id WHERE s.id = ?', [(int)($b['id'] ?? 0)]);
    if (!$g) fail('Gig not found.', 404);
    $pub = ($b['status'] ?? '') === 'available'; $reason = str_in($b, 'reason', $pub ? 0 : 3, 300, 'Reason');
    if ($pub && $g['ustatus'] !== 'active') fail('The owner account is disabled. Enable it first.', 409);
    q('UPDATE services SET status = ?, updated_at = ? WHERE id = ?', [$pub ? 'available' : 'unpublished', time(), $g['id']]);
    notify_user((int)$g['owner_id'], $pub ? 'Your gig is live again' : 'Your gig was unpublished', $pub ? 'Customers can book you again.' : 'Reason: ' . $reason);
    audit($a, $pub ? 'gig_publish' : 'gig_unpublish', 'gig#' . $g['id'], $reason); out(['ok' => true]);
});
route('POST', '/gigs/delete', function () {
    $a = adm('gig.delete'); reauth($a); $g = row('SELECT * FROM services WHERE id = ?', [(int)(input()['id'] ?? 0)]);
    if (!$g) fail('Gig not found.', 404);
    if ((int)val('SELECT COUNT(*) FROM bookings WHERE service_id = ?', [$g['id']]) > 0) fail('This gig has bookings, which must be kept for records. Unpublish it instead.', 409);
    q('DELETE FROM services WHERE id = ?', [$g['id']]); delete_upload($g['thumbnail']); delete_upload($g['img']);
    audit($a, 'gig_delete', 'gig#' . $g['id'], $g['title']); out(['ok' => true]);
});

/* ---------- bookings (orders) ---------- */
route('GET', '/bookings', function () {
    adm('booking.r');
    $p = like((string)($_GET['q'] ?? ''));
    $w = '(b.id LIKE ? OR b.skill LIKE ? OR c.name LIKE ? OR p.name LIKE ? OR b.booking_date LIKE ?)';
    $args = [$p, $p, $p, $p, $p];
    $st = (string)($_GET['status'] ?? '');
    if (in_array($st, ['pending', 'inprogress', 'completed', 'cancelled'], true)) {
        $w .= ' AND b.status = ?';
        $args[] = $st;
    }
    $from = 'bookings b JOIN users c ON c.id = b.customer_id JOIN users p ON p.id = b.provider_id';
    $cols = 'b.id, b.service_id, b.skill, b.price, b.total, b.urgent, b.booking_date, b.address, b.notes, b.status, b.cancel_reason, b.refund_amount, b.created_at, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, p.name AS provider_name, p.email AS provider_email, p.phone AS provider_phone';
    out(paged($from, $w, $args, $cols, 'b.id DESC'));
});
route('POST', '/bookings/advance', function () {
    $a = adm('booking.w');
    $b0 = input();
    $id = int_in($b0, 'id', 1, PHP_INT_MAX, 'Booking');
    $b = row('SELECT * FROM bookings WHERE id = ?', [$id]);
    if (!$b) fail('Booking not found.', 404);

    if ($b['status'] === 'pending') {
        if (q("UPDATE bookings SET status = 'inprogress' WHERE id = ? AND status = 'pending'", [$id])->rowCount() !== 1) fail('Booking already updated.', 409);
        notify_user((int)$b['customer_id'], 'Job started', 'Your ' . $b['skill'] . ' booking has been marked in progress by an administrator.');
        audit($a, 'booking_advance', "booking#$id", 'status -> inprogress');
        out(['ok' => true, 'status' => 'inprogress']);
    }
    if ($b['status'] === 'inprogress') {
        tx(function () use ($b, $id, $a) {
            if (q("UPDATE bookings SET status = 'completed', completed_at = ? WHERE id = ? AND status = 'inprogress'", [time(), $id])->rowCount() !== 1) fail('Booking already updated.', 409);
            $pay = settled_amounts(['status' => 'completed'] + $b)['earned'];
            q('UPDATE services SET jobs = jobs + 1 WHERE id = ?', [$b['service_id']]);
            notify_user((int)$b['customer_id'], 'Job completed', 'Your job was marked completed. Please leave a review.');
            notify_user((int)$b['provider_id'], 'Job completed', 'Rs ' . number_format($pay) . ' has been recorded in your earnings.');
            // Record payment transaction
            q('INSERT INTO transactions (booking_id, user_id, type, amount, status, method, reference, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
              [$id, $b['customer_id'], 'payment', (int)$b['total'], 'completed', 'cash', 'ORD#' . $id, 'Booking #' . $id . ' completed', time()]);
            audit($a, 'booking_advance', "booking#$id", 'status -> completed');
        });
        out(['ok' => true, 'status' => 'completed']);
    }
    fail('This booking cannot be advanced.', 409);
});
route('POST', '/bookings/cancel', function () {
    $a = adm('booking.w');
    $b0 = input();
    $id = int_in($b0, 'id', 1, PHP_INT_MAX, 'Booking');
    $reason = str_in($b0, 'reason', 0, 200, 'Reason') ?: 'Cancelled by administrator';
    $b = row('SELECT * FROM bookings WHERE id = ?', [$id]);
    if (!$b) fail('Booking not found.', 404);
    if (!in_array($b['status'], ['pending', 'inprogress'], true)) fail('This booking cannot be cancelled.', 409);

    $total = (int)$b['total'];
    $refund = $total; // Admin cancellation gives full refund
    tx(function () use ($b, $id, $reason, $refund, $a) {
        if (q("UPDATE bookings SET status = 'cancelled', cancel_reason = ?, refund_amount = ?, cancelled_at = ? WHERE id = ? AND status IN ('pending','inprogress')", [$reason, $refund, time(), $id])->rowCount() !== 1) fail('Booking already updated.', 409);
        notify_user((int)$b['provider_id'], 'Booking cancelled by admin', 'Booking for ' . $b['booking_date'] . ' was cancelled by platform admin. Reason: ' . $reason);
        notify_user((int)$b['customer_id'], 'Booking cancelled by admin', 'Your booking for ' . $b['booking_date'] . ' was cancelled by platform admin. Refund: Rs ' . number_format($refund) . '.');
        // Record refund transaction
        q('INSERT INTO transactions (booking_id, user_id, type, amount, status, method, reference, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [$id, $b['customer_id'], 'refund', $refund, 'completed', 'cash', 'REF#' . $id, 'Refund for booking #' . $id . ' (' . $reason . ')', time()]);
        audit($a, 'booking_cancel', "booking#$id", 'refund Rs ' . $refund . '; reason: ' . $reason);
    });
    out(['ok' => true, 'refund' => $refund]);
});

/* ---------- transactions ---------- */
route('GET', '/transactions', function () {
    adm('tx.r');
    $p = like((string)($_GET['q'] ?? ''));
    $w = '(t.reference LIKE ? OR t.notes LIKE ? OR u.name LIKE ? OR u.email LIKE ?)';
    $args = [$p, $p, $p, $p];
    $type = (string)($_GET['type'] ?? '');
    if (in_array($type, ['payment', 'commission', 'payout', 'refund'], true)) {
        $w .= ' AND t.type = ?';
        $args[] = $type;
    }
    $status = (string)($_GET['status'] ?? '');
    if (in_array($status, ['completed', 'pending', 'refunded', 'failed'], true)) {
        $w .= ' AND t.status = ?';
        $args[] = $status;
    }

    $res = paged('transactions t LEFT JOIN users u ON u.id = t.user_id LEFT JOIN bookings b ON b.id = t.booking_id',
                 $w, $args,
                 't.id, t.booking_id, t.user_id, t.type, t.amount, t.status, t.method, t.reference, t.notes, t.created_at, COALESCE(u.name, "Platform") AS user_name, COALESCE(u.email, "—") AS user_email, u.role AS user_role',
                 't.id DESC');

    $volume = (int)val("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'payment' AND status = 'completed'");
    $payouts = (int)val("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'payout' AND status = 'completed'");
    $commission = (int)val("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'commission' AND status = 'completed'");
    $refunds = (int)val("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'refund' AND status = 'completed'");

    $res['summary'] = [
        'volume' => $volume,
        'payouts' => $payouts,
        'commission' => $commission,
        'refunds' => $refunds,
        'net_revenue' => $commission ?: ($volume - $payouts - $refunds)
    ];
    out($res);
});

route('POST', '/transactions/new', function () {
    $a = adm('tx.w');
    $b = input();
    $userId = (int)($b['user_id'] ?? 0);
    $type = in_array($b['type'] ?? '', ['payment', 'commission', 'payout', 'refund'], true) ? (string)$b['type'] : 'payout';
    $amount = (int)($b['amount'] ?? 0);
    if ($amount <= 0) fail('Transaction amount must be greater than zero.', 422);
    $method = in_array($b['method'] ?? '', ['cash', 'jazzcash', 'easypaisa', 'bank', 'wallet'], true) ? (string)$b['method'] : 'cash';
    $reference = trim((string)($b['reference'] ?? ''));
    if ($reference === '') $reference = strtoupper($type) . '#' . time();
    $notes = trim((string)($b['notes'] ?? ''));
    if (!$userId) $userId = (int)$a['id'];

    $id = tx(function () use ($userId, $type, $amount, $method, $reference, $notes) {
                return q_insert('INSERT INTO transactions (user_id, type, amount, status, method, reference, notes, created_at) VALUES (?, ?, ?, "completed", ?, ?, ?, ?)', [$userId, $type, $amount, $method, $reference, $notes, time()]);
    });
    audit($a, 'transaction_create', "tx#$id", "$type of Rs $amount via $method ($reference)");
    out(['ok' => true, 'id' => $id]);
});

/* ---------- website settings ---------- */
route('GET', '/settings', function () {
    adm('settings.r');
    out(['settings' => adm_all_settings()]);
});

route('POST', '/settings/save', function () {
    $a = adm('settings.w');
    $b = input();
    $allowed = [
        'site_name', 'site_tagline', 'commission_rate', 'urgent_fee',
        'currency', 'currency_symbol', 'support_email', 'support_phone',
        'default_city', 'maintenance_mode', 'allow_customer_signup', 'allow_provider_signup'
    ];
    $updated = [];
    foreach ($allowed as $k) {
        if (array_key_exists($k, $b)) {
            $val = trim((string)$b[$k]);
            if ($k === 'site_name' && (strlen($val) < 2 || strlen($val) > 60)) fail('Site Name must be 2 to 60 characters.', 422);
            if ($k === 'commission_rate') {
                $num = (int)$val;
                if ($num < 0 || $num > 50) fail('Commission rate must be between 0% and 50%.', 422);
                $val = (string)$num;
            }
            if ($k === 'urgent_fee') {
                $num = (int)$val;
                if ($num < 0 || $num > 20000) fail('Urgent fee must be between 0 and 20,000.', 422);
                $val = (string)$num;
            }
            adm_set_setting($k, $val);
            $updated[$k] = $val;
        }
    }
    audit($a, 'settings_update', 'platform_settings', 'Updated ' . count($updated) . ' setting(s)');
    out(['ok' => true, 'settings' => adm_all_settings()]);
});

/* ---------- audit log ---------- */
route('GET', '/audit', function () {
    adm('audit'); $p = like((string)($_GET['q'] ?? ''));
    out(paged('admin_audit', '(admin_email LIKE ? OR action LIKE ? OR target LIKE ? OR detail LIKE ?)', [$p, $p, $p, $p], 'id, admin_email, action, target, detail, ip, created_at', 'id DESC'));
});

/* ---------- dispatcher ---------- */
try {
    $m = $_SERVER['REQUEST_METHOD'] ?? 'GET'; $path = '/' . trim((string)($_GET['r'] ?? ''), '/');
    $handler = $GLOBALS['__routes'][$m . ' ' . $path] ?? null;
    if (!$handler) fail('Not found.', 404);
    adm_boot();
    if ($m !== 'GET') {
        $o = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($o !== '' && parse_url($o, PHP_URL_HOST) !== parse_url('//' . ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST)) fail('Request blocked.', 403);
        if (!hash_equals($_SESSION['csrf'] ?? '', (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''))) fail('Session expired. Please reload the page.', 419);
    }
    $handler();
    fail('No response.', 500);
} catch (HttpError $e) {
    out(['error' => $e->getMessage()], $e->status);
} catch (Throwable $e) {
    error_log('[dastyabplus-admin] ' . $e);
    out(['error' => 'Server error. Please try again.'] + (cfg('env') === 'local' ? ['debug' => $e->getMessage()] : []), 500);
}



