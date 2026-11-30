-- DastyabPlus.pk  PostgreSQL / Supabase schema
-- Supabase: SQL Editor → paste and run this file.
-- Safe to re-run: all CREATE statements use IF NOT EXISTS.

-- ============================================================
-- Core tables
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
    id              BIGSERIAL PRIMARY KEY,
    public_id       VARCHAR(16)  NOT NULL UNIQUE,
    email           VARCHAR(190) NOT NULL UNIQUE,
    username        VARCHAR(60)  UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    role            VARCHAR(12)  NOT NULL DEFAULT 'user',
    status          VARCHAR(12)  NOT NULL DEFAULT 'active',
    auth_provider   VARCHAR(12)  NOT NULL DEFAULT 'local',
    name            VARCHAR(80)  NOT NULL,
    avatar          VARCHAR(255) NOT NULL DEFAULT '',
    phone           VARCHAR(20)  NOT NULL DEFAULT '',
    cnic            VARCHAR(15)  UNIQUE,
    city            VARCHAR(80)  NOT NULL DEFAULT '',
    referral        VARCHAR(16)  NOT NULL DEFAULT '',
    admin_role      VARCHAR(16),
    created_at      BIGINT       NOT NULL
);

CREATE TABLE IF NOT EXISTS provider_profiles (
    id                BIGSERIAL PRIMARY KEY,
    user_id           BIGINT       NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    full_name         VARCHAR(80)  NOT NULL,
    mobile            VARCHAR(11)  NOT NULL,
    mobile2           VARCHAR(11),
    cnic              VARCHAR(15)  UNIQUE,
    cnic_front        VARCHAR(64)  NOT NULL DEFAULT '',
    cnic_back         VARCHAR(64)  NOT NULL DEFAULT '',
    experience_years  INT,
    experience_note   VARCHAR(500) NOT NULL DEFAULT '',
    created_at        BIGINT       NOT NULL,
    updated_at        BIGINT       NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(80)  NOT NULL UNIQUE,
    description VARCHAR(300) NOT NULL DEFAULT '',
    status      VARCHAR(10)  NOT NULL DEFAULT 'active',
    created_at  BIGINT       NOT NULL
);

CREATE TABLE IF NOT EXISTS services (
    id           BIGSERIAL PRIMARY KEY,
    owner_id     BIGINT       NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    category_id  BIGINT       REFERENCES categories(id) ON DELETE SET NULL,
    skill        VARCHAR(100) NOT NULL,
    city         VARCHAR(80)  NOT NULL,
    title        VARCHAR(160) NOT NULL,
    description  TEXT         NOT NULL,
    thumbnail    VARCHAR(255) NOT NULL DEFAULT '',
    img          VARCHAR(255) NOT NULL DEFAULT '',
    price        BIGINT       NOT NULL,
    rating       DOUBLE PRECISION NOT NULL DEFAULT 0,
    review_count INT          NOT NULL DEFAULT 0,
    jobs         INT          NOT NULL DEFAULT 0,
    seller_level VARCHAR(20)  NOT NULL DEFAULT 'New',
    status       VARCHAR(12)  NOT NULL DEFAULT 'available',
    created_at   BIGINT       NOT NULL,
    updated_at   BIGINT       NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
    id            BIGSERIAL PRIMARY KEY,
    service_id    BIGINT        NOT NULL REFERENCES services(id),
    customer_id   BIGINT        NOT NULL REFERENCES users(id),
    provider_id   BIGINT        NOT NULL REFERENCES users(id),
    skill         VARCHAR(100)  NOT NULL,
    price         BIGINT        NOT NULL,
    total         BIGINT        NOT NULL,
    urgent        SMALLINT      NOT NULL DEFAULT 0,
    booking_date  VARCHAR(10)   NOT NULL,
    address       VARCHAR(500)  NOT NULL,
    notes         VARCHAR(1000) NOT NULL DEFAULT '',
    status        VARCHAR(12)   NOT NULL DEFAULT 'pending',
    cancel_reason VARCHAR(100)  NOT NULL DEFAULT '',
    refund_amount BIGINT        NOT NULL DEFAULT 0,
    created_at    BIGINT        NOT NULL,
    cancelled_at  BIGINT,
    completed_at  BIGINT
);

CREATE TABLE IF NOT EXISTS reviews (
    id              BIGSERIAL PRIMARY KEY,
    booking_id      BIGINT        UNIQUE REFERENCES bookings(id),
    service_id      BIGINT        NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    user_id         BIGINT        REFERENCES users(id) ON DELETE SET NULL,
    reviewer_name   VARCHAR(80)   NOT NULL,
    reviewer_avatar VARCHAR(255)  NOT NULL DEFAULT '',
    stars           SMALLINT      NOT NULL,
    body            VARCHAR(1000) NOT NULL DEFAULT '',
    created_at      BIGINT        NOT NULL
);

CREATE TABLE IF NOT EXISTS favorites (
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    service_id BIGINT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, service_id)
);

CREATE TABLE IF NOT EXISTS notifications (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title      VARCHAR(150)  NOT NULL,
    message    VARCHAR(500)  NOT NULL,
    is_read    SMALLINT      NOT NULL DEFAULT 0,
    created_at BIGINT        NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
    id          BIGSERIAL PRIMARY KEY,
    sender_id   BIGINT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id BIGINT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body        VARCHAR(1000) NOT NULL,
    is_read     SMALLINT      NOT NULL DEFAULT 0,
    created_at  BIGINT        NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT   NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at BIGINT   NOT NULL,
    used       SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS login_attempts (
    id         BIGSERIAL PRIMARY KEY,
    ip         VARCHAR(45)  NOT NULL,
    email      VARCHAR(190) NOT NULL,
    created_at BIGINT       NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_audit (
    id          BIGSERIAL PRIMARY KEY,
    admin_id    BIGINT,
    admin_email VARCHAR(190)  NOT NULL DEFAULT '',
    action      VARCHAR(40)   NOT NULL,
    target      VARCHAR(60)   NOT NULL DEFAULT '',
    detail      VARCHAR(1000) NOT NULL DEFAULT '',
    ip          VARCHAR(45)   NOT NULL DEFAULT '',
    created_at  BIGINT        NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
    id         BIGSERIAL PRIMARY KEY,
    booking_id BIGINT       REFERENCES bookings(id) ON DELETE SET NULL,
    user_id    BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type       VARCHAR(20)  NOT NULL,
    amount     BIGINT       NOT NULL,
    status     VARCHAR(20)  NOT NULL DEFAULT 'completed',
    method     VARCHAR(30)  NOT NULL DEFAULT 'cash',
    reference  VARCHAR(100) NOT NULL DEFAULT '',
    notes      VARCHAR(500) NOT NULL DEFAULT '',
    created_at BIGINT       NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    id            BIGSERIAL PRIMARY KEY,
    setting_key   VARCHAR(60) NOT NULL UNIQUE,
    setting_value TEXT        NOT NULL,
    updated_at    BIGINT      NOT NULL
);

-- ============================================================
-- Indexes
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_services_city      ON services      (city);
CREATE INDEX IF NOT EXISTS idx_bookings_customer   ON bookings      (customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_provider   ON bookings      (provider_id);
CREATE INDEX IF NOT EXISTS idx_reviews_service     ON reviews       (service_id);
CREATE INDEX IF NOT EXISTS idx_notif_user          ON notifications (user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_msg_receiver        ON messages      (receiver_id, is_read);
CREATE INDEX IF NOT EXISTS idx_msg_sender          ON messages      (sender_id);
CREATE INDEX IF NOT EXISTS idx_login_ip            ON login_attempts(ip, created_at);
CREATE INDEX IF NOT EXISTS idx_login_email         ON login_attempts(email, created_at);
CREATE INDEX IF NOT EXISTS idx_transactions_user   ON transactions  (user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_booking ON transactions (booking_id);
