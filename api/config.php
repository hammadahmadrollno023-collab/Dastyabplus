<?php
// Default configuration. Do NOT edit secrets here - copy config.local.sample.php to
// config.local.php and override what you need (that file is never overwritten).
$cfg = [
    'env'          => getenv('DP_ENV') ?: 'production',     // 'production' (safe default) or 'local'. `npm run dev` / START-LOCAL.bat set it to 'local' for you.
    'trust_proxy'  => false,                              // true ONLY behind Cloudflare / a reverse proxy: then the visitor IP is read from CF-Connecting-IP / X-Forwarded-For
    'timezone'     => 'Asia/Karachi',
    'db' => [
        'driver'      => getenv('DP_DB_DRIVER') ?: 'pgsql',  // 'pgsql' (Supabase/PostgreSQL) or 'sqlite'
        'host'        => getenv('DP_DB_HOST') ?: '127.0.0.1',
        'port'        => (int)(getenv('DP_DB_PORT') ?: 5432),
        'name'        => getenv('DP_DB_NAME') ?: 'postgres',
        'user'        => getenv('DP_DB_USER') ?: 'postgres',
        'pass'        => getenv('DP_DB_PASS') ?: '',
        'sqlite_path' => __DIR__ . '/storage/dastyab.sqlite',
        // Supabase connection pooler (Transaction mode, port 6543 - recommended for PHP)
        // Set DP_DB_HOST to your Supabase project host, e.g.:
        //   db.xxxxxxxxxxxxxxxxxxxx.supabase.co   (direct, port 5432)
        //   aws-0-xx-x-x.pooler.supabase.com      (pooler, port 6543)
        'sslmode'     => getenv('DP_DB_SSLMODE') ?: 'require',   // 'require' for Supabase, 'disable' for local
    ],
    'session_name'       => 'dpsid',
    'commission_percent' => 0,            // platform cut deducted from the provider's recorded earnings (percent)
    'urgent_fee'         => 500,
    'max_upload_bytes'   => 3 * 1024 * 1024,
    // Outgoing email (password resets). driver: null = auto ('smtp' if host is set, else 'mail' in production, 'log' locally)
    'mail' => [
        'driver'    => getenv('DP_MAIL_DRIVER') ?: null,      // 'smtp' | 'mail' | 'log'
        'host'      => getenv('DP_SMTP_HOST') ?: '',          // e.g. smtp.yourhost.pk, smtp-relay.brevo.com
        'port'      => (int)(getenv('DP_SMTP_PORT') ?: 587),
        'secure'    => getenv('DP_SMTP_SECURE') ?: 'tls',     // 'tls' (port 587), 'ssl' (port 465) or '' (none)
        'user'      => getenv('DP_SMTP_USER') ?: '',
        'pass'      => getenv('DP_SMTP_PASS') ?: '',
        'from'      => 'no-reply@dastyabplus.pk',
        'from_name' => 'DastyabPlus.pk',
    ],
    'app_url'            => '',           // e.g. https://dastyabplus.pk (auto-detected if empty)
    // Google / Facebook sign-in via Firebase Auth (Firebase console > Project settings > Your apps > Web app).
    // Put real values in config.local.php (or the DP_FIREBASE_* environment variables). Left empty, social sign-in stays disabled.
    'firebase' => [
        'api_key'     => getenv('DP_FIREBASE_API_KEY') ?: '',
        'auth_domain' => getenv('DP_FIREBASE_AUTH_DOMAIN') ?: '',   // e.g. your-project.firebaseapp.com
        'project_id'  => getenv('DP_FIREBASE_PROJECT_ID') ?: '',
        'app_id'      => getenv('DP_FIREBASE_APP_ID') ?: '',
    ],
    'social' => [
        'google_client_id' => getenv('DP_GOOGLE_CLIENT_ID') ?: '',
        'facebook_app_id'  => getenv('DP_FACEBOOK_APP_ID') ?: '',
    ],
];
if (is_file(__DIR__ . '/config.local.php')) {
    $cfg = array_replace_recursive($cfg, require __DIR__ . '/config.local.php');
}
// Explicit environment variables (START-LOCAL.bat, `npm run dev`, the hosting panel) always win over config.local.php.
// Before this, a config.local.php copied from the sample silently forced env=production and the remote Supabase database
// on localhost, so the SQLite fallback of the local launchers could never take effect.
foreach (['DP_ENV' => ['env'], 'DP_DB_DRIVER' => ['db', 'driver'], 'DP_DB_HOST' => ['db', 'host'], 'DP_DB_PORT' => ['db', 'port'],
          'DP_DB_NAME' => ['db', 'name'], 'DP_DB_USER' => ['db', 'user'], 'DP_DB_PASS' => ['db', 'pass'], 'DP_DB_SSLMODE' => ['db', 'sslmode'],
          'DP_MAIL_DRIVER' => ['mail', 'driver']] as $var => $path) {
    $v = getenv($var);
    if ($v === false || $v === '') continue;
    if ($var === 'DP_DB_PORT') $v = (int)$v;
    if (count($path) === 1) $cfg[$path[0]] = $v; else $cfg[$path[0]][$path[1]] = $v;
}
$cfg['db']['driver'] = $cfg['db']['driver'] === 'sqlite' ? 'sqlite' : 'pgsql';   // MySQL is no longer supported: anything else means PostgreSQL
return $cfg;
