-- ============================================================================
-- DastyabPlus.pk — Complete Supabase PostgreSQL Schema
-- Includes Auth-linked users, providers, services, bookings, escrow, wallets,
-- receipts, disputes, withdrawals, transactions, notifications, reviews, chat.
-- ============================================================================

-- 1. Users table (linked to Supabase Auth uid)
CREATE TABLE IF NOT EXISTS public.users (
    id BIGSERIAL PRIMARY KEY,
    auth_id UUID UNIQUE,
    public_id VARCHAR(32) UNIQUE,
    email VARCHAR(190) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL DEFAULT '',
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    admin_role VARCHAR(30) NOT NULL DEFAULT '',
    auth_provider VARCHAR(20) NOT NULL DEFAULT 'local',
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    name VARCHAR(80) NOT NULL,
    avatar VARCHAR(255) NOT NULL DEFAULT 'img/avatar-default.svg',
    phone VARCHAR(20) NOT NULL DEFAULT '',
    city VARCHAR(60) NOT NULL DEFAULT '',
    referral VARCHAR(20) NOT NULL DEFAULT '',
    created_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
);

-- 2. Providers table (KYC & provider verification details)
CREATE TABLE IF NOT EXISTS public.providers (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
    auth_id UUID,
    full_name VARCHAR(80) NOT NULL DEFAULT '',
    cnic VARCHAR(20) NOT NULL DEFAULT '',
    cnic_front VARCHAR(255) NOT NULL DEFAULT '',
    cnic_back VARCHAR(255) NOT NULL DEFAULT '',
    phone VARCHAR(20) NOT NULL DEFAULT '',
    city VARCHAR(60) NOT NULL DEFAULT '',
    address VARCHAR(300) NOT NULL DEFAULT '',
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT,
    updated_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
);

-- 3. Services (Provider Gigs)
CREATE TABLE IF NOT EXISTS public.services (
    id BIGSERIAL PRIMARY KEY,
    owner_id BIGINT NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
    skill VARCHAR(80) NOT NULL,
    city VARCHAR(60) NOT NULL,
    title VARCHAR(120) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    thumbnail VARCHAR(255) NOT NULL DEFAULT '',
    img VARCHAR(255) NOT NULL DEFAULT '',
    price BIGINT NOT NULL DEFAULT 0,
    rating NUMERIC(3,2) NOT NULL DEFAULT 0,
    jobs BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'available',
    category_id BIGINT,
    created_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT,
    updated_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
);

-- 4. Bookings
CREATE TABLE IF NOT EXISTS public.bookings (
    id BIGSERIAL PRIMARY KEY,
    service_id BIGINT NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
    customer_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    provider_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    skill VARCHAR(80) NOT NULL,
    price BIGINT NOT NULL,
    total BIGINT NOT NULL,
    urgent SMALLINT NOT NULL DEFAULT 0,
    booking_date VARCHAR(20) NOT NULL,
    address VARCHAR(500) NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    delivery_note VARCHAR(1000) NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid',
    cancel_reason VARCHAR(300) NOT NULL DEFAULT '',
    refund_amount BIGINT NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT,
    completed_at BIGINT,
    cancelled_at BIGINT
);

-- 5. Wallets
CREATE TABLE IF NOT EXISTS public.wallets (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
    balance BIGINT NOT NULL DEFAULT 0,
    escrow_hold BIGINT NOT NULL DEFAULT 0,
    total_earned BIGINT NOT NULL DEFAULT 0,
    updated_at BIGINT NOT NULL DEFAULT 0
);

-- 6. Escrow Payments
CREATE TABLE IF NOT EXISTS public.escrow_payments (
    id BIGSERIAL PRIMARY KEY,
    booking_id BIGINT NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
    payer_id BIGINT NOT NULL REFERENCES public.users(id),
    provider_id BIGINT NOT NULL REFERENCES public.users(id),
    amount BIGINT NOT NULL,
    commission_pct SMALLINT NOT NULL DEFAULT 20,
    commission_amt BIGINT NOT NULL DEFAULT 0,
    provider_share BIGINT NOT NULL DEFAULT 0,
    payment_method VARCHAR(30) NOT NULL DEFAULT 'jazzcash',
    payment_ref VARCHAR(100) NOT NULL DEFAULT '',
    transaction_id VARCHAR(64) NOT NULL DEFAULT '',
    masked_account VARCHAR(80) NOT NULL DEFAULT '',
    bank_name VARCHAR(80) NOT NULL DEFAULT '',
    account_holder VARCHAR(100) NOT NULL DEFAULT '',
    failure_reason VARCHAR(300) NOT NULL DEFAULT '',
    refund_requested_at BIGINT,
    refund_reason VARCHAR(500) NOT NULL DEFAULT '',
    refund_rejected_reason VARCHAR(300) NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'pending_payment',
    paid_at BIGINT,
    delivered_at BIGINT,
    approved_at BIGINT,
    auto_approve_at BIGINT,
    released_at BIGINT,
    refunded_at BIGINT,
    held_at BIGINT,
    hold_reason VARCHAR(300) NOT NULL DEFAULT '',
    created_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
);

-- 7. Payment Receipts
CREATE TABLE IF NOT EXISTS public.payment_receipts (
    id BIGSERIAL PRIMARY KEY,
    escrow_id BIGINT NOT NULL REFERENCES public.escrow_payments(id) ON DELETE CASCADE,
    receipt_no VARCHAR(30) NOT NULL UNIQUE,
    issued_to BIGINT NOT NULL REFERENCES public.users(id),
    issued_at BIGINT NOT NULL
);

-- 8. Disputes
CREATE TABLE IF NOT EXISTS public.disputes (
    id BIGSERIAL PRIMARY KEY,
    booking_id BIGINT NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
    raised_by BIGINT NOT NULL REFERENCES public.users(id),
    reason VARCHAR(1000) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'open',
    resolution VARCHAR(1000) NOT NULL DEFAULT '',
    resolved_by BIGINT REFERENCES public.users(id),
    created_at BIGINT NOT NULL,
    resolved_at BIGINT
);

-- 9. Withdrawals
CREATE TABLE IF NOT EXISTS public.withdrawals (
    id BIGSERIAL PRIMARY KEY,
    provider_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    amount BIGINT NOT NULL,
    method VARCHAR(30) NOT NULL DEFAULT 'jazzcash',
    account_no VARCHAR(100) NOT NULL,
    account_name VARCHAR(80) NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    processed_by BIGINT REFERENCES public.users(id),
    processed_at BIGINT,
    ref VARCHAR(100) NOT NULL DEFAULT '',
    note VARCHAR(300) NOT NULL DEFAULT '',
    created_at BIGINT NOT NULL
);

-- 10. Transactions Ledger
CREATE TABLE IF NOT EXISTS public.transactions (
    id BIGSERIAL PRIMARY KEY,
    booking_id BIGINT REFERENCES public.bookings(id) ON DELETE SET NULL,
    user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
    type VARCHAR(30) NOT NULL,
    amount BIGINT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'completed',
    method VARCHAR(30) NOT NULL DEFAULT 'jazzcash',
    reference VARCHAR(100) NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    meta TEXT NOT NULL DEFAULT '',
    created_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
);

-- 11. Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title VARCHAR(160) NOT NULL,
    message TEXT NOT NULL,
    is_read SMALLINT NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
);

-- 12. Reviews
CREATE TABLE IF NOT EXISTS public.reviews (
    id BIGSERIAL PRIMARY KEY,
    booking_id BIGINT NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
    service_id BIGINT NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
    customer_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL DEFAULT '',
    created_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
);

-- 13. Favorites
CREATE TABLE IF NOT EXISTS public.favorites (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    service_id BIGINT NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
    UNIQUE (user_id, service_id)
);

-- 14. Messages (In-app Chat)
CREATE TABLE IF NOT EXISTS public.messages (
    id BIGSERIAL PRIMARY KEY,
    sender_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    receiver_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
);

-- 15. Categories
CREATE TABLE IF NOT EXISTS public.categories (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);
CREATE INDEX IF NOT EXISTS idx_services_city ON public.services(city);
CREATE INDEX IF NOT EXISTS idx_services_skill ON public.services(skill);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON public.bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_provider ON public.bookings(provider_id);
CREATE INDEX IF NOT EXISTS idx_escrow_booking ON public.escrow_payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_escrow_status ON public.escrow_payments(status);
CREATE INDEX IF NOT EXISTS idx_transactions_user ON public.transactions(user_id);

-- Enable Row Level Security (RLS) with open read for public catalog and authenticated policies
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

-- Policies for Supabase Client (anon/authenticated)
DROP POLICY IF EXISTS "Public read services" ON public.services;
CREATE POLICY "Public read services" ON public.services FOR SELECT USING (true);

DROP POLICY IF EXISTS "Users can insert own row" ON public.users;
CREATE POLICY "Users can insert own row" ON public.users FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Users can read users" ON public.users;
CREATE POLICY "Users can read users" ON public.users FOR SELECT USING (true);

DROP POLICY IF EXISTS "Authenticated manage providers" ON public.providers;
CREATE POLICY "Authenticated manage providers" ON public.providers FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated manage services" ON public.services;
CREATE POLICY "Authenticated manage services" ON public.services FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated manage bookings" ON public.bookings;
CREATE POLICY "Authenticated manage bookings" ON public.bookings FOR ALL USING (true) WITH CHECK (true);
