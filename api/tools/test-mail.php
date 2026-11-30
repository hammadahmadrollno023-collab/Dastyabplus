<?php
declare(strict_types=1);
/** Usage: php api/tools/test-mail.php you@example.com  - sends a test email with your current mail settings. */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
define('ROOT_DIR', dirname(__DIR__, 2));
require __DIR__ . '/../src/core.php';
$to = $argv[1] ?? '';
if (!filter_var($to, FILTER_VALIDATE_EMAIL)) { fwrite(STDERR, "Usage: php api/tools/test-mail.php you@example.com\n"); exit(1); }
$m = cfg('mail');
$driver = $m['driver'] ?: ($m['host'] !== '' ? 'smtp' : (cfg('env') === 'production' ? 'mail' : 'log'));
echo "Driver: $driver" . ($driver === 'smtp' ? " ({$m['host']}:{$m['port']}, {$m['secure']})" : '') . "\nFrom:   {$m['from_name']} <{$m['from']}>\n";
if ($driver === 'log') echo "NOTE: 'log' only writes api/storage/mail.log. Set mail.host in api/config.local.php to send for real.\n";
try { send_mail($to, 'DastyabPlus test email', "If you can read this, outgoing email works.\n\nSent " . date('c'), true); echo "OK - message accepted for $to. Check the inbox (and spam folder).\n"; }
catch (Throwable $e) { fwrite(STDERR, "FAILED: " . $e->getMessage() . "\n"); exit(2); }
