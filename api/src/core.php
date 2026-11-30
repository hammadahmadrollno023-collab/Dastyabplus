<?php
declare(strict_types=1);

final class HttpError extends RuntimeException {
    public function __construct(string $message, public int $status = 400, public ?array $fields = null) { parent::__construct($message); }
}

function cfg(?string $key = null) {
    static $c = null;
    if ($c === null) { $c = require __DIR__ . '/../config.php'; date_default_timezone_set($c['timezone']); }
    return $key === null ? $c : ($c[$key] ?? null);
}

/* ---------- database ---------- */
function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $d = cfg('db');
    if ($d['driver'] === 'sqlite') {
        $dir = dirname($d['sqlite_path']);
        if (!is_dir($dir)) mkdir($dir, 0775, true);
        $pdo = new PDO('sqlite:' . $d['sqlite_path']);
        $pdo->exec('PRAGMA foreign_keys = ON');
    } else {
        $pdo = new PDO(sprintf('pgsql:host=%s;port=%d;dbname=%s;sslmode=%s', $d['host'], $d['port'], $d['name'], $d['sslmode'] ?? 'require'), $d['user'], $d['pass']);
    }
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
    return $pdo;
}
function q(string $sql, array $p = []): PDOStatement { $s = db()->prepare($sql); $s->execute($p); return $s; }
function row(string $sql, array $p = []): ?array { $r = q($sql, $p)->fetch(); return $r ?: null; }
function rows(string $sql, array $p = []): array { return q($sql, $p)->fetchAll(); }
function val(string $sql, array $p = []) { $r = q($sql, $p)->fetch(PDO::FETCH_NUM); return $r ? $r[0] : null; }
function insert_id(): int { return (int)db()->lastInsertId(); }
function q_insert_id(): int { return insert_id(); }
function q_insert(string $sql, array $p = []): int {
    $pdo = db();
    if ($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite') {
        $s = $pdo->prepare($sql);
        $s->execute($p);
        return (int)$pdo->lastInsertId();
    }
    $sql = rtrim($sql, '; ') . ' RETURNING id';
    $s = $pdo->prepare($sql);
    $s->execute($p);
    $r = $s->fetch(PDO::FETCH_NUM);
    return (int)($r[0] ?? 0);
}

function tx(callable $fn) {
    $pdo = db();
    $pdo->beginTransaction();
    try { $r = $fn(); $pdo->commit(); return $r; }
    catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); throw $e; }
}

/* ---------- http helpers ---------- */
function out($data, int $status = 200): never {
    while (ob_get_level() > 0) ob_end_clean();   // drop any stray output so the body is pure JSON
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}
function fail(string $message, int $status = 400, ?array $fields = null): never { throw new HttpError($message, $status, $fields); }
function input(): array {
    static $body = null;
    if ($body !== null) return $body;
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) return $body = [];
    if (strlen($raw) > 6 * 1024 * 1024) fail('Request too large.', 413);
    $j = json_decode($raw, true);
    if (!is_array($j)) fail('Invalid JSON body.');
    return $body = $j;
}
function str_in(array $a, string $k, int $min = 0, int $max = 255, ?string $label = null): string {
    $v = $a[$k] ?? '';
    if (!is_string($v)) fail('Invalid ' . ($label ?? $k) . '.', 422);
    $v = trim($v);
    $len = mb_strlen($v);
    if ($len < $min || $len > $max) fail(($label ?? ucfirst($k)) . " must be $min-$max characters.", 422);
    return $v;
}
function int_in(array $a, string $k, int $min, int $max, ?string $label = null): int {
    $v = $a[$k] ?? null;
    if (is_string($v) && ctype_digit($v)) $v = (int)$v;
    if (!is_int($v) || $v < $min || $v > $max) fail('Invalid ' . ($label ?? $k) . '.', 422);
    return $v;
}
function ago(int $ts): string {
    $d = max(0, time() - $ts);
    if ($d < 60) return 'Just now';
    if ($d < 3600) return intdiv($d, 60) . ' min ago';
    if ($d < 86400) return intdiv($d, 3600) . ' hr ago';
    $days = intdiv($d, 86400);
    if ($days < 7) return $days . ' day' . ($days > 1 ? 's' : '') . ' ago';
    if ($days < 30) { $w = intdiv($days, 7); return $w . ' week' . ($w > 1 ? 's' : '') . ' ago'; }
    $m = intdiv($days, 30);
    return $m . ' month' . ($m > 1 ? 's' : '') . ' ago';
}
function app_url(): string {
    if (cfg('app_url')) return rtrim((string)cfg('app_url'), '/');
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['SERVER_PORT'] ?? '') === '443';
    $base = preg_replace('~/api/[^/]*$~', '', $_SERVER['SCRIPT_NAME'] ?? '');
    return ($https ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? 'localhost') . $base;
}

/* ---------- session / auth ---------- */
function boot_session(): void {
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['SERVER_PORT'] ?? '') === '443';
    ini_set('session.use_strict_mode', '1');
    ini_set('session.gc_maxlifetime', '604800');
    session_name((string)cfg('session_name'));
    session_set_cookie_params(['lifetime' => 604800, 'path' => '/', 'secure' => $https, 'httponly' => true, 'samesite' => 'Lax']);
    session_start();
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
}
function me(bool $fresh = false): ?array {
    static $u = false;
    if ($u !== false && !$fresh) return $u;
    $id = $_SESSION['uid'] ?? null;
    $u = $id ? row('SELECT * FROM users WHERE id = ? AND status = ?', [$id, 'active']) : null;
    if (!$u && $id) unset($_SESSION['uid']);
    return $u;
}
function is_registered_provider(array $u): bool {
    if ($u['role'] === 'provider') return true;
    if ($u['role'] === 'admin') return false;
    try {
        if (val('SELECT 1 FROM services WHERE owner_id = ? LIMIT 1', [$u['id']]) !== null) return true;
        if (val("SELECT 1 FROM provider_profiles WHERE user_id = ? AND cnic_front != '' LIMIT 1", [$u['id']]) !== null) return true;
    } catch (\Throwable $e) {}
    return false;
}
function active_role(array $u): string {
    if ($u['role'] === 'admin') return 'admin';
    if (!is_registered_provider($u)) return 'user';
    $mode = $_SESSION['active_mode'] ?? null;
    if ($mode === 'user' || $mode === 'provider') return $mode;
    return $u['role'] === 'provider' ? 'provider' : 'user';
}
function require_user(string ...$roles): array {
    $u = me();
    if (!$u) fail('Please sign in to continue.', 401);
    if ($roles) {
        $curRole = active_role($u);
        $isProv = is_registered_provider($u);
        $allowed = in_array($u['role'], $roles, true) || in_array($curRole, $roles, true);
        if (!$allowed && $isProv && (in_array('user', $roles, true) || in_array('provider', $roles, true))) {
            $allowed = true;
        }
        if (!$allowed) fail('You are not allowed to do this.', 403);
    }
    return $u;
}
function user_public(array $u): array {
    $isProv = is_registered_provider($u);
    $activeRole = active_role($u);
    return [
        'id' => $u['public_id'],
        'role' => $activeRole,
        'baseRole' => $u['role'],
        'isProvider' => $isProv,
        'canToggleMode' => $isProv && $u['role'] !== 'admin',
        'status' => $u['status'],
        'name' => $u['name'],
        'email' => $u['email'],
        'phone' => $u['phone'],
        'city' => $u['city'],
        'avatar' => $u['avatar'],
        'referral' => $u['referral']
    ];
}
function new_public_id(): string { return bin2hex(random_bytes(8)); }   // what other users see instead of an email
const PASSWORD_RULE = 'Password must be at least 8 characters.';
function valid_password(string $p): bool { return strlen($p) >= 8 && strlen($p) <= 72; }   // 72 = bcrypt's limit
/** Standard name@domain.tld address: letters, digits and . _ % + - in the name, letters/digits/hyphens in the domain labels. */
function valid_signup_email(string $e): bool {
    return strlen($e) <= 190 && (bool)preg_match('/^[A-Za-z0-9_%+\-]+(\.[A-Za-z0-9_%+\-]+)*@[A-Za-z0-9]([A-Za-z0-9\-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9\-]*[A-Za-z0-9])?)+$/', $e);
}
function login_user(array $u): void {
    session_regenerate_id(true);
    $_SESSION['uid'] = (int)$u['id'];
    unset($_SESSION['active_mode']);
    q('DELETE FROM login_attempts WHERE email = ? AND ip = ?', [$u['email'], client_ip()]);
}
/** Neutral, self-hosted placeholder (no third-party request, no pretend face). */
function default_avatar(string $role): string { return 'img/avatar-default.svg'; }
function ref_code(string $role): string {
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; $s = '';
    for ($i = 0; $i < 4; $i++) $s .= $chars[random_int(0, strlen($chars) - 1)];
    return ($role === 'provider' ? 'PR-' : 'US-') . $s;
}

/* ---------- amounts, notifications, mail ---------- */
/**
 * Amount details for a booking (records only - no money is held in the app; the customer pays the provider directly).
 *   paid   = what the customer spent on it   (completed: the full total; cancelled: only the cancellation fee)
 *   earned = what the provider received      (paid minus the platform commission)
 * Bookings that are still pending / in progress have nothing settled yet.
 */
function settled_amounts(array $b): array {
    $total = (int)$b['total'];
    $paid = match ($b['status']) { 'completed' => $total, 'cancelled' => max(0, $total - (int)$b['refund_amount']), default => 0 };
    $earned = $paid - (int)floor($paid * (float)cfg('commission_percent') / 100);
    return ['paid' => $paid, 'earned' => $earned];
}
function notify_user(int $uid, string $title, string $message): void {
    q('INSERT INTO notifications (user_id, title, message, is_read, created_at) VALUES (?,?,?,0,?)', [$uid, mb_substr($title, 0, 150), mb_substr($message, 0, 500), time()]);
}
/** Sends a plain-text email (also sent as simple HTML). Returns false on failure; $throw = rethrow for the test tool. */
function send_mail(string $to, string $subject, string $text, bool $throw = false): bool {
    $m = cfg('mail');
    $prod = cfg('env') === 'production';
    $driver = $m['driver'] ?: ($m['host'] !== '' ? 'smtp' : ($prod ? 'mail' : 'log'));
    $dev = !$prod || $driver === 'log';      // never write message bodies (reset links) to disk in production
    @file_put_contents(__DIR__ . '/../storage/mail.log', '[' . date('c') . "] [$driver] To: $to | $subject" . ($dev ? "\n$text" : '') . "\n\n", FILE_APPEND | LOCK_EX);
    if ($driver === 'log') return true;
    try {
        if ($driver === 'smtp') {
            foreach (['PHPMailer', 'SMTP', 'Exception'] as $f) require_once __DIR__ . "/../lib/PHPMailer/$f.php";
            $pm = new PHPMailer\PHPMailer\PHPMailer(true);
            $pm->isSMTP();
            $pm->Host = $m['host']; $pm->Port = (int)$m['port']; $pm->Timeout = 12; $pm->CharSet = 'UTF-8';
            if ($m['secure'] === 'ssl' || $m['secure'] === 'tls') $pm->SMTPSecure = $m['secure']; else { $pm->SMTPSecure = ''; $pm->SMTPAutoTLS = false; }
            if ($m['user'] !== '') { $pm->SMTPAuth = true; $pm->Username = $m['user']; $pm->Password = $m['pass']; }
            $pm->setFrom($m['from'], $m['from_name']);
            $pm->addAddress($to);
            $pm->Subject = $subject;
            $pm->isHTML(true);
            $pm->Body = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6">'
                . preg_replace('~(https?://[^\s<]+)~', '<a href="$1">$1</a>', nl2br(htmlspecialchars($text, ENT_QUOTES, 'UTF-8'))) . '</div>';
            $pm->AltBody = $text;
            $pm->send();
        } else {
            $headers = 'From: ' . $m['from_name'] . ' <' . $m['from'] . ">\r\nContent-Type: text/plain; charset=utf-8";
            if (!mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $text, $headers)) throw new RuntimeException('PHP mail() returned false - is sendmail/SMTP configured on this server?');
        }
        return true;
    } catch (Throwable $e) {
        error_log('[dastyabplus] mail to ' . $to . ' failed: ' . $e->getMessage());
        if ($throw) throw $e;
        return false;
    }
}

/* ---------- images ---------- */
/** Validates + re-encodes an uploaded image (data URL) into $dir and returns the new file name (32 hex chars + .jpg). */
function store_image(string $dataUrl, int $maxDim, string $dir): string {
    if (!preg_match('~^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$~', $dataUrl, $m)) fail('Please upload a JPG, PNG or WebP image.', 422);
    $bin = base64_decode(preg_replace('~\s+~', '', $m[2]), true);
    if ($bin === false || $bin === '') fail('Image data is corrupted.', 422);
    if (strlen($bin) > (int)cfg('max_upload_bytes')) fail('Image is too large (max 3 MB).', 413);
    $info = @getimagesizefromstring($bin);
    if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) fail('That file is not a valid image.', 422);
    if ($info[0] > 8000 || $info[1] > 8000) fail('Image dimensions are too large.', 422);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) fail('Could not save the image.', 500);
    $name = bin2hex(random_bytes(16)) . '.jpg';
    $path = $dir . '/' . $name;
    if (function_exists('imagecreatefromstring') && function_exists('imagejpeg')) {   // re-encode: strips metadata / embedded payloads
        $src = @imagecreatefromstring($bin);
        if (!$src) fail('That file is not a valid image.', 422);
        $w = imagesx($src); $h = imagesy($src);
        $scale = min(1, $maxDim / max($w, $h));
        $nw = max(1, (int)round($w * $scale)); $nh = max(1, (int)round($h * $scale));
        $dst = imagecreatetruecolor($nw, $nh);
        imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255));
        imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
        if (!imagejpeg($dst, $path, 85)) fail('Could not save the image.', 500);
    } else {
        if ($info[2] !== IMAGETYPE_JPEG) fail('Please upload a JPG image (server image library is missing).', 422);
        if (file_put_contents($path, $bin) === false) fail('Could not save the image.', 500);
    }
    return $name;
}
/** Public images (gig photos, avatars) live in /uploads and are served directly. */
function save_image(string $dataUrl, int $maxDim): string { return 'uploads/' . store_image($dataUrl, $maxDim, ROOT_DIR . '/uploads'); }
/** CNIC photos are private: stored outside the web-served folders and only streamed to their owner and to admins. */
function cnic_dir(): string { return ROOT_DIR . '/api/storage/cnic'; }
function is_cnic_file(?string $n): bool { return is_string($n) && (bool)preg_match('~^[a-f0-9]{32}\.jpg$~', $n); }
function delete_cnic_file(?string $n): void { if (is_cnic_file($n)) @unlink(cnic_dir() . '/' . $n); }
function is_upload_path(?string $p): bool { return is_string($p) && (bool)preg_match('~^uploads/[a-f0-9]{32}\.jpg$~', $p); }
/** True when any gig or avatar still points at this upload (never delete a file somebody else is using). */
function upload_in_use(string $p): bool {
    return (int)val('SELECT COUNT(*) FROM services WHERE thumbnail = ? OR img = ?', [$p, $p]) > 0 || (int)val('SELECT COUNT(*) FROM users WHERE avatar = ?', [$p]) > 0;
}
function delete_upload(?string $p): void { if (is_upload_path($p) && !upload_in_use($p)) @unlink(ROOT_DIR . '/' . $p); }
/** Files this session uploaded - only these (or the user's own current ones) may be attached to a gig, so nobody can reuse or destroy another person's picture. */
function remember_upload(string $path): void { $_SESSION['my_uploads'][$path] = time(); if (count($_SESSION['my_uploads']) > 60) { asort($_SESSION['my_uploads']); array_shift($_SESSION['my_uploads']); } }
function owns_upload(string $path): bool { return isset($_SESSION['my_uploads'][$path]); }
/** Simple per-session hourly limit for expensive actions. */
function session_limit(string $key, int $max, string $msg): void {
    $now = time(); $a = array_filter($_SESSION['lim'][$key] ?? [], fn ($t) => $t > $now - 3600);
    if (count($a) >= $max) fail($msg, 429);
    $a[] = $now; $_SESSION['lim'][$key] = array_values($a);
}

/* ---------- provider personal information (Section A of "Become a Service Provider") ---------- */
function provider_profile(int $userId): ?array {
    static $ensured = false;
    try { return row('SELECT * FROM provider_profiles WHERE user_id = ?', [$userId]); }
    catch (PDOException $e) {
        if ($ensured) throw $e;
        $ensured = true;   // an older database without the table: create it once, then retry
        require_once __DIR__ . '/Schema.php';
        create_schema(db(), (string)cfg('db')['driver']);
        migrate_providers(db());
        return row('SELECT * FROM provider_profiles WHERE user_id = ?', [$userId]);
    }
}
function profile_complete(?array $p): bool {
    return $p !== null && $p['full_name'] !== '' && preg_match('/^\d{11}$/', (string)$p['mobile']) && preg_match('/^\d{5}-\d{7}-\d$/', (string)$p['cnic'])
        && is_cnic_file($p['cnic_front']) && is_cnic_file($p['cnic_back']) && $p['experience_years'] !== null;
}
/** A customer may publish a first gig (and so become a provider) only after Section A is complete. */
function can_onboard(array $u): bool { return $u['role'] === 'provider' || ($u['role'] === 'user' && profile_complete(provider_profile((int)$u['id']))); }
function profile_public(?array $p): ?array {
    if (!$p) return null;
    return ['fullName' => $p['full_name'], 'mobile' => $p['mobile'], 'mobile2' => $p['mobile2'] ?? '', 'cnic' => $p['cnic'] ?? '',
            'experienceYears' => $p['experience_years'] === null ? null : (int)$p['experience_years'], 'experienceNote' => $p['experience_note'],
            'hasFront' => is_cnic_file($p['cnic_front']), 'hasBack' => is_cnic_file($p['cnic_back']),
            'complete' => profile_complete($p), 'updatedAt' => (int)$p['updated_at']];
}

/* ---------- routing ---------- */
function route(string $method, string $path, callable $handler): void { $GLOBALS['__routes'][$method . ' ' . $path] = $handler; }




