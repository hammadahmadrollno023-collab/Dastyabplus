<?php
declare(strict_types=1);
/**
 * escrow_admin.php — Admin-only escrow management API
 * All routes require the admin session (admin.php front-controller).
 *
 * GET  /payments          Full list with payer/provider names, amounts, status
 * GET  /payments/detail   Single payment detail
 * POST /payments/release  Release to provider (20/80 split)
 * POST /payments/hold     Put on hold
 * POST /payments/refund   Refund to customer
 * GET  /disputes          List all disputes
 * POST /disputes/resolve  Resolve a dispute (release or refund)
 * GET  /withdrawals        List withdrawal requests
 * POST /withdrawals/process  Approve/reject a withdrawal
 */

// ── Payment list ─────────────────────────────────────────────────────────────
route('GET', '/payments', function () {
    adm('tx.r');
    $status = $_GET['status'] ?? '';
    $search = trim($_GET['q'] ?? '');
    $page   = max(1, (int)($_GET['page'] ?? 1));
    $limit  = 50;
    $offset = ($page - 1) * $limit;

    $where = '1=1';
    $params = [];
    if ($status && in_array($status, ['pending_payment','failed','in_escrow','delivered','on_hold','released','refund_pending','refunded'], true)) {
        $where .= ' AND ep.status = ?'; $params[] = $status;
    }
    if ($search) {
        $ci = cfg('db')['driver'] === 'sqlite' ? 'LIKE' : 'ILIKE';   // ILIKE is PostgreSQL-only (SQLite's LIKE is already case-insensitive)
        $where .= " AND (payer.name $ci ? OR prov.name $ci ? OR CAST(ep.booking_id AS TEXT) $ci ? OR ep.transaction_id $ci ? OR ep.payment_ref $ci ?)";
        $like = '%' . str_replace(['%','_'], ['',''], $search) . '%';
        array_push($params, $like, $like, $like, $like, $like);
    }

    $total = (int)val(
        "SELECT COUNT(*) FROM escrow_payments ep
         JOIN users payer ON payer.id = ep.payer_id
         JOIN users prov  ON prov.id  = ep.provider_id
         WHERE $where",
        $params
    );
    $rows  = rows(
        "SELECT ep.id, ep.booking_id, ep.amount, ep.commission_pct, ep.commission_amt, ep.provider_share,
                ep.payment_method, ep.payment_ref, ep.transaction_id, ep.masked_account, ep.bank_name,
                ep.account_holder, ep.failure_reason, ep.refund_reason, ep.refund_requested_at, ep.refund_rejected_reason,
                ep.status, ep.paid_at, ep.delivered_at, ep.approved_at,
                ep.released_at, ep.refunded_at, ep.held_at, ep.hold_reason, ep.created_at, ep.auto_approve_at,
                payer.name AS payer_name, payer.email AS payer_email,
                prov.name AS provider_name, prov.email AS provider_email,
                b.skill, b.booking_date,
                (SELECT COUNT(*) FROM disputes d WHERE d.booking_id = ep.booking_id AND d.status='open') AS has_dispute
         FROM escrow_payments ep
         JOIN users payer ON payer.id = ep.payer_id
         JOIN users prov  ON prov.id  = ep.provider_id
         JOIN bookings b  ON b.id     = ep.booking_id
         WHERE $where
         ORDER BY ep.id DESC
         LIMIT ? OFFSET ?",
        array_merge($params, [$limit, $offset])
    );

    // Totals
    $totals = row("SELECT
        COALESCE(SUM(CASE WHEN status IN ('in_escrow','delivered','on_hold','refund_pending') THEN amount ELSE 0 END),0) AS held,
        COALESCE(SUM(CASE WHEN status='released' THEN amount ELSE 0 END),0) AS released,
        COALESCE(SUM(CASE WHEN status='released' THEN commission_amt ELSE 0 END),0) AS commission,
        COALESCE(SUM(CASE WHEN status='released' THEN provider_share ELSE 0 END),0) AS provider_share,
        COALESCE(SUM(CASE WHEN status='refunded' THEN amount ELSE 0 END),0) AS refunded,
        COALESCE(SUM(CASE WHEN status='refund_pending' THEN amount ELSE 0 END),0) AS refund_pending,
        SUM(CASE WHEN status IN ('in_escrow','delivered','released') THEN 1 ELSE 0 END) AS successful_count,
        SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed_count,
        SUM(CASE WHEN status='pending_payment' THEN 1 ELSE 0 END) AS pending_count
        FROM escrow_payments");

    out([
        'payments' => array_map('fmt_payment', $rows),
        'total'    => $total,
        'page'     => $page,
        'pages'    => max(1, (int)ceil($total / $limit)),
        'totals'   => $totals,
    ]);
});

// ── Single payment detail ────────────────────────────────────────────────────
route('GET', '/payments/detail', function () {
    adm('tx.r');
    $id = (int)($_GET['id'] ?? 0);
    if (!$id) fail('id required.', 422);
    $ep = row(
        "SELECT ep.*, payer.name AS payer_name, payer.email AS payer_email,
                prov.name AS provider_name, prov.email AS provider_email,
                b.skill, b.booking_date, b.address, b.notes AS booking_notes,
                pr.receipt_no, pr.issued_at AS receipt_at
         FROM escrow_payments ep
         JOIN users payer ON payer.id = ep.payer_id
         JOIN users prov  ON prov.id  = ep.provider_id
         JOIN bookings b  ON b.id     = ep.booking_id
         LEFT JOIN payment_receipts pr ON pr.escrow_id = ep.id
         WHERE ep.id = ?", [$id]
    );
    if (!$ep) fail('Payment not found.', 404);
    $disputes = rows("SELECT d.*, u.name AS raised_by_name FROM disputes d JOIN users u ON u.id = d.raised_by WHERE d.booking_id = ? ORDER BY d.id DESC", [$ep['booking_id']]);
    $txns     = rows("SELECT * FROM transactions WHERE booking_id = ? ORDER BY id DESC", [$ep['booking_id']]);
    out(['payment' => fmt_payment($ep), 'disputes' => $disputes, 'transactions' => $txns]);
});

// ── Release payment ──────────────────────────────────────────────────────────
route('POST', '/payments/release', function () {
    $a = adm('tx.w');
    $b = input();
    $id   = (int)($b['id'] ?? 0);
    $note = trim((string)($b['note'] ?? 'Released by admin'));
    if (!$id) fail('id required.', 422);
    $ep = row('SELECT * FROM escrow_payments WHERE id = ?', [$id]);
    if (!$ep) fail('Payment not found.', 404);
    release_escrow_payment((int)$ep['id'], (int)$a['id'], $note ?: 'Released by admin');
    audit($a, 'payment_release', 'escrow#' . $id, $note);
    out(['ok' => true]);
});

// ── Hold payment ─────────────────────────────────────────────────────────────
route('POST', '/payments/hold', function () {
    $a = adm('tx.w');
    $b = input();
    $id     = (int)($b['id'] ?? 0);
    $reason = str_in($b, 'reason', 3, 300, 'Reason');
    if (!$id) fail('id required.', 422);
    $ep = row("SELECT * FROM escrow_payments WHERE id = ?", [$id]);
    if (!$ep) fail('Payment not found.', 404);
    if (!in_array($ep['status'], ['in_escrow', 'delivered'], true)) fail('Payment cannot be put on hold.', 409);
    q("UPDATE escrow_payments SET status='on_hold', held_at=?, hold_reason=? WHERE id=?", [time(), $reason, $id]);
    q("UPDATE bookings SET payment_status='on_hold' WHERE id=?", [$ep['booking_id']]);
    notify_user((int)$ep['payer_id'], '⏸ Payment On Hold', 'Your payment for order #' . $ep['booking_id'] . ' has been placed on hold. Reason: ' . $reason);
    notify_user((int)$ep['provider_id'], '⏸ Payment On Hold', 'Your payment for order #' . $ep['booking_id'] . ' has been placed on hold. Reason: ' . $reason);
    audit($a, 'payment_hold', 'escrow#' . $id, $reason);
    out(['ok' => true]);
});

// ── Refund payment ───────────────────────────────────────────────────────────
route('POST', '/payments/refund', function () {
    $a = adm('tx.w');
    $b = input();
    $id     = (int)($b['id'] ?? 0);
    $reason = str_in($b, 'reason', 3, 300, 'Reason');
    if (!$id) fail('id required.', 422);
    $ep = row('SELECT * FROM escrow_payments WHERE id = ?', [$id]);
    if (!$ep) fail('Payment not found.', 404);
    refund_escrow_payment((int)$ep['id'], (int)$a['id'], $reason);
    audit($a, 'payment_refund', 'escrow#' . $id, $reason);
    out(['ok' => true]);
});

// ── Reject refund request ────────────────────────────────────────────────────
route('POST', '/payments/refund-reject', function () {
    $a = adm('tx.w');
    $b = input();
    $id     = (int)($b['id'] ?? 0);
    $reason = str_in($b, 'reason', 3, 300, 'Reason');
    if (!$id) fail('id required.', 422);
    $ep = row('SELECT * FROM escrow_payments WHERE id = ?', [$id]);
    if (!$ep) fail('Payment not found.', 404);
    if ($ep['status'] !== 'refund_pending') fail('Payment is not pending refund.', 409);
    $restoreStatus = !empty($ep['delivered_at']) ? 'delivered' : 'in_escrow';
    tx(function () use ($ep, $id, $restoreStatus, $reason) {
        q("UPDATE escrow_payments SET status=?, refund_rejected_reason=? WHERE id=?", [$restoreStatus, $reason, $id]);
        q("UPDATE bookings SET payment_status=? WHERE id=?", [$restoreStatus, $ep['booking_id']]);
        q("UPDATE transactions SET status='failed', notes=? WHERE booking_id=? AND type='refund' AND status='refund_pending'",
          ['Refund rejected: ' . $reason, $ep['booking_id']]);
        notify_user((int)$ep['payer_id'], 'Refund Request Declined', 'Your refund request for order #' . $ep['booking_id'] . ' was declined. Reason: ' . $reason);
        notify_user((int)$ep['provider_id'], 'Refund Request Declined', 'The refund request for order #' . $ep['booking_id'] . ' was declined by admin.');
    });
    audit($a, 'payment_refund_reject', 'escrow#' . $id, $reason);
    out(['ok' => true, 'status' => $restoreStatus]);
});

// ── Disputes list ────────────────────────────────────────────────────────────
route('GET', '/disputes', function () {
    adm('tx.r');
    $rows = rows(
        "SELECT d.*, u.name AS raised_by_name, b.skill, b.booking_date,
                ep.amount, ep.payment_method, ep.status AS payment_status
         FROM disputes d
         JOIN users u ON u.id = d.raised_by
         JOIN bookings b ON b.id = d.booking_id
         LEFT JOIN escrow_payments ep ON ep.booking_id = d.booking_id
         ORDER BY d.id DESC LIMIT 100"
    );
    out(['disputes' => $rows]);
});

// ── Resolve dispute ──────────────────────────────────────────────────────────
route('POST', '/disputes/resolve', function () {
    $a = adm('tx.w');
    $b = input();
    $did        = int_in($b, 'id', 1, PHP_INT_MAX, 'Dispute ID');
    $action     = $b['action'] ?? ''; // 'release' or 'refund'
    $resolution = str_in($b, 'resolution', 5, 1000, 'Resolution');
    if (!in_array($action, ['release', 'refund'], true)) fail("action must be 'release' or 'refund'.", 422);

    $d = row('SELECT * FROM disputes WHERE id = ?', [$did]);
    if (!$d) fail('Dispute not found.', 404);
    if ($d['status'] !== 'open') fail('Dispute already resolved.', 409);

    $ep = row('SELECT * FROM escrow_payments WHERE booking_id = ?', [$d['booking_id']]);
    if (!$ep) fail('No escrow payment for this dispute.', 404);

    tx(function () use ($d, $did, $a, $action, $resolution, $ep) {
        $now = time();
        q("UPDATE disputes SET status='resolved', resolution=?, resolved_by=?, resolved_at=? WHERE id=?",
          [$resolution, $a['id'], $now, $did]);
        if ($action === 'release') {
            release_escrow_payment((int)$ep['id'], (int)$a['id'], 'Dispute resolved: ' . $resolution);
        } else {
            refund_escrow_payment((int)$ep['id'], (int)$a['id'], 'Dispute resolved (refund): ' . $resolution);
        }
    });
    audit($a, 'dispute_resolve_' . $action, 'dispute#' . $did, $resolution);
    out(['ok' => true]);
});

// ── Withdrawals list ─────────────────────────────────────────────────────────
route('GET', '/withdrawals', function () {
    adm('tx.r');
    $status = $_GET['status'] ?? '';
    $where  = $status && in_array($status, ['pending','approved','rejected'], true) ? "AND w.status = '$status'" : '';
    $rows   = rows(
        "SELECT w.*, u.name AS provider_name, u.email AS provider_email
         FROM withdrawals w JOIN users u ON u.id = w.provider_id
         WHERE 1=1 $where ORDER BY w.id DESC LIMIT 200"
    );
    out(['withdrawals' => $rows]);
});

// ── Process withdrawal (approve / reject) ────────────────────────────────────
route('POST', '/withdrawals/process', function () {
    $a = adm('tx.w');
    $b = input();
    $id     = int_in($b, 'id', 1, PHP_INT_MAX, 'Withdrawal');
    $action = $b['action'] ?? '';
    $ref    = trim((string)($b['ref'] ?? ''));
    $note   = trim((string)($b['note'] ?? ''));
    if (!in_array($action, ['approve', 'reject'], true)) fail("action must be 'approve' or 'reject'.", 422);

    $w = row('SELECT * FROM withdrawals WHERE id = ?', [$id]);
    if (!$w) fail('Withdrawal not found.', 404);
    if ($w['status'] !== 'pending') fail('Withdrawal already processed.', 409);

    $now = time();
    tx(function () use ($w, $id, $a, $action, $ref, $note, $now) {
        $status = $action === 'approve' ? 'approved' : 'rejected';
        q('UPDATE withdrawals SET status=?, processed_by=?, processed_at=?, ref=?, note=? WHERE id=?',
          [$status, $a['id'], $now, $ref, $note, $id]);
        if ($action === 'reject') {
            // Refund to provider wallet
            q('UPDATE wallets SET balance = balance + ?, updated_at = ? WHERE user_id = ?',
              [(int)$w['amount'], $now, $w['provider_id']]);
            notify_user((int)$w['provider_id'], '↩️ Withdrawal Rejected', 'Rs ' . number_format($w['amount']) . ' has been returned to your wallet. Reason: ' . ($note ?: 'Rejected by admin'));
        } else {
            notify_user((int)$w['provider_id'], '✅ Withdrawal Approved', 'Rs ' . number_format($w['amount']) . ' withdrawal approved. Ref: ' . ($ref ?: 'N/A'));
        }
    });
    audit($a, 'withdrawal_' . $action, 'wd#' . $id, $ref . ' ' . $note);
    out(['ok' => true]);
});

// ── Admin wallet summary ─────────────────────────────────────────────────────
route('GET', '/wallet/summary', function () {
    adm('stats');
    $admin = row("SELECT id FROM users WHERE role='admin' AND status='active' LIMIT 1");
    $w = $admin ? row('SELECT * FROM wallets WHERE user_id = ?', [$admin['id']]) : null;
    out([
        'adminBalance'  => $w ? (int)$w['balance'] : 0,
        'totalCommission' => (int)(val("SELECT COALESCE(SUM(commission_amt),0) FROM escrow_payments WHERE status='released'") ?? 0),
        'totalReleased' => (int)(val("SELECT COALESCE(SUM(amount),0) FROM escrow_payments WHERE status='released'") ?? 0),
        'inEscrow'      => (int)(val("SELECT COALESCE(SUM(amount),0) FROM escrow_payments WHERE status IN ('in_escrow','delivered','on_hold')") ?? 0),
        'totalRefunded' => (int)(val("SELECT COALESCE(SUM(amount),0) FROM escrow_payments WHERE status='refunded'") ?? 0),
        'pendingWithdrawals' => (int)(val("SELECT COUNT(*) FROM withdrawals WHERE status='pending'") ?? 0),
        'pendingWithdrawalsAmt' => (int)(val("SELECT COALESCE(SUM(amount),0) FROM withdrawals WHERE status='pending'") ?? 0),
    ]);
});

// ── Helper ────────────────────────────────────────────────────────────────────
function fmt_payment(array $ep): array {
    $rate  = (int)($ep['commission_pct'] ?? 20);
    $total = (int)$ep['amount'];
    $comm  = (int)($ep['commission_amt'] ?? round($total * $rate / 100));
    $share = (int)($ep['provider_share'] ?? $total - $comm);
    return [
        'id'            => (int)$ep['id'],
        'orderId'       => (int)$ep['booking_id'],
        'payerName'     => $ep['payer_name']    ?? '',
        'payerEmail'    => $ep['payer_email']   ?? '',
        'providerName'  => $ep['provider_name'] ?? '',
        'providerEmail' => $ep['provider_email'] ?? '',
        'skill'         => $ep['skill']         ?? '',
        'bookingDate'   => $ep['booking_date']  ?? '',
        'amount'        => $total,
        'commissionPct' => $rate,
        'commission'    => $comm,
        'providerShare' => $share,
        'method'              => $ep['payment_method'] ?? '',
        'paymentRef'          => $ep['payment_ref']   ?? '',
        'transactionId'       => ($ep['transaction_id'] ?? '') ?: ($ep['payment_ref'] ?? ''),
        'maskedAccount'       => $ep['masked_account'] ?? '',
        'bankName'            => $ep['bank_name']      ?? '',
        'accountHolder'       => $ep['account_holder'] ?? '',
        'failureReason'       => $ep['failure_reason'] ?? '',
        'refundReason'        => $ep['refund_reason']  ?? '',
        'refundRejectedReason'=> $ep['refund_rejected_reason'] ?? '',
        'refundRequestedAt'   => !empty($ep['refund_requested_at']) ? (int)$ep['refund_requested_at'] : null,
        'status'              => $ep['status'],
        'holdReason'    => $ep['hold_reason']   ?? '',
        'hasDispute'    => !empty($ep['has_dispute']) && (int)$ep['has_dispute'] > 0,
        'paidAt'        => $ep['paid_at']        ? (int)$ep['paid_at']        : null,
        'deliveredAt'   => $ep['delivered_at']   ? (int)$ep['delivered_at']   : null,
        'approvedAt'    => $ep['approved_at']    ? (int)$ep['approved_at']    : null,
        'releasedAt'    => $ep['released_at']    ? (int)$ep['released_at']    : null,
        'refundedAt'    => $ep['refunded_at']    ? (int)$ep['refunded_at']    : null,
        'autoApproveAt' => $ep['auto_approve_at'] ? (int)$ep['auto_approve_at'] : null,
        'receiptNo'     => $ep['receipt_no']    ?? null,
        'createdAt'     => (int)$ep['created_at'],
    ];
}
