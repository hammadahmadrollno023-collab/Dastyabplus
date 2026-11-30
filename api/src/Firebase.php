<?php
declare(strict_types=1);
/**
 * Verifies Firebase Auth ID tokens (Google / Facebook sign-in) on the server.
 * The browser signs in through Firebase; this proves the token really came from Firebase for OUR project,
 * so nobody can fake a login by posting an email address.
 */

const FIREBASE_CERT_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

function firebase_cfg(): array {
    $f = (array)cfg('firebase');
    return ['api_key' => (string)($f['api_key'] ?? ''), 'auth_domain' => (string)($f['auth_domain'] ?? ''),
            'project_id' => (string)($f['project_id'] ?? ''), 'app_id' => (string)($f['app_id'] ?? '')];
}
function firebase_enabled(): bool {
    $f = firebase_cfg();
    return $f['api_key'] !== '' && $f['project_id'] !== '' && $f['auth_domain'] !== '';
}

function http_get_with_headers(string $url): ?array {
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        $hdr = '';
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_HEADERFUNCTION => function ($c, $h) use (&$hdr) { $hdr .= $h; return strlen($h); }]);
        $body = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        if ($body === false || $code !== 200) { error_log('[dastyabplus] cert fetch failed: ' . curl_error($ch) . " (HTTP $code)"); return null; }
        return [(string)$body, $hdr];
    }
    $ctx = stream_context_create(['http' => ['timeout' => 10]]);
    $body = @file_get_contents($url, false, $ctx);
    if ($body === false) return null;
    return [$body, implode("\n", $http_response_header ?? [])];
}

/** Google's public signing certificates (cached on disk for as long as Google allows). */
function firebase_certs(bool $forceRefresh = false): array {
    $file = ROOT_DIR . '/api/storage/firebase-certs.json';
    if (!$forceRefresh && is_file($file)) {
        $c = json_decode((string)file_get_contents($file), true);
        if (is_array($c) && ($c['expires'] ?? 0) > time() && !empty($c['certs'])) return $c['certs'];
    }
    $r = http_get_with_headers(FIREBASE_CERT_URL);
    if (!$r) {
        if (is_file($file)) { $c = json_decode((string)file_get_contents($file), true); if (!empty($c['certs'])) return $c['certs']; }   // stale beats nothing
        fail('Could not reach Google to verify your sign-in. Please try again.', 503);
    }
    $certs = json_decode($r[0], true);
    if (!is_array($certs) || !$certs) fail('Could not verify your sign-in. Please try again.', 503);
    $ttl = preg_match('/max-age=(\d+)/i', $r[1], $m) ? (int)$m[1] : 3600;
    @file_put_contents($file, json_encode(['expires' => time() + max(60, $ttl), 'certs' => $certs]), LOCK_EX);
    return $certs;
}

function b64url_decode(string $s): string|false { return base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4), true); }

/** Returns the verified token claims, or fails with 401. */
function firebase_verify_id_token(string $jwt): array {
    $bad = fn () => fail('Your sign-in could not be verified. Please try again.', 401);
    $parts = explode('.', $jwt);
    if (count($parts) !== 3) $bad();
    $header = json_decode((string)b64url_decode($parts[0]), true);
    $claims = json_decode((string)b64url_decode($parts[1]), true);
    $sig = b64url_decode($parts[2]);
    if (!is_array($header) || !is_array($claims) || $sig === false) $bad();
    if (($header['alg'] ?? '') !== 'RS256' || empty($header['kid'])) $bad();

    $certs = firebase_certs();
    if (empty($certs[$header['kid']])) $certs = firebase_certs(true);   // Google rotated keys
    if (empty($certs[$header['kid']])) $bad();
    $key = openssl_pkey_get_public($certs[$header['kid']]);
    if (!$key || openssl_verify($parts[0] . '.' . $parts[1], $sig, $key, OPENSSL_ALGO_SHA256) !== 1) $bad();

    $project = firebase_cfg()['project_id'];
    $now = time(); $leeway = 60;
    if (($claims['aud'] ?? '') !== $project) $bad();
    if (($claims['iss'] ?? '') !== 'https://securetoken.google.com/' . $project) $bad();
    if ((int)($claims['exp'] ?? 0) < $now - $leeway) fail('Your sign-in expired. Please try again.', 401);
    if ((int)($claims['iat'] ?? PHP_INT_MAX) > $now + $leeway) $bad();
    if (empty($claims['sub']) || !is_string($claims['sub']) || strlen($claims['sub']) > 128) $bad();
    return $claims;
}
