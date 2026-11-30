<?php
declare(strict_types=1);
/**
 * Admin-panel tables/columns and settings. Idempotent: safe to run on every install and on every admin request.
 */
function adm_migrate(): void {
    $my = cfg('db')['driver'] !== 'sqlite';
    $pk = $my ? 'BIGSERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    $tail = $my ? '' : '';

    db()->exec("CREATE TABLE IF NOT EXISTS categories (
        id $pk,
        name VARCHAR(80) NOT NULL UNIQUE,
        description VARCHAR(300) NOT NULL DEFAULT '',
        status VARCHAR(10) NOT NULL DEFAULT 'active',
        created_at BIGINT NOT NULL
    )$tail");

    db()->exec("CREATE TABLE IF NOT EXISTS admin_audit (
        id $pk,
        admin_id BIGINT NULL,
        admin_email VARCHAR(190) NOT NULL DEFAULT '',
        action VARCHAR(40) NOT NULL,
        target VARCHAR(60) NOT NULL DEFAULT '',
        detail VARCHAR(1000) NOT NULL DEFAULT '',
        ip VARCHAR(45) NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL
    )$tail");

    db()->exec("CREATE TABLE IF NOT EXISTS transactions (
        id $pk,
        booking_id BIGINT NULL,
        user_id BIGINT NOT NULL,
        type VARCHAR(20) NOT NULL,
        amount BIGINT NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'completed',
        method VARCHAR(30) NOT NULL DEFAULT 'cash',
        reference VARCHAR(100) NOT NULL DEFAULT '',
        notes VARCHAR(500) NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL
    )$tail");

    db()->exec("CREATE TABLE IF NOT EXISTS settings (
        id $pk,
        setting_key VARCHAR(60) NOT NULL UNIQUE,
        setting_value TEXT NOT NULL,
        updated_at BIGINT NOT NULL
    )$tail");

    foreach (['users' => ['admin_role', 'VARCHAR(16) NULL'], 'services' => ['category_id', 'BIGINT NULL']] as $t => [$col, $def]) {
        try { db()->query("SELECT $col FROM $t LIMIT 1"); } catch (Throwable $e) { db()->exec("ALTER TABLE $t ADD COLUMN $col $def"); }
    }
    try { db()->query("SELECT username FROM users LIMIT 1"); } catch (Throwable $e) { db()->exec("ALTER TABLE users ADD COLUMN username VARCHAR(60) NULL"); }

    // Admins created before the role system existed become super administrators
    db()->exec("UPDATE users SET admin_role = 'super_admin' WHERE role = 'admin' AND admin_role IS NULL");

    // Ensure primary admin 'atifkharal' with password 'Atif@123' exists in the database
    $admUser = row("SELECT * FROM users WHERE LOWER(username) = 'atifkharal' OR LOWER(email) = 'atifkharal@dastyabplus.pk'");
    $passHash = password_hash('Atif@123', PASSWORD_DEFAULT);
    if ($admUser) {
        q("UPDATE users SET username = 'atifkharal', email = 'atifkharal@dastyabplus.pk', password_hash = ?, role = 'admin', admin_role = 'super_admin', status = 'active', name = 'Atif Kharal' WHERE id = ?",
          [$passHash, $admUser['id']]);
    } else {
        q("INSERT INTO users (public_id, username, email, password_hash, role, admin_role, name, avatar, referral, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
          [new_public_id(), 'atifkharal', 'atifkharal@dastyabplus.pk', $passHash, 'admin', 'super_admin', 'Atif Kharal', default_avatar('admin'), ref_code('admin'), time()]);
    }

    // Seed categories
    if ((int)val('SELECT COUNT(*) FROM categories') === 0) {
        $seedFile = __DIR__ . '/categories_seed.php';
        if (file_exists($seedFile)) {
            foreach (require $seedFile as $n) q('INSERT INTO categories (name, created_at) VALUES (?,?)', [$n, time()]);
        }
    }

    // Seed default settings
    $defaultSettings = [
        'site_name'             => 'DastyabPlus',
        'site_tagline'          => "Pakistan's Premier Home & Professional Services",
        'commission_rate'       => '0',
        'urgent_fee'            => '500',
        'currency'              => 'PKR',
        'currency_symbol'       => 'Rs',
        'support_email'         => 'support@dastyabplus.pk',
        'support_phone'         => '03001234567',
        'default_city'          => 'Lahore',
        'maintenance_mode'      => '0',
        'allow_customer_signup' => '1',
        'allow_provider_signup' => '1',
        'admin_setup_completed' => '0'
    ];

    foreach ($defaultSettings as $key => $val) {
        $exists = val('SELECT COUNT(*) FROM settings WHERE setting_key = ?', [$key]);
        if (!$exists) {
            q('INSERT INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)', [$key, (string)$val, time()]);
        }
    }

    // If active admin already exists in the users table, ensure admin_setup_completed is marked as 1
    $adminCount = (int)val("SELECT COUNT(*) FROM users WHERE role = 'admin' AND status = 'active'");
    if ($adminCount > 0) {
        q("UPDATE settings SET setting_value = '1', updated_at = ? WHERE setting_key = 'admin_setup_completed'", [time()]);
    }

    // Backfill transactions from existing bookings if transactions table is empty
    $txCount = (int)val('SELECT COUNT(*) FROM transactions');
    if ($txCount === 0) {
        $completedBookings = rows("SELECT id, customer_id, provider_id, total, created_at, completed_at FROM bookings WHERE status = 'completed'");
        foreach ($completedBookings as $b) {
            $ts = (int)($b['completed_at'] ?: $b['created_at']);
            q('INSERT INTO transactions (booking_id, user_id, type, amount, status, method, reference, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
              [$b['id'], $b['customer_id'], 'payment', (int)$b['total'], 'completed', 'cash', 'ORD#' . $b['id'], 'Booking #' . $b['id'] . ' payment received', $ts]);
        }

        $cancelledBookings = rows("SELECT id, customer_id, refund_amount, created_at, cancelled_at FROM bookings WHERE status = 'cancelled' AND refund_amount > 0");
        foreach ($cancelledBookings as $b) {
            $ts = (int)($b['cancelled_at'] ?: $b['created_at']);
            q('INSERT INTO transactions (booking_id, user_id, type, amount, status, method, reference, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
              [$b['id'], $b['customer_id'], 'refund', (int)$b['refund_amount'], 'completed', 'cash', 'REF#' . $b['id'], 'Refund for cancelled booking #' . $b['id'], $ts]);
        }
    }
}

/**
 * Retrieve a setting value from the settings table.
 */
function adm_setting(string $key, string $default = ''): string {
    try {
        $val = val('SELECT setting_value FROM settings WHERE setting_key = ?', [$key]);
        return $val !== null ? (string)$val : $default;
    } catch (\Throwable $e) {
        return $default;
    }
}

/**
 * Update or insert a setting value.
 */
function adm_set_setting(string $key, string $value): void {
    $exists = val('SELECT COUNT(*) FROM settings WHERE setting_key = ?', [$key]);
    if ($exists) {
        q('UPDATE settings SET setting_value = ?, updated_at = ? WHERE setting_key = ?', [$value, time(), $key]);
    } else {
        q('INSERT INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)', [$key, $value, time()]);
    }
}

/**
 * Retrieve all key-value settings as an associative array.
 */
function adm_all_settings(): array {
    try {
        $rows = rows('SELECT setting_key, setting_value FROM settings');
        $out = [];
        foreach ($rows as $r) {
            $out[$r['setting_key']] = $r['setting_value'];
        }
        return $out;
    } catch (\Throwable $e) {
        return [];
    }
}



