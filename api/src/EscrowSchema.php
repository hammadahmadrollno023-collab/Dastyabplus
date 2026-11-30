<?php
declare(strict_types=1);

/**
 * EscrowSchema.php
 * Adds and migrates all escrow-payment tables.
 * Called from install.php and admin bootstrap.
 */

/** MAX() on SQLite, GREATEST() on PostgreSQL. */
function sql_greatest(): string { return cfg('db')['driver'] === 'sqlite' ? 'MAX' : 'GREATEST'; }

function escrow_migrate(): void {
    $pdo = db();
    $sqlite = cfg('db')['driver'] === 'sqlite';

    // Fast path: this runs on every API request, so do nothing once everything exists.
    try {
        $pdo->query('SELECT delivery_note, payment_status FROM bookings LIMIT 0')->fetchAll();
        $pdo->query('SELECT 1 FROM payment_receipts LIMIT 0')->fetchAll();
        $pdo->query('SELECT transaction_id, masked_account, refund_requested_at FROM escrow_payments LIMIT 0')->fetchAll();
        $pdo->query('SELECT meta FROM transactions LIMIT 0')->fetchAll();
        return;
    } catch (Throwable $e) { /* something is missing: create it below */ }

    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'BIGSERIAL PRIMARY KEY';

    // ── 1. wallets ─────────────────────────────────────────────────────────
    $pdo->exec("CREATE TABLE IF NOT EXISTS wallets (
        id          $pk,
        user_id     BIGINT      NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        balance     BIGINT      NOT NULL DEFAULT 0,
        escrow_hold BIGINT      NOT NULL DEFAULT 0,
        total_earned BIGINT     NOT NULL DEFAULT 0,
        updated_at  BIGINT      NOT NULL DEFAULT 0
    )");

    // ── 2. escrow_payments ─────────────────────────────────────────────────
    $pdo->exec("CREATE TABLE IF NOT EXISTS escrow_payments (
        id              $pk,
        booking_id      BIGINT      NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
        payer_id        BIGINT      NOT NULL REFERENCES users(id),
        provider_id     BIGINT      NOT NULL REFERENCES users(id),
        amount          BIGINT      NOT NULL,
        commission_pct  SMALLINT    NOT NULL DEFAULT 20,
        commission_amt  BIGINT      NOT NULL DEFAULT 0,
        provider_share  BIGINT      NOT NULL DEFAULT 0,
        payment_method  VARCHAR(30) NOT NULL DEFAULT 'online',
        payment_ref     VARCHAR(100) NOT NULL DEFAULT '',
        status          VARCHAR(20) NOT NULL DEFAULT 'pending_payment',
        paid_at         BIGINT,
        delivered_at    BIGINT,
        approved_at     BIGINT,
        auto_approve_at BIGINT,
        released_at     BIGINT,
        refunded_at     BIGINT,
        held_at         BIGINT,
        hold_reason     VARCHAR(300) NOT NULL DEFAULT '',
        created_at      BIGINT      NOT NULL
    )");

    // ── 3. disputes ────────────────────────────────────────────────────────
    $pdo->exec("CREATE TABLE IF NOT EXISTS disputes (
        id          $pk,
        booking_id  BIGINT      NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        raised_by   BIGINT      NOT NULL REFERENCES users(id),
        reason      VARCHAR(1000) NOT NULL,
        status      VARCHAR(20) NOT NULL DEFAULT 'open',
        resolution  VARCHAR(1000) NOT NULL DEFAULT '',
        resolved_by BIGINT      REFERENCES users(id),
        created_at  BIGINT      NOT NULL,
        resolved_at BIGINT
    )");

    // ── 4. withdrawals ─────────────────────────────────────────────────────
    $pdo->exec("CREATE TABLE IF NOT EXISTS withdrawals (
        id          $pk,
        provider_id BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        amount      BIGINT      NOT NULL,
        method      VARCHAR(30) NOT NULL DEFAULT 'jazzcash',
        account_no  VARCHAR(100) NOT NULL,
        account_name VARCHAR(80) NOT NULL DEFAULT '',
        status      VARCHAR(20) NOT NULL DEFAULT 'pending',
        processed_by BIGINT     REFERENCES users(id),
        processed_at BIGINT,
        ref         VARCHAR(100) NOT NULL DEFAULT '',
        note        VARCHAR(300) NOT NULL DEFAULT '',
        created_at  BIGINT      NOT NULL
    )");

    // ── 5. payment_receipts ────────────────────────────────────────────────
    $pdo->exec("CREATE TABLE IF NOT EXISTS payment_receipts (
        id          $pk,
        escrow_id   BIGINT      NOT NULL REFERENCES escrow_payments(id) ON DELETE CASCADE,
        receipt_no  VARCHAR(30) NOT NULL UNIQUE,
        issued_to   BIGINT      NOT NULL REFERENCES users(id),
        issued_at   BIGINT      NOT NULL
    )");

    // ── 6. booking delivery columns ────────────────────────────────────────
    // SQLite has no "ADD COLUMN IF NOT EXISTS", so check first (works the same on PostgreSQL)
    foreach (['delivery_note' => "VARCHAR(1000) NOT NULL DEFAULT ''", 'payment_status' => "VARCHAR(20) NOT NULL DEFAULT 'unpaid'"] as $col => $def) {
        try { $pdo->query("SELECT $col FROM bookings LIMIT 0")->fetchAll(); continue; } catch (Throwable $e) { /* missing */ }
        try { $pdo->exec("ALTER TABLE bookings ADD COLUMN $col $def"); } catch (Throwable $e) { error_log('[escrow] could not add bookings.' . $col . ': ' . $e->getMessage()); }
    }

    // ── 6b. enhanced payment/escrow/refund columns (backward-compatible) ───
    $epCols = [
        'transaction_id'         => "VARCHAR(64) NOT NULL DEFAULT ''",
        'masked_account'         => "VARCHAR(80) NOT NULL DEFAULT ''",
        'bank_name'              => "VARCHAR(80) NOT NULL DEFAULT ''",
        'account_holder'         => "VARCHAR(100) NOT NULL DEFAULT ''",
        'failure_reason'         => "VARCHAR(300) NOT NULL DEFAULT ''",
        'refund_requested_at'    => 'BIGINT',
        'refund_reason'          => "VARCHAR(500) NOT NULL DEFAULT ''",
        'refund_rejected_reason' => "VARCHAR(300) NOT NULL DEFAULT ''",
    ];
    foreach ($epCols as $col => $def) {
        try { $pdo->query("SELECT $col FROM escrow_payments LIMIT 0")->fetchAll(); continue; } catch (Throwable $e) { /* missing */ }
        try { $pdo->exec("ALTER TABLE escrow_payments ADD COLUMN $col $def"); } catch (Throwable $e) { error_log('[escrow] could not add escrow_payments.' . $col . ': ' . $e->getMessage()); }
    }
    try {
        $pdo->query('SELECT meta FROM transactions LIMIT 0')->fetchAll();
    } catch (Throwable $e) {
        try { $pdo->exec("ALTER TABLE transactions ADD COLUMN meta TEXT NOT NULL DEFAULT ''"); } catch (Throwable $e2) { error_log('[escrow] could not add transactions.meta: ' . $e2->getMessage()); }
    }

    // ── 7. admin wallet (special row: user_id = 0 sentinel via system account) ──
    // We store the platform wallet as a row in wallets for the admin user.

    // ── indexes ────────────────────────────────────────────────────────────
    try { $pdo->exec("CREATE INDEX IF NOT EXISTS idx_escrow_booking  ON escrow_payments(booking_id)"); } catch (Throwable $e) {}
    try { $pdo->exec("CREATE INDEX IF NOT EXISTS idx_escrow_payer    ON escrow_payments(payer_id)"); } catch (Throwable $e) {}
    try { $pdo->exec("CREATE INDEX IF NOT EXISTS idx_escrow_provider ON escrow_payments(provider_id)"); } catch (Throwable $e) {}
    try { $pdo->exec("CREATE INDEX IF NOT EXISTS idx_escrow_status   ON escrow_payments(status)"); } catch (Throwable $e) {}
    try { $pdo->exec("CREATE INDEX IF NOT EXISTS idx_withdrawals_provider ON withdrawals(provider_id)"); } catch (Throwable $e) {}
    try { $pdo->exec("CREATE INDEX IF NOT EXISTS idx_disputes_booking ON disputes(booking_id)"); } catch (Throwable $e) {}

    if (PHP_SAPI === 'cli') echo "Escrow schema migrated.\n";   // never print on web requests: it corrupted every JSON reply
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Ensure a wallet row exists for the given user; return current row. */
function wallet_ensure(int $uid): array {
    $w = row('SELECT * FROM wallets WHERE user_id = ?', [$uid]);
    if (!$w) {
        q_insert('INSERT INTO wallets (user_id, balance, escrow_hold, total_earned, updated_at) VALUES (?,0,0,0,?)', [$uid, time()]);
        $w = row('SELECT * FROM wallets WHERE user_id = ?', [$uid]);
    }
    return $w;
}

/** Credit released amount into provider wallet. */
function wallet_credit(int $uid, int $amount): void {
    q('UPDATE wallets SET balance = balance + ?, total_earned = total_earned + ?, escrow_hold = ' . sql_greatest() . '(0, escrow_hold - ?), updated_at = ?
       WHERE user_id = ?', [$amount, $amount, $amount, time(), $uid]);
}

/** Debit escrow hold (when releasing or refunding). */
function wallet_release_hold(int $uid, int $amount): void {
    q('UPDATE wallets SET escrow_hold = ' . sql_greatest() . '(0, escrow_hold - ?), updated_at = ? WHERE user_id = ?',
      [$amount, time(), $uid]);
}

/** Commission rate from settings or fallback. */
function commission_rate(): int {
    try { $v = val("SELECT setting_value FROM settings WHERE setting_key = 'commission_rate'"); }
    catch (Throwable $e) { $v = null; }
    return max(0, min(100, (int)($v ?? 20)));
}

/** Generate a unique receipt number. */
function next_receipt_no(): string {
    return 'RCP-' . date('Ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));
}

/** Generate a unique server-side transaction ID. */
function next_transaction_id(): string {
    return 'TXN-DP-' . date('Ymd') . '-' . strtoupper(bin2hex(random_bytes(4)));
}

/** Auto-approve escrow records where auto_approve_at has passed and no open dispute. */
function process_auto_approvals(): void {
    $due = rows(
        "SELECT ep.* FROM escrow_payments ep
         WHERE ep.status = 'delivered'
           AND ep.auto_approve_at IS NOT NULL
           AND ep.auto_approve_at <= ?
           AND NOT EXISTS (SELECT 1 FROM disputes d WHERE d.booking_id = ep.booking_id AND d.status = 'open')",
        [time()]
    );
    foreach ($due as $ep) {
        try {
            release_escrow_payment((int)$ep['id'], null, 'Auto-approved after 3 days');
        } catch (Throwable $e) {
            error_log('[escrow auto-approve] ' . $e->getMessage());
        }
    }
}

/** Core: release an escrow payment → split funds → notify parties. */
function release_escrow_payment(int $escrowId, ?int $adminId, string $note = ''): void {
    $ep = row('SELECT * FROM escrow_payments WHERE id = ?', [$escrowId]);
    if (!$ep || !in_array($ep['status'], ['in_escrow', 'delivered', 'on_hold'], true)) {
        throw new RuntimeException('Payment cannot be released in its current state.');
    }
    tx(function () use ($ep, $escrowId, $adminId, $note) {
        $now = time();
        $rate   = (int)$ep['commission_pct'];
        $total  = (int)$ep['amount'];
        $comm   = (int)round($total * $rate / 100);
        $share  = $total - $comm;

        q('UPDATE escrow_payments SET status=?, commission_amt=?, provider_share=?, released_at=?, hold_reason=? WHERE id=?',
          ['released', $comm, $share, $now, $note ?: $ep['hold_reason'], $escrowId]);

        // Credit provider wallet
        wallet_ensure((int)$ep['provider_id']);
        wallet_credit((int)$ep['provider_id'], $share);

        // Admin commission wallet (find first super_admin)
        $admin = row("SELECT id FROM users WHERE role='admin' AND status='active' LIMIT 1");
        if ($admin) {
            wallet_ensure((int)$admin['id']);
            q('UPDATE wallets SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ? WHERE user_id = ?',
              [$comm, $comm, $now, $admin['id']]);
        }

        // Update booking
        q("UPDATE bookings SET status='completed', payment_status='released', completed_at=? WHERE id=?",
          [$now, $ep['booking_id']]);
        q('UPDATE services SET jobs = jobs + 1 WHERE owner_id = ?', [$ep['provider_id']]);

        // Insert transaction record
        q_insert('INSERT INTO transactions (booking_id, user_id, type, amount, status, method, reference, notes, created_at)
                  VALUES (?,?,?,?,?,?,?,?,?)',
                 [$ep['booking_id'], $ep['provider_id'], 'payout', $share, 'completed', $ep['payment_method'], 'ESC-'.$escrowId, 'Provider share released', $now]);
        q_insert('INSERT INTO transactions (booking_id, user_id, type, amount, status, method, reference, notes, created_at)
                  VALUES (?,?,?,?,?,?,?,?,?)',
                 [$ep['booking_id'], $admin['id'] ?? $ep['provider_id'], 'commission', $comm, 'completed', $ep['payment_method'], 'ESC-'.$escrowId.'-COM', 'Platform commission', $now]);

        // Notifications
        notify_user((int)$ep['provider_id'], '💰 Payment Released!', 'Rs ' . number_format($share) . ' has been added to your wallet.');
        notify_user((int)$ep['payer_id'], '✅ Payment Released', 'Your escrow payment for order #' . $ep['booking_id'] . ' was released to the provider.');
    });
}

/** Core: refund an escrow payment to customer. */
function refund_escrow_payment(int $escrowId, int $adminId, string $reason): void {
    $ep = row('SELECT * FROM escrow_payments WHERE id = ?', [$escrowId]);
    if (!$ep || !in_array($ep['status'], ['pending_payment', 'in_escrow', 'delivered', 'on_hold', 'refund_pending'], true)) {
        throw new RuntimeException('Payment cannot be refunded in its current state.');
    }
    tx(function () use ($ep, $escrowId, $adminId, $reason) {
        $now = time();
        $wasHeld = in_array($ep['status'], ['in_escrow', 'delivered', 'on_hold', 'refund_pending'], true);
        q('UPDATE escrow_payments SET status=?, refunded_at=?, hold_reason=?, refund_reason=CASE WHEN refund_reason=\'\' THEN ? ELSE refund_reason END WHERE id=?',
          ['refunded', $now, $reason, $reason, $escrowId]);
        if ($wasHeld) {
            wallet_release_hold((int)$ep['provider_id'], (int)$ep['provider_share']);
        }
        q("UPDATE bookings SET status='cancelled', payment_status='refunded', refund_amount=?, cancel_reason=?, cancelled_at=? WHERE id=?",
          [(int)$ep['amount'], $reason, $now, $ep['booking_id']]);
        $txnRef = !empty($ep['transaction_id']) ? ('REF-' . $ep['transaction_id']) : ('REF-' . $escrowId);
        q_insert('INSERT INTO transactions (booking_id, user_id, type, amount, status, method, reference, notes, created_at)
                  VALUES (?,?,?,?,?,?,?,?,?)',
                 [$ep['booking_id'], $ep['payer_id'], 'refund', $ep['amount'], 'refunded', $ep['payment_method'], $txnRef, $reason, $now]);
        notify_user((int)$ep['payer_id'], '↩️ Refund Issued', 'Rs ' . number_format((int)$ep['amount']) . ' has been refunded to your payment method. Reason: ' . $reason);
        notify_user((int)$ep['provider_id'], 'Order Refunded', 'Order #' . $ep['booking_id'] . ' was refunded to the customer. Reason: ' . $reason);
    });
}
