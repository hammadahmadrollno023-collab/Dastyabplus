<?php
declare(strict_types=1);

/** Portable (PostgreSQL / SQLite) table definitions. */
function schema_sql(string $driver): array {
    $pg  = $driver === 'pgsql';
    $lit = $driver === 'sqlite';
    $pk  = $pg  ? 'BIGSERIAL PRIMARY KEY'
         : ($lit ? 'INTEGER PRIMARY KEY AUTOINCREMENT'
                 : 'BIGSERIAL PRIMARY KEY');   // fallback = pgsql
    $t = [];
    $t['users'] = "CREATE TABLE IF NOT EXISTS users (
        id $pk,
        public_id VARCHAR(16) NOT NULL UNIQUE,
        email VARCHAR(190) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        role VARCHAR(12) NOT NULL DEFAULT 'user',
        status VARCHAR(12) NOT NULL DEFAULT 'active',
        auth_provider VARCHAR(12) NOT NULL DEFAULT 'local',
        name VARCHAR(80) NOT NULL,
        avatar VARCHAR(255) NOT NULL DEFAULT '',
        phone VARCHAR(20) NOT NULL DEFAULT '',
        cnic VARCHAR(15) UNIQUE,
        city VARCHAR(80) NOT NULL DEFAULT '',
        referral VARCHAR(16) NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL
    )";
    $t['provider_profiles'] = "CREATE TABLE IF NOT EXISTS provider_profiles (
        id $pk,
        user_id BIGINT NOT NULL UNIQUE,
        full_name VARCHAR(80) NOT NULL,
        mobile VARCHAR(11) NOT NULL,
        mobile2 VARCHAR(11),
        cnic VARCHAR(15) UNIQUE,
        cnic_front VARCHAR(64) NOT NULL DEFAULT '',
        cnic_back VARCHAR(64) NOT NULL DEFAULT '',
        experience_years INT,
        experience_note VARCHAR(500) NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )";
    $t['services'] = "CREATE TABLE IF NOT EXISTS services (
        id $pk,
        owner_id BIGINT NOT NULL UNIQUE,
        skill VARCHAR(100) NOT NULL,
        city VARCHAR(80) NOT NULL,
        title VARCHAR(160) NOT NULL,
        description TEXT NOT NULL,
        thumbnail VARCHAR(255) NOT NULL DEFAULT '',
        img VARCHAR(255) NOT NULL DEFAULT '',
        price BIGINT NOT NULL,
        rating DOUBLE PRECISION NOT NULL DEFAULT 0,
        review_count INT NOT NULL DEFAULT 0,
        jobs INT NOT NULL DEFAULT 0,
        seller_level VARCHAR(20) NOT NULL DEFAULT 'New',
        status VARCHAR(12) NOT NULL DEFAULT 'available',
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    )";
    $t['bookings'] = "CREATE TABLE IF NOT EXISTS bookings (
        id $pk,
        service_id BIGINT NOT NULL,
        customer_id BIGINT NOT NULL,
        provider_id BIGINT NOT NULL,
        skill VARCHAR(100) NOT NULL,
        price BIGINT NOT NULL,
        total BIGINT NOT NULL,
        urgent SMALLINT NOT NULL DEFAULT 0,
        booking_date VARCHAR(10) NOT NULL,
        address VARCHAR(500) NOT NULL,
        notes VARCHAR(1000) NOT NULL DEFAULT '',
        status VARCHAR(12) NOT NULL DEFAULT 'pending',
        cancel_reason VARCHAR(100) NOT NULL DEFAULT '',
        refund_amount BIGINT NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL,
        cancelled_at BIGINT,
        completed_at BIGINT,
        FOREIGN KEY (service_id) REFERENCES services(id),
        FOREIGN KEY (customer_id) REFERENCES users(id),
        FOREIGN KEY (provider_id) REFERENCES users(id)
    )";
    $t['reviews'] = "CREATE TABLE IF NOT EXISTS reviews (
        id $pk,
        booking_id BIGINT UNIQUE,
        service_id BIGINT NOT NULL,
        user_id BIGINT,
        reviewer_name VARCHAR(80) NOT NULL,
        reviewer_avatar VARCHAR(255) NOT NULL DEFAULT '',
        stars SMALLINT NOT NULL,
        body VARCHAR(1000) NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL,
        FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
    )";
    $t['favorites'] = "CREATE TABLE IF NOT EXISTS favorites (
        user_id BIGINT NOT NULL,
        service_id BIGINT NOT NULL,
        PRIMARY KEY (user_id, service_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
    )";
    $t['notifications'] = "CREATE TABLE IF NOT EXISTS notifications (
        id $pk,
        user_id BIGINT NOT NULL,
        title VARCHAR(150) NOT NULL,
        message VARCHAR(500) NOT NULL,
        is_read SMALLINT NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )";
    $t['messages'] = "CREATE TABLE IF NOT EXISTS messages (
        id $pk,
        sender_id BIGINT NOT NULL,
        receiver_id BIGINT NOT NULL,
        body VARCHAR(1000) NOT NULL,
        is_read SMALLINT NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL,
        FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
    )";
    $t['password_resets'] = "CREATE TABLE IF NOT EXISTS password_resets (
        id $pk,
        user_id BIGINT NOT NULL,
        token_hash CHAR(64) NOT NULL UNIQUE,
        expires_at BIGINT NOT NULL,
        used SMALLINT NOT NULL DEFAULT 0,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )";
    $t['login_attempts'] = "CREATE TABLE IF NOT EXISTS login_attempts (
        id $pk,
        ip VARCHAR(45) NOT NULL,
        email VARCHAR(190) NOT NULL,
        created_at BIGINT NOT NULL
    )";
    return $t;
}
function schema_indexes(): array {
    return [
        'CREATE INDEX IF NOT EXISTS idx_services_city ON services (city)',
        'CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings (customer_id)',
        'CREATE INDEX IF NOT EXISTS idx_bookings_provider ON bookings (provider_id)',
        'CREATE INDEX IF NOT EXISTS idx_reviews_service ON reviews (service_id)',
        'CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications (user_id, is_read)',
        'CREATE INDEX IF NOT EXISTS idx_msg_receiver ON messages (receiver_id, is_read)',
        'CREATE INDEX IF NOT EXISTS idx_msg_sender ON messages (sender_id)',
        'CREATE INDEX IF NOT EXISTS idx_login_ip ON login_attempts (ip, created_at)',
        'CREATE INDEX IF NOT EXISTS idx_login_email ON login_attempts (email, created_at)',
    ];
}
function create_schema(PDO $pdo, string $driver): void {
    foreach (schema_sql($driver) as $sql) $pdo->exec($sql);
    foreach (schema_indexes() as $sql) { try { $pdo->exec($sql); } catch (Throwable $e) { /* already exists */ } }
}

/** Upgrades a database created by an older version (adds users.public_id). Safe to run repeatedly. */
function migrate_schema(PDO $pdo, string $driver): void {
    try { $pdo->query('SELECT public_id FROM users LIMIT 1'); return; } catch (Throwable $e) { /* column missing -> add it */ }
    $pdo->exec('ALTER TABLE users ADD COLUMN IF NOT EXISTS public_id VARCHAR(16) NULL');
    foreach ($pdo->query('SELECT id FROM users')->fetchAll(PDO::FETCH_COLUMN) as $id) {
        $pdo->prepare('UPDATE users SET public_id = ? WHERE id = ?')->execute([new_public_id(), $id]);
    }
    // PostgreSQL does not support CREATE UNIQUE INDEX with IF NOT EXISTS before PG 9.5, but Supabase >= 15, so this is fine.
    try { $pdo->exec('CREATE UNIQUE INDEX IF NOT EXISTS uq_users_public_id ON users (public_id)'); } catch (Throwable $e) {}
    echo "Upgraded: added private public_id to existing users.\n";
}

/**
 * Providers created by older versions kept their phone / CNIC on the users table. Copy them into provider_profiles
 * (CNIC photos and experience stay empty until the provider fills them in under "Personal Info"). Safe to repeat.
 */
function migrate_providers(PDO $pdo): void {
    $rows = $pdo->query("SELECT u.id, u.name, u.phone, u.cnic FROM users u WHERE u.role = 'provider'
                         AND NOT EXISTS (SELECT 1 FROM provider_profiles p WHERE p.user_id = u.id)")->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) return;
    $ins = $pdo->prepare('INSERT INTO provider_profiles (user_id, full_name, mobile, cnic, created_at, updated_at) VALUES (?,?,?,?,?,?)');
    foreach ($rows as $r) {
        $mobile = preg_match('/^\d{11}$/', (string)$r['phone']) ? $r['phone'] : '';
        $cnic   = preg_match('/^\d{5}-\d{7}-\d$/', (string)$r['cnic']) ? $r['cnic'] : null;
        try { $ins->execute([$r['id'], $r['name'], $mobile, $cnic, time(), time()]); } catch (Throwable $e) { /* duplicate CNIC etc.: skip */ }
    }
    if (PHP_SAPI === 'cli') echo 'Upgraded: copied ' . count($rows) . " existing provider(s) into provider_profiles.\n";
}
