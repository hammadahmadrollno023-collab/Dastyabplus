<?php
// Copy to config.local.php and edit. Example for production:
return [
    'env' => 'production',            // use 'local' only on your own computer (enables dev reset links, debug errors, web installer)
    // 'trust_proxy' => true,         // set when the site is behind Cloudflare / a reverse proxy (so rate limits see the real visitor IP)
    'db'  => [
        'driver'  => 'pgsql',
        'host'    => 'aws-0-xx-x-x.pooler.supabase.com',  // from Supabase Dashboard > Project Settings > Database
        'port'    => 6543,                                  // 6543 = Transaction pooler; 5432 = direct connection
        'name'    => 'postgres',
        'user'    => 'postgres.xxxxxxxxxxxxxxxxxxxx',       // pooler user (project-ref prefixed)
        'pass'    => 'your-supabase-db-password',
        'sslmode' => 'require',
    ],
    'app_url' => 'https://your-domain.pk',
    'firebase' => [                   // Google / Facebook sign-in (Firebase console > Project settings > Your apps > Web app)
        'api_key'     => 'AIza...',
        'auth_domain' => 'your-project.firebaseapp.com',
        'project_id'  => 'your-project',
        'app_id'      => '1:1234567890:web:abcdef',
    ],
    'mail' => [                       // SMTP: your hosting mailbox, or Brevo / Mailgun / Amazon SES / Google Workspace
        'host' => 'mail.your-domain.pk',
        'port' => 587, 'secure' => 'tls',
        'user' => 'no-reply@your-domain.pk',
        'pass' => 'mailbox-password',
        'from' => 'no-reply@your-domain.pk',
        'from_name' => 'DastyabPlus.pk',
    ],
];
// Check your mail settings with:  php api/tools/test-mail.php you@example.com

