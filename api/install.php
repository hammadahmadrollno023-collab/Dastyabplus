<?php declare(strict_types=1);
/**
 * Database installer.
 *   CLI:      php api/install.php
 *   Browser:  http://localhost/dastyabplus/api/install.php   (local requests only, env=local)
 * Safe to re-run: tables use IF NOT EXISTS. No demo data is created.
 *
 * NOTE: For Supabase, the database (project) is already created for you.
 * This script only creates the tables and indexes inside it.
 */
define('ROOT_DIR', dirname(__DIR__));
require __DIR__ . '/src/core.php';
require __DIR__ . '/src/Schema.php';
require __DIR__ . '/src/EscrowSchema.php';

$cli = PHP_SAPI === 'cli';
if (!$cli) {
    header('Content-Type: text/plain; charset=utf-8');
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    if (cfg('env') !== 'local' || !in_array($ip, ['127.0.0.1', '::1'], true)) {
        http_response_code(403);
        exit("Installer is disabled (only available from localhost when env = 'local').\nRun it from the command line instead: php api/install.php\n");
    }
}
$d = cfg('db');
try {
    if ($d['driver'] === 'pgsql') {
        // For Supabase/PostgreSQL, the database already exists - just verify the connection.
        $test = new PDO(
            sprintf('pgsql:host=%s;port=%d;dbname=%s;sslmode=%s', $d['host'], $d['port'], $d['name'], $d['sslmode'] ?? 'require'),
            $d['user'], $d['pass'],
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
        );
        echo "Connected to PostgreSQL database '{$d['name']}' on {$d['host']}.\n";
    }
    create_schema(db(), $d['driver']);
    migrate_schema(db(), $d['driver']);
    migrate_providers(db());
    escrow_migrate();
    if (file_exists(__DIR__ . '/src/AdminSchema.php')) {
        require_once __DIR__ . '/src/AdminSchema.php';
        if (function_exists('adm_migrate')) {
            adm_migrate();
            echo "Admin tables migrated.\n";
        }
    }
    echo "Tables created.\n";
    echo "Done.\n";
} catch (Throwable $e) {
    http_response_code(500);
    echo "Install failed: " . $e->getMessage() . "\nCheck api/config.php (or config.local.php) Supabase/PostgreSQL settings.\n";
    exit(1);
}

