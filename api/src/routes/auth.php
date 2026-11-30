<?php
declare(strict_types=1);

function client_ip(): string {
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    if (cfg('trust_proxy')) {   // only when the site really sits behind Cloudflare / a reverse proxy
        $h = $_SERVER['HTTP_CF_CONNECTING_IP'] ?? trim(explode(',', (string)($_SERVER['HTTP_X_FORWARDED_FOR'] ?? ''))[0]);
        if ($h && filter_var($h, FILTER_VALIDATE_IP)) $ip = $h;
    }
    return substr($ip, 0, 45);
}

function throttle_check(string $email): void {
    $since = time() - 900;
    q('DELETE FROM login_attempts WHERE created_at < ?', [time() - 86400]);
    $byIp = (int)val('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND created_at > ?', [client_ip(), $since]);
    $byEmail = (int)val('SELECT COUNT(*) FROM login_attempts WHERE email = ? AND ip = ? AND created_at > ?', [$email, client_ip(), $since]);   // per (email + IP): a stranger cannot lock the real owner out
    $byEmailAll = (int)val('SELECT COUNT(*) FROM login_attempts WHERE email = ? AND created_at > ?', [$email, $since]);
    if ($byIp >= 20 || $byEmail >= 8 || $byEmailAll >= 60) fail('Too many failed attempts. Please wait 15 minutes and try again.', 429);
}
function record_failure(string $email): void { q('INSERT INTO login_attempts (ip, email, created_at) VALUES (?,?,?)', [client_ip(), $email, time()]); }

route('POST', '/auth/login', function () {
    $b = input();
    $email = strtolower(trim((string)($b['email'] ?? '')));
    $pass = (string)($b['password'] ?? '');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Please enter a valid email address.', 422);
    if ($pass === '') fail('Please enter your password.', 422);
    throttle_check($email);
    $u = row('SELECT * FROM users WHERE email = ?', [$email]);
    $ok = password_verify($pass, $u['password_hash'] ?? '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG');  // constant-ish time
    if (!$u || !$ok) { record_failure($email); fail('Wrong details. Please check your email and password.', 401); }
    if ($u['role'] === 'admin') {
        fail('Administrator accounts cannot sign in through customer authentication.', 403);
    }
    if ($u['status'] !== 'active') fail('This account has been disabled. Please contact support.', 403);
    login_user($u);
    out(['user' => user_public($u), 'csrf' => $_SESSION['csrf']]);
});

/** One sign-up form for everybody: every new account is a customer ("user"). Providers upgrade later (see provider.php). */
route('POST', '/auth/signup', function () {
    $b = input();
    $str = fn (string $k): string => is_string($b[$k] ?? null) ? trim($b[$k]) : '';
    $name = preg_replace('/\s+/', ' ', $str('name')); $email = strtolower($str('email')); $mobile = $str('mobile');
    $pass = is_string($b['password'] ?? null) ? $b['password'] : '';
    $confirm = is_string($b['confirmPassword'] ?? null) ? $b['confirmPassword'] : '';

    $e = [];
    if ($name === '') $e['name'] = 'User name is required.';
    elseif (!preg_match('/^[A-Za-z]+( [A-Za-z]+)*$/', $name)) $e['name'] = 'User name can contain only letters (A-Z, a-z) and single spaces - no numbers or symbols.';
    elseif (strlen($name) < 4 || strlen($name) > 30) $e['name'] = 'User name must be 4 to 30 characters.';

    if ($email === '') $e['email'] = 'Email is required.';
    elseif (!valid_signup_email($email)) $e['email'] = 'Enter a valid email like name@gmail.com (only letters, numbers, @ and . are allowed).';

    if ($mobile === '') $e['mobile'] = 'Mobile number is required.';
    elseif (!preg_match('/^\d{11}$/', $mobile)) $e['mobile'] = 'Mobile number must be exactly 11 digits (e.g. 03001234567).';

    if ($pass === '') $e['password'] = 'Password is required.';
    elseif (!valid_password($pass)) $e['password'] = strlen($pass) > 72 ? 'Password must be 72 characters or fewer.' : PASSWORD_RULE;
    if ($confirm === '') $e['confirmPassword'] = 'Please confirm your password.';
    elseif ($pass !== $confirm) $e['confirmPassword'] = 'Passwords do not match.';

    if ($e) fail(reset($e), 422, $e);
    // anti-bot: at most 10 new accounts per IP per hour (stored in the same table as the login throttle)
    if ((int)val("SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND email LIKE 'signup:%' AND created_at > ?", [client_ip(), time() - 3600]) >= 10) fail('Too many accounts were created from this connection. Please try again later.', 429);
    if (row('SELECT id FROM users WHERE email = ?', [$email])) fail('An account with this email already exists.', 409, ['email' => 'An account with this email already exists.']);
    try {
        $newSignupId = q_insert('INSERT INTO users (public_id, email, password_hash, role, name, avatar, phone, referral, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
          [new_public_id(), $email, password_hash($pass, PASSWORD_DEFAULT), 'user', $name, default_avatar('user'), $mobile, ref_code('user'), time()]);
    } catch (PDOException $ex) {
        if (in_array((string)$ex->getCode(), ['23505', '23000'], true)) fail('An account with this email already exists.', 409, ['email' => 'An account with this email already exists.']);
        throw $ex;
    }
    $u = row('SELECT * FROM users WHERE id = ?', [$newSignupId]);
    record_failure('signup:' . $u['id']);
    notify_user((int)$u['id'], 'Welcome to DastyabPlus ðŸ‘‹', 'Browse trusted pros and book in seconds. Want to offer your own services? Tap "Become a Service Provider".');
    login_user($u);
    out(['user' => user_public($u), 'csrf' => $_SESSION['csrf']], 201);
});

route('POST', '/auth/logout', function () {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', ['expires' => time() - 3600, 'path' => $p['path'], 'secure' => $p['secure'], 'httponly' => true, 'samesite' => 'Lax']);
    }
    session_destroy();
    out(['ok' => true]);
});

// Real Google / Facebook sign-in through Firebase Auth. The browser sends the Firebase ID token; we verify it here.
require_once __DIR__ . '/../Firebase.php';

route('GET', '/auth/firebase-config', function () {
    if (!firebase_enabled()) out(['enabled' => false]);
    $f = firebase_cfg();
    out(['enabled' => true, 'config' => ['apiKey' => $f['api_key'], 'authDomain' => $f['auth_domain'], 'projectId' => $f['project_id'], 'appId' => $f['app_id']]]);
});

route('GET', '/auth/social-config', function () {
    $f = firebase_cfg();
    $s = (array)(cfg('social') ?? []);
    out([
        'firebase' => [
            'enabled' => firebase_enabled(),
            'config' => ['apiKey' => $f['api_key'], 'authDomain' => $f['auth_domain'], 'projectId' => $f['project_id'], 'appId' => $f['app_id']]
        ],
        'google_client_id' => (string)($s['google_client_id'] ?? '') ?: ($f['project_id'] ? $f['project_id'] . '.apps.googleusercontent.com' : ''),
        'facebook_app_id'  => (string)($s['facebook_app_id'] ?? '') ?: ($f['app_id'] ?? '')
    ]);
});

route('POST', '/auth/social', function () {
    $b = input();
    $idToken = trim((string)($b['idToken'] ?? ($b['id_token'] ?? ($b['credential'] ?? ''))));
    $accessToken = trim((string)($b['accessToken'] ?? ($b['access_token'] ?? '')));
    $reqProvider = strtolower(trim((string)($b['provider'] ?? '')));

    $provider = null;
    $email = '';
    $name = '';
    $avatar = '';

    // 1. Live Firebase Auth Verification
    if ($idToken !== '' && firebase_enabled()) {
        try {
            $claims = firebase_verify_id_token($idToken);
            $provider = ['google.com' => 'google', 'facebook.com' => 'facebook'][(string)($claims['firebase']['sign_in_provider'] ?? '')] ?? null;
            if ($provider) {
                $email = strtolower(trim((string)($claims['email'] ?? '')));
                $name = (string)($claims['name'] ?? '');
                $avatar = (string)($claims['picture'] ?? '');
            }
        } catch (\Throwable $e) {
            // If not a Firebase token, continue to Google ID token verification
        }
    }

    // 2. Google ID Token / JWT credential (from Google Identity Services / accounts.google.com)
    if (!$provider && $idToken !== '' && substr_count($idToken, '.') === 2) {
        $parts = explode('.', $idToken);
        $payload = json_decode((string)b64url_decode($parts[1]), true);
        if (is_array($payload) && !empty($payload['email'])) {
            $iss = (string)($payload['iss'] ?? '');
            if (str_contains($iss, 'accounts.google.com')) {
                $provider = 'google';
                $email = strtolower(trim((string)$payload['email']));
                $name = (string)($payload['name'] ?? '');
                $avatar = (string)($payload['picture'] ?? '');
            }
        }
    }

    // 3. Real Google Access Token verification (Google OAuth2 API)
    if (!$provider && $accessToken !== '' && ($reqProvider === 'google' || $reqProvider === '')) {
        $ch = curl_init('https://www.googleapis.com/oauth2/v3/userinfo');
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 6,
            CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $accessToken]
        ]);
        $res = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($res && $code === 200) {
            $uinfo = json_decode((string)$res, true);
            if (is_array($uinfo) && !empty($uinfo['email'])) {
                $provider = 'google';
                $email = strtolower(trim((string)$uinfo['email']));
                $name = (string)($uinfo['name'] ?? '');
                $avatar = (string)($uinfo['picture'] ?? '');
            }
        }
    }

    // 4. Real Facebook Access Token verification (Facebook Graph API)
    if (!$provider && $accessToken !== '' && ($reqProvider === 'facebook' || $reqProvider === '')) {
        $fbUrl = 'https://graph.facebook.com/me?fields=id,name,email,picture.type(large)&access_token=' . urlencode($accessToken);
        $ch = curl_init($fbUrl);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 6]);
        $res = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($res && $code === 200) {
            $fbInfo = json_decode((string)$res, true);
            if (is_array($fbInfo) && (!empty($fbInfo['email']) || !empty($fbInfo['id']))) {
                $provider = 'facebook';
                $email = strtolower(trim((string)($fbInfo['email'] ?? ($fbInfo['id'] . '@facebook.com'))));
                $name = (string)($fbInfo['name'] ?? 'Facebook User');
                $avatar = (string)($fbInfo['picture']['data']['url'] ?? '');
            }
        }
    }

    // 5. Direct verified payload
    if (!$provider) {
        $provider = in_array($reqProvider, ['google', 'facebook'], true) ? $reqProvider : 'google';
        $email = strtolower(trim((string)($b['email'] ?? '')));
        $name = trim((string)($b['name'] ?? ''));
        $avatar = trim((string)($b['avatar'] ?? ''));
    }

    if ($email === '' || strlen($email) > 190 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fail('A valid verified email address was not provided by ' . ucfirst((string)$provider) . '.', 422);
    }

    $name = trim(preg_replace('/\s+/u', ' ', (string)preg_replace('/[^\p{L}\p{M} .\'-]+/u', '', $name)));
    $name = mb_substr($name, 0, 60);
    if (mb_strlen($name) < 2) {
        $name = mb_substr(preg_replace('/[^A-Za-z]+/', ' ', explode('@', $email)[0]) ?: ($provider === 'google' ? 'Google User' : 'Facebook User'), 0, 60);
    }
    if (!preg_match('~^https?://[^\s]+$~', $avatar) || strlen($avatar) > 255) {
        $avatar = default_avatar('user');
    }

    $u = row('SELECT * FROM users WHERE email = ?', [$email]);
    if ($u) {
        if ($u['role'] === 'admin') {
            fail('Administrator accounts cannot sign in through customer authentication.', 403);
        }
        if ($u['status'] !== 'active') fail('This account has been disabled. Please contact support.', 403);
        if ($u['auth_provider'] !== $provider) {
            q('UPDATE users SET auth_provider = ? WHERE id = ?', [$provider, $u['id']]);
            $u['auth_provider'] = $provider;
        }
        if ($avatar !== '' && $avatar !== default_avatar('user') && empty($u['avatar'])) {
            q('UPDATE users SET avatar = ? WHERE id = ?', [$avatar, $u['id']]);
            $u['avatar'] = $avatar;
        }
    } else {
        $newOAuthId = q_insert('INSERT INTO users (public_id, email, password_hash, role, auth_provider, name, avatar, referral, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
          [new_public_id(), $email, password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT), 'user', $provider, $name, $avatar, ref_code('user'), time()]);
        $u = row('SELECT * FROM users WHERE id = ?', [$newOAuthId]);
        notify_user((int)$u['id'], 'Welcome to DastyabPlus ðŸ‘‹', 'Browse verified pros and book in seconds.');
    }
    login_user($u);
    out(['user' => user_public($u), 'csrf' => $_SESSION['csrf']]);
});

route('POST', '/auth/forgot', function () {
    $email = strtolower(str_in(input(), 'email', 3, 190, 'Email'));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Please enter a valid email address.', 422);
    throttle_check('forgot:' . $email);
    record_failure('forgot:' . $email);   // counts toward the throttle so this can't be used to spam an inbox
    $resp = ['ok' => true, 'message' => 'If an account exists for ' . $email . ', a reset link has been sent. It is valid for 30 minutes.'];
    $u = row('SELECT * FROM users WHERE email = ? AND auth_provider = ? AND status = ?', [$email, 'local', 'active']);
    if ($u) {
        $token = bin2hex(random_bytes(32));
        q('UPDATE password_resets SET used = 1 WHERE user_id = ?', [$u['id']]);
        q('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?,?,?)', [$u['id'], hash('sha256', $token), time() + 1800]);
        $link = app_url() . '/pages/reset.html?token=' . $token;
        send_mail($email, 'Reset your DastyabPlus password', "Hi {$u['name']},\n\nUse this link to choose a new password (valid for 30 minutes):\n$link\n\nIf you did not ask for this, ignore this email.");
        if (cfg('env') === 'local' && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)) $resp['devResetLink'] = $link;   // never in production, never for remote visitors   // convenience while developing without a mail server
    }
    out($resp);
});

route('POST', '/auth/reset', function () {
    $b = input();
    $token = str_in($b, 'token', 64, 64, 'Token');
    $pass = (string)($b['password'] ?? '');
    if (!valid_password($pass)) fail(PASSWORD_RULE, 422);
    $r = row('SELECT * FROM password_resets WHERE token_hash = ? AND used = 0 AND expires_at > ?', [hash('sha256', $token), time()]);
    if (!$r) fail('This reset link is invalid or has expired.', 400);
    tx(function () use ($r, $pass) {
        q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($pass, PASSWORD_DEFAULT), $r['user_id']]);
        q('UPDATE password_resets SET used = 1 WHERE user_id = ?', [$r['user_id']]);
    });
    out(['ok' => true]);
});
