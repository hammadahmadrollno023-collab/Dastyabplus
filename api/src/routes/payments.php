<?php
declare(strict_types=1);
/**
 * payments.php — Payment Gateway, Escrow, Refunds, Receipts & Provider Wallet APIs
 *
 * POST /payment/initiate         Validate payment details & create/reset pending escrow
 * POST /payment/confirm          Process simulated payment (success or failed) & issue receipt
 * POST /payment/refund-request   Customer requests a refund (sets status = refund_pending)
 * GET  /payment/status           Escrow & dispute status for a booking
 * GET  /payment/history          Customer payment & escrow history
 * GET  /payment/receipt          Full branded receipt data for a booking
 * POST /payment/deliver          Provider marks work delivered
 * POST /payment/approve          Customer approves delivery & releases escrow
 * POST /payment/dispute          Customer raises a dispute (puts escrow on hold)
 * GET  /wallet                   Provider wallet balance, escrow hold & recent transactions
 * POST /wallet/withdraw          Provider requests withdrawal (with PK mobile/IBAN validation)
 * GET  /wallet/withdrawals       Provider withdrawal history
 */

// ── Pakistani Bank & Payment Validation Helpers ──────────────────────────────

function pakistani_banks(): array {
    return [
        'HBL'                => ['name' => 'Habib Bank Limited (HBL)',          'min' => 14, 'max' => 14],
        'UBL'                => ['name' => 'United Bank Limited (UBL)',         'min' => 8,  'max' => 13],
        'MCB'                => ['name' => 'MCB Bank Limited',                  'min' => 16, 'max' => 16],
        'Allied Bank'        => ['name' => 'Allied Bank Limited (ABL)',         'min' => 12, 'max' => 16],
        'Bank Alfalah'       => ['name' => 'Bank Alfalah Limited',              'min' => 10, 'max' => 14],
        'Meezan Bank'        => ['name' => 'Meezan Bank Limited',               'min' => 14, 'max' => 14],
        'Faysal Bank'        => ['name' => 'Faysal Bank Limited',               'min' => 10, 'max' => 16],
        'NBP'                => ['name' => 'National Bank of Pakistan (NBP)',   'min' => 10, 'max' => 14],
        'BOP'                => ['name' => 'The Bank of Punjab (BOP)',          'min' => 10, 'max' => 16],
        'Askari Bank'        => ['name' => 'Askari Bank Limited',               'min' => 13, 'max' => 16],
        'Bank AL Habib'      => ['name' => 'Bank AL Habib Limited',             'min' => 14, 'max' => 17],
        'JS Bank'            => ['name' => 'JS Bank Limited',                   'min' => 10, 'max' => 14],
        'Soneri Bank'        => ['name' => 'Soneri Bank Limited',               'min' => 11, 'max' => 14],
        'Standard Chartered' => ['name' => 'Standard Chartered Pakistan',       'min' => 10, 'max' => 14],
        'Habib Metropolitan' => ['name' => 'Habib Metropolitan Bank',           'min' => 10, 'max' => 16],
        'Dubai Islamic Bank' => ['name' => 'Dubai Islamic Bank Pakistan',       'min' => 10, 'max' => 14],
        'BankIslami'         => ['name' => 'BankIslami Pakistan Limited',       'min' => 10, 'max' => 15],
        'Silkbank'           => ['name' => 'Silkbank Limited',                  'min' => 10, 'max' => 14],
        'Summit Bank'        => ['name' => 'Bank Makramah (Summit Bank)',       'min' => 10, 'max' => 16],
        'Samba Bank'         => ['name' => 'Samba Bank Limited',                'min' => 10, 'max' => 14],
        'Al Baraka Bank'     => ['name' => 'Al Baraka Bank (Pakistan)',         'min' => 10, 'max' => 14],
        'First Women Bank'   => ['name' => 'First Women Bank Limited',          'min' => 10, 'max' => 14],
        'Sindh Bank'         => ['name' => 'Sindh Bank Limited',                'min' => 10, 'max' => 14],
    ];
}

function luhn_valid(string $digits): bool {
    $len = strlen($digits);
    if ($len < 13 || $len > 19 || !ctype_digit($digits)) return false;
    $sum = 0;
    $alt = false;
    for ($i = $len - 1; $i >= 0; $i--) {
        $n = (int)$digits[$i];
        if ($alt) {
            $n *= 2;
            if ($n > 9) $n -= 9;
        }
        $sum += $n;
        $alt = !$alt;
    }
    return ($sum % 10) === 0;
}

/**
 * Validate payment method fields and return sanitized, masked metadata.
 * Never returns or persists CVV, full card number, or expiry.
 */
function validate_payment_details(string $method, array $b): array {
    $errors = [];

    if ($method === 'jazzcash' || $method === 'easypaisa') {
        $mobile = preg_replace('/[\s-]+/', '', (string)($b['mobile'] ?? ''));
        if (!preg_match('/^03\d{9}$/', $mobile)) {
            $errors['mobile'] = 'Enter a valid 11-digit Pakistani mobile number starting with 03 (e.g. 03001234567).';
        }
        if ($errors) fail(reset($errors), 422, $errors);
        $masked = substr($mobile, 0, 4) . '••••' . substr($mobile, -3);
        return [
            'masked_account' => $masked,
            'bank_name'      => '',
            'account_holder' => '',
            'test_fail_hint' => ($mobile === '03000000000'),
        ];
    }

    if ($method === 'bank') {
        $banks      = pakistani_banks();
        $bankKey    = trim((string)($b['bankName'] ?? ''));
        $holder     = preg_replace('/\s+/', ' ', trim((string)($b['accountHolder'] ?? '')));
        $rawAccount = strtoupper(preg_replace('/[\s-]+/', '', (string)($b['accountNumber'] ?? '')));

        if ($bankKey === '' || !isset($banks[$bankKey])) {
            $errors['bankName'] = 'Please select a valid Pakistani bank.';
        }
        if (mb_strlen($holder) < 3 || mb_strlen($holder) > 80 || !preg_match('/^[A-Za-z.\'\-\s]+$/', $holder)) {
            $errors['accountHolder'] = 'Account holder name must be 3–80 characters (letters and spaces only).';
        }
        if ($rawAccount === '') {
            $errors['accountNumber'] = 'Account number or IBAN is required.';
        } elseif (str_starts_with($rawAccount, 'PK')) {
            if (!preg_match('/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/', $rawAccount)) {
                $errors['accountNumber'] = 'Pakistani IBAN must be exactly 24 alphanumeric characters starting with PK (e.g. PK36SCBL0000001123456702).';
            }
        } else {
            if (!ctype_digit($rawAccount)) {
                $errors['accountNumber'] = 'Domestic account number must contain digits only, or enter a 24-character PK IBAN.';
            } elseif (isset($banks[$bankKey])) {
                $min = $banks[$bankKey]['min'];
                $max = $banks[$bankKey]['max'];
                $len = strlen($rawAccount);
                if ($len < $min || $len > $max) {
                    $range = ($min === $max) ? "$min digits" : "$min–$max digits";
                    $errors['accountNumber'] = "$bankKey domestic account numbers must be $range (or enter a 24-char PK IBAN).";
                }
            }
        }

        if ($errors) fail(reset($errors), 422, $errors);
        $last4 = substr($rawAccount, -4);
        return [
            'masked_account' => $bankKey . ' •••• ' . $last4,
            'bank_name'      => $bankKey,
            'account_holder' => $holder,
            'test_fail_hint' => (str_ends_with($rawAccount, '0000')),
        ];
    }

    if ($method === 'card') {
        $cardNum    = preg_replace('/[\s-]+/', '', (string)($b['cardNumber'] ?? ''));
        $cardHolder = preg_replace('/\s+/', ' ', trim((string)($b['cardHolder'] ?? '')));
        $expiry     = trim((string)($b['expiry'] ?? ''));
        $cvv        = trim((string)($b['cvv'] ?? ''));

        if (!luhn_valid($cardNum)) {
            $errors['cardNumber'] = 'Please enter a valid 13–19 digit card number.';
        }
        if (mb_strlen($cardHolder) < 3 || mb_strlen($cardHolder) > 80 || !preg_match('/^[A-Za-z.\'\-\s]+$/', $cardHolder)) {
            $errors['cardHolder'] = 'Cardholder name must be 3–80 characters (letters and spaces only).';
        }
        if (!preg_match('/^(0[1-9]|1[0-2])\/(\d{2})$/', $expiry, $m)) {
            $errors['expiry'] = 'Enter expiry in MM/YY format (e.g. 08/28).';
        } else {
            $expMonth = (int)$m[1];
            $expYear  = 2000 + (int)$m[2];
            $curYear  = (int)date('Y');
            $curMonth = (int)date('n');
            if ($expYear < $curYear || ($expYear === $curYear && $expMonth < $curMonth)) {
                $errors['expiry'] = 'This card has expired. Please use a valid card.';
            }
        }
        if (!preg_match('/^\d{3,4}$/', $cvv)) {
            $errors['cvv'] = 'CVV must be 3 or 4 numeric digits.';
        }

        if ($errors) fail(reset($errors), 422, $errors);
        $last4 = substr($cardNum, -4);
        // Never persist CVV, expiry, or full card number
        return [
            'masked_account' => '**** **** **** ' . $last4,
            'bank_name'      => '',
            'account_holder' => $cardHolder,
            'test_fail_hint' => ($last4 === '0002'),
        ];
    }

    fail('Invalid payment method.', 422);
}

/** ── Initiate payment ───────────────────────────────────────────────────── */
route('POST', '/payment/initiate', function () {
    $u   = require_user('user');
    $b   = input();
    $bid = int_in($b, 'bookingId', 1, PHP_INT_MAX, 'Booking');
    $method = (string)($b['method'] ?? 'jazzcash');
    if (!in_array($method, ['jazzcash', 'easypaisa', 'card', 'bank'], true)) {
        fail('Invalid payment method.', 422);
    }

    $meta = validate_payment_details($method, $b);

    $booking = row('SELECT * FROM bookings WHERE id = ? AND customer_id = ?', [$bid, $u['id']]);
    if (!$booking) fail('Booking not found.', 404);
    if ($booking['status'] !== 'pending') fail('This booking cannot be paid now.', 409);

    $existing = row('SELECT id, status FROM escrow_payments WHERE booking_id = ?', [$bid]);
    if ($existing && !in_array($existing['status'], ['pending_payment', 'failed'], true)) {
        fail('Payment already processed for this booking.', 409);
    }

    $amount = (int)$booking['total'];
    $rate   = commission_rate();
    $comm   = (int)round($amount * $rate / 100);
    $share  = $amount - $comm;
    $now    = time();
    $txnId  = next_transaction_id();

    $escrowId = tx(function () use ($booking, $u, $method, $amount, $rate, $comm, $share, $now, $existing, $txnId, $meta) {
        if ($existing) {
            q('UPDATE escrow_payments SET amount=?, commission_pct=?, commission_amt=?, provider_share=?, payment_method=?, transaction_id=?, masked_account=?, bank_name=?, account_holder=?, status=?, failure_reason=\'\' WHERE id=?',
              [$amount, $rate, $comm, $share, $method, $txnId, $meta['masked_account'], $meta['bank_name'], $meta['account_holder'], 'pending_payment', $existing['id']]);
            return (int)$existing['id'];
        }
        return q_insert(
            'INSERT INTO escrow_payments (booking_id,payer_id,provider_id,amount,commission_pct,commission_amt,provider_share,payment_method,transaction_id,masked_account,bank_name,account_holder,status,created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            [$booking['id'], $u['id'], $booking['provider_id'], $amount, $rate, $comm, $share, $method, $txnId, $meta['masked_account'], $meta['bank_name'], $meta['account_holder'], 'pending_payment', $now]
        );
    });

    $confirmToken = bin2hex(random_bytes(16));
    $_SESSION['pay_confirm'][$escrowId] = $confirmToken;

    out([
        'ok'            => true,
        'escrowId'      => $escrowId,
        'transactionId' => $txnId,
        'amount'        => $amount,
        'method'        => $method,
        'maskedAccount' => $meta['masked_account'],
        'confirmToken'  => $confirmToken,
        'testFailHint'  => $meta['test_fail_hint'],
    ]);
});

/** ── Confirm payment (simulated gateway processing: success or failed) ─── */
route('POST', '/payment/confirm', function () {
    $u  = require_user('user');
    $b  = input();
    $escrowId     = int_in($b, 'escrowId', 1, PHP_INT_MAX, 'Escrow ID');
    $confirmToken = trim((string)($b['confirmToken'] ?? ''));
    $simulateFail = !empty($b['simulateFail']);

    $stored = $_SESSION['pay_confirm'][$escrowId] ?? '';
    if ($stored === '' || !hash_equals($stored, $confirmToken)) {
        fail('Invalid or expired payment session. Please try again.', 400);
    }
    unset($_SESSION['pay_confirm'][$escrowId]);

    $ep = row('SELECT * FROM escrow_payments WHERE id = ? AND payer_id = ?', [$escrowId, $u['id']]);
    if (!$ep) fail('Payment record not found.', 404);
    if (!in_array($ep['status'], ['pending_payment', 'failed'], true)) fail('Payment already confirmed.', 409);

    $now   = time();
    $txnId = !empty($ep['transaction_id']) ? $ep['transaction_id'] : next_transaction_id();

    // Handle simulated payment failure cleanly
    if ($simulateFail) {
        $reason = trim((string)($b['failureReason'] ?? ''));
        if ($reason === '') {
            $reason = match ($ep['payment_method']) {
                'jazzcash'  => 'JazzCash authorization declined or insufficient wallet balance.',
                'easypaisa' => 'Easypaisa MPIN verification failed or transaction timed out.',
                'bank'      => 'Bank transfer declined by issuing bank.',
                'card'      => 'Card authorization declined by issuing bank.',
                default     => 'Payment authorization failed.',
            };
        }
        tx(function () use ($ep, $escrowId, $txnId, $reason, $now, $u) {
            q('UPDATE escrow_payments SET status=?, transaction_id=?, failure_reason=? WHERE id=?',
              ['failed', $txnId, substr($reason, 0, 290), $escrowId]);
            q("UPDATE bookings SET payment_status='failed' WHERE id=?", [$ep['booking_id']]);
            q_insert('INSERT INTO transactions (booking_id,user_id,type,amount,status,method,reference,notes,meta,created_at)
                      VALUES (?,?,?,?,?,?,?,?,?,?)',
                     [$ep['booking_id'], $u['id'], 'payment', $ep['amount'], 'failed', $ep['payment_method'],
                      $txnId, $reason, json_encode(['maskedAccount' => $ep['masked_account'], 'bankName' => $ep['bank_name']]), $now]);
        });
        out([
            'ok'            => false,
            'failed'        => true,
            'status'        => 'failed',
            'transactionId' => $txnId,
            'error'         => $reason,
        ]);
    }

    $autoAt    = $now + (3 * 86400);
    $receiptNo = next_receipt_no();
    $payRef    = trim((string)($b['paymentRef'] ?? '')) ?: $txnId;

    tx(function () use ($ep, $escrowId, $payRef, $txnId, $receiptNo, $now, $autoAt, $u) {
        q('UPDATE escrow_payments SET status=?, transaction_id=?, payment_ref=?, failure_reason=\'\', paid_at=?, auto_approve_at=? WHERE id=?',
          ['in_escrow', $txnId, $payRef, $now, $autoAt, $escrowId]);
        q("UPDATE bookings SET status='inprogress', payment_status='in_escrow' WHERE id=?", [$ep['booking_id']]);

        wallet_ensure((int)$ep['provider_id']);
        q('UPDATE wallets SET escrow_hold = escrow_hold + ?, updated_at = ? WHERE user_id = ?',
          [(int)$ep['provider_share'], $now, $ep['provider_id']]);

        q_insert('INSERT INTO payment_receipts (escrow_id, receipt_no, issued_to, issued_at) VALUES (?,?,?,?)',
                 [$escrowId, $receiptNo, $u['id'], $now]);

        q_insert('INSERT INTO transactions (booking_id,user_id,type,amount,status,method,reference,notes,meta,created_at)
                  VALUES (?,?,?,?,?,?,?,?,?,?)',
                 [$ep['booking_id'], $u['id'], 'payment', $ep['amount'], 'completed', $ep['payment_method'],
                  $txnId, 'Payment received – held in escrow', json_encode(['maskedAccount' => $ep['masked_account'], 'bankName' => $ep['bank_name'], 'receiptNo' => $receiptNo]), $now]);

        notify_user((int)$ep['provider_id'], '🔒 Payment Secured in Escrow',
                    'Rs ' . number_format((int)$ep['amount']) . ' for order #' . $ep['booking_id'] . ' (' . $txnId . ') is held in escrow. Deliver work to get paid.');
        notify_user((int)$u['id'], '✅ Payment Confirmed',
                    'Rs ' . number_format((int)$ep['amount']) . ' (' . $txnId . ') is safely held in escrow for order #' . $ep['booking_id'] . '.');
    });

    out([
        'ok'            => true,
        'status'        => 'in_escrow',
        'transactionId' => $txnId,
        'receiptNo'     => $receiptNo,
        'maskedAccount' => $ep['masked_account'],
        'paidAt'        => $now,
        'autoApproveAt' => $autoAt,
    ]);
});

/** ── Customer requests a refund ─────────────────────────────────────────── */
route('POST', '/payment/refund-request', function () {
    $u   = require_user('user');
    $b   = input();
    $bid = int_in($b, 'bookingId', 1, PHP_INT_MAX, 'Booking');
    $reason = str_in($b, 'reason', 10, 500, 'Refund Reason');

    $booking = row('SELECT * FROM bookings WHERE id = ? AND customer_id = ?', [$bid, $u['id']]);
    if (!$booking) fail('Booking not found.', 404);
    $ep = row('SELECT * FROM escrow_payments WHERE booking_id = ?', [$bid]);
    if (!$ep || !in_array($ep['status'], ['in_escrow', 'delivered', 'on_hold'], true)) {
        fail('A refund cannot be requested in the current payment state.', 409);
    }

    $now   = time();
    $txnId = !empty($ep['transaction_id']) ? $ep['transaction_id'] : ('PAY-' . $ep['id']);
    tx(function () use ($bid, $ep, $u, $booking, $reason, $now, $txnId) {
        q("UPDATE escrow_payments SET status='refund_pending', refund_requested_at=?, refund_reason=? WHERE id=?",
          [$now, $reason, $ep['id']]);
        q("UPDATE bookings SET payment_status='refund_pending' WHERE id=?", [$bid]);
        q_insert('INSERT INTO transactions (booking_id,user_id,type,amount,status,method,reference,notes,created_at)
                  VALUES (?,?,?,?,?,?,?,?,?)',
                 [$bid, $u['id'], 'refund', $ep['amount'], 'refund_pending', $ep['payment_method'], 'REQ-' . $txnId, $reason, $now]);
        $admin = row("SELECT id FROM users WHERE role='admin' AND status='active' LIMIT 1");
        if ($admin) notify_user((int)$admin['id'], '↩️ Refund Requested', 'Order #' . $bid . ' (' . $txnId . '): ' . substr($reason, 0, 100));
        notify_user((int)$booking['provider_id'], '↩️ Refund Requested', 'Customer requested a refund on order #' . $bid . '. Pending admin review.');
        notify_user((int)$u['id'], 'Refund Request Submitted', 'Your refund request for order #' . $bid . ' is pending admin review.');
    });
    out(['ok' => true, 'status' => 'refund_pending']);
});

/** ── Get payment status for a booking ───────────────────────────────────── */
route('GET', '/payment/status', function () {
    $u   = require_user();
    $bid = (int)($_GET['bookingId'] ?? 0);
    if (!$bid) fail('bookingId required.', 422);
    $ep = row('SELECT ep.*, pr.receipt_no, pr.issued_at AS receipt_at
               FROM escrow_payments ep
               LEFT JOIN payment_receipts pr ON pr.escrow_id = ep.id AND pr.issued_to = ep.payer_id
               WHERE ep.booking_id = ?', [$bid]);
    if (!$ep) fail('No payment found.', 404);
    if ($u['role'] !== 'admin' && (int)$ep['payer_id'] !== (int)$u['id'] && (int)$ep['provider_id'] !== (int)$u['id']) {
        fail('Not allowed.', 403);
    }

    $dispute = row("SELECT id, reason, status FROM disputes WHERE booking_id = ? AND status='open'", [$bid]);
    out([
        'status'             => $ep['status'],
        'transactionId'      => $ep['transaction_id'] ?: $ep['payment_ref'],
        'amount'             => (int)$ep['amount'],
        'commission'         => (int)$ep['commission_amt'],
        'providerShare'      => (int)$ep['provider_share'],
        'method'             => $ep['payment_method'],
        'maskedAccount'      => $ep['masked_account'],
        'bankName'           => $ep['bank_name'],
        'accountHolder'      => $ep['account_holder'],
        'paymentRef'         => $ep['payment_ref'],
        'failureReason'      => $ep['failure_reason'],
        'refundReason'       => $ep['refund_reason'],
        'refundRejectedReason' => $ep['refund_rejected_reason'],
        'paidAt'             => $ep['paid_at'] ? (int)$ep['paid_at'] : null,
        'deliveredAt'        => $ep['delivered_at'] ? (int)$ep['delivered_at'] : null,
        'approvedAt'         => $ep['approved_at'] ? (int)$ep['approved_at'] : null,
        'autoApproveAt'      => $ep['auto_approve_at'] ? (int)$ep['auto_approve_at'] : null,
        'releasedAt'         => $ep['released_at'] ? (int)$ep['released_at'] : null,
        'refundRequestedAt'  => $ep['refund_requested_at'] ? (int)$ep['refund_requested_at'] : null,
        'refundedAt'         => $ep['refunded_at'] ? (int)$ep['refunded_at'] : null,
        'receiptNo'          => $ep['receipt_no'] ?? null,
        'receiptAt'          => $ep['receipt_at'] ? (int)$ep['receipt_at'] : null,
        'dispute'            => $dispute ? ['id' => (int)$dispute['id'], 'reason' => $dispute['reason'], 'status' => $dispute['status']] : null,
    ]);
});

/** ── Customer payment & escrow history ──────────────────────────────────── */
route('GET', '/payment/history', function () {
    $u = require_user();
    $rows = rows(
        "SELECT ep.*, b.skill, b.booking_date, p.name AS provider_name, c.name AS customer_name,
                pr.receipt_no, pr.issued_at AS receipt_at
         FROM escrow_payments ep
         JOIN bookings b ON b.id = ep.booking_id
         JOIN users p ON p.id = ep.provider_id
         JOIN users c ON c.id = ep.payer_id
         LEFT JOIN payment_receipts pr ON pr.escrow_id = ep.id AND pr.issued_to = ep.payer_id
         WHERE ep.payer_id = ?
         ORDER BY ep.id DESC LIMIT 100",
        [$u['id']]
    );
    out(['payments' => array_map(fn($ep) => [
        'id'            => (int)$ep['id'],
        'bookingId'     => (int)$ep['booking_id'],
        'transactionId' => $ep['transaction_id'] ?: $ep['payment_ref'] ?: ('PAY-' . $ep['id']),
        'receiptNo'     => $ep['receipt_no'] ?? null,
        'amount'        => (int)$ep['amount'],
        'method'        => $ep['payment_method'],
        'maskedAccount' => $ep['masked_account'],
        'bankName'      => $ep['bank_name'],
        'status'        => $ep['status'],
        'failureReason' => $ep['failure_reason'],
        'refundReason'  => $ep['refund_reason'],
        'skill'         => $ep['skill'],
        'bookingDate'   => $ep['booking_date'],
        'providerName'  => $ep['provider_name'],
        'paidAt'        => $ep['paid_at'] ? (int)$ep['paid_at'] : null,
        'releasedAt'    => $ep['released_at'] ? (int)$ep['released_at'] : null,
        'refundedAt'    => $ep['refunded_at'] ? (int)$ep['refunded_at'] : null,
        'createdAt'     => (int)$ep['created_at'],
    ], $rows)]);
});

/** ── Full branded receipt for a booking ─────────────────────────────────── */
route('GET', '/payment/receipt', function () {
    $u   = require_user();
    $bid = (int)($_GET['bookingId'] ?? 0);
    if (!$bid) fail('bookingId required.', 422);
    $ep = row(
        "SELECT ep.*, b.skill, b.booking_date, b.price, b.urgent, b.total, b.address,
                c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
                p.name AS provider_name, pr.receipt_no, pr.issued_at AS receipt_at
         FROM escrow_payments ep
         JOIN bookings b ON b.id = ep.booking_id
         JOIN users c ON c.id = ep.payer_id
         JOIN users p ON p.id = ep.provider_id
         LEFT JOIN payment_receipts pr ON pr.escrow_id = ep.id
         WHERE ep.booking_id = ?",
        [$bid]
    );
    if (!$ep) fail('Receipt not found.', 404);
    if ($u['role'] !== 'admin' && (int)$ep['payer_id'] !== (int)$u['id'] && (int)$ep['provider_id'] !== (int)$u['id']) {
        fail('Not allowed.', 403);
    }
    out([
        'receiptNo'     => $ep['receipt_no'] ?: ('RCP-' . $ep['id']),
        'transactionId' => $ep['transaction_id'] ?: $ep['payment_ref'] ?: ('PAY-' . $ep['id']),
        'bookingId'     => (int)$ep['booking_id'],
        'service'       => $ep['skill'],
        'bookingDate'   => $ep['booking_date'],
        'address'       => $ep['address'],
        'customerName'  => $ep['customer_name'],
        'customerEmail' => $ep['customer_email'],
        'providerName'  => $ep['provider_name'],
        'basePrice'     => (int)$ep['price'],
        'urgentFee'     => $ep['urgent'] ? ((int)$ep['total'] - (int)$ep['price']) : 0,
        'amount'        => (int)$ep['amount'],
        'method'        => $ep['payment_method'],
        'maskedAccount' => $ep['masked_account'],
        'bankName'      => $ep['bank_name'],
        'status'        => $ep['status'],
        'paidAt'        => $ep['paid_at'] ? (int)$ep['paid_at'] : (int)$ep['created_at'],
        'issuedAt'      => $ep['receipt_at'] ? (int)$ep['receipt_at'] : (int)$ep['created_at'],
        'releasedAt'    => $ep['released_at'] ? (int)$ep['released_at'] : null,
        'refundedAt'    => $ep['refunded_at'] ? (int)$ep['refunded_at'] : null,
    ]);
});

/** ── Deliver order (provider) ────────────────────────────────────────────── */
route('POST', '/payment/deliver', function () {
    $u   = require_user('provider');
    $b   = input();
    $bid = int_in($b, 'bookingId', 1, PHP_INT_MAX, 'Booking');
    $note = str_in($b, 'note', 0, 1000, 'Delivery Note');
    $booking = row('SELECT * FROM bookings WHERE id = ? AND provider_id = ?', [$bid, $u['id']]);
    if (!$booking) fail('Booking not found.', 404);
    if ($booking['status'] !== 'inprogress') fail('This order is not in progress.', 409);
    $ep = row("SELECT * FROM escrow_payments WHERE booking_id = ?", [$bid]);
    if (!$ep || $ep['status'] !== 'in_escrow') fail('Payment not in escrow yet.', 409);

    $now = time();
    tx(function () use ($bid, $note, $now, $u, $booking) {
        q("UPDATE bookings SET status='delivered', delivery_note=?, payment_status='delivered' WHERE id=?", [$note, $bid]);
        q('UPDATE escrow_payments SET status=?, delivered_at=?, auto_approve_at=? WHERE booking_id=?',
          ['delivered', $now, $now + (3 * 86400), $bid]);
        notify_user((int)$booking['customer_id'], '📦 Work Delivered!',
                    $u['name'] . ' has delivered your ' . $booking['skill'] . ' order. Please review and approve to release payment, or raise a dispute. Auto-approval in 3 days.');
    });
    out(['ok' => true, 'autoApproveAt' => $now + (3 * 86400)]);
});

/** ── Approve delivery (customer releases payment) ───────────────────────── */
route('POST', '/payment/approve', function () {
    $u   = require_user('user');
    $bid = int_in(input(), 'bookingId', 1, PHP_INT_MAX, 'Booking');
    $booking = row('SELECT * FROM bookings WHERE id = ? AND customer_id = ?', [$bid, $u['id']]);
    if (!$booking) fail('Booking not found.', 404);
    if ($booking['status'] !== 'delivered') fail('Order has not been delivered yet.', 409);
    $ep = row("SELECT * FROM escrow_payments WHERE booking_id = ?", [$bid]);
    if (!$ep || $ep['status'] !== 'delivered') fail('Payment cannot be approved in its current state.', 409);
    if (row("SELECT id FROM disputes WHERE booking_id = ? AND status='open'", [$bid])) {
        fail('There is an open dispute on this order. Resolve it first.', 409);
    }
    q('UPDATE escrow_payments SET approved_at=? WHERE booking_id=?', [time(), $bid]);
    release_escrow_payment((int)$ep['id'], (int)$u['id'], 'Approved by customer');
    out(['ok' => true, 'status' => 'released']);
});

/** ── Raise dispute ───────────────────────────────────────────────────────── */
route('POST', '/payment/dispute', function () {
    $u   = require_user('user');
    $b   = input();
    $bid = int_in($b, 'bookingId', 1, PHP_INT_MAX, 'Booking');
    $reason = str_in($b, 'reason', 10, 1000, 'Reason');
    $booking = row('SELECT * FROM bookings WHERE id = ? AND customer_id = ?', [$bid, $u['id']]);
    if (!$booking) fail('Booking not found.', 404);
    if (!in_array($booking['status'], ['delivered', 'inprogress'], true)) fail('Cannot dispute this order.', 409);
    if (row("SELECT id FROM disputes WHERE booking_id = ? AND status='open'", [$bid])) {
        fail('A dispute is already open for this order.', 409);
    }
    $ep = row("SELECT * FROM escrow_payments WHERE booking_id = ?", [$bid]);
    if (!$ep || !in_array($ep['status'], ['in_escrow', 'delivered'], true)) fail('No active escrow for this order.', 409);

    $now = time();
    tx(function () use ($bid, $u, $reason, $now, $booking) {
        q_insert('INSERT INTO disputes (booking_id, raised_by, reason, status, created_at) VALUES (?,?,?,?,?)',
                 [$bid, $u['id'], $reason, 'open', $now]);
        q("UPDATE escrow_payments SET status='on_hold', held_at=? WHERE booking_id=?", [$now, $bid]);
        q("UPDATE bookings SET payment_status='on_hold' WHERE id=?", [$bid]);
        $admin = row("SELECT id FROM users WHERE role='admin' AND status='active' LIMIT 1");
        if ($admin) notify_user((int)$admin['id'], '⚠️ New Dispute Filed', 'Order #' . $bid . ': ' . substr($reason, 0, 100));
        notify_user((int)$booking['provider_id'], '⚠️ Dispute Raised', 'The customer raised a dispute on order #' . $bid . '. Admin will review and decide.');
        notify_user((int)$u['id'], 'Dispute Filed', 'Your dispute for order #' . $bid . ' has been submitted. Admin will review within 48 hours.');
    });
    out(['ok' => true]);
});

/** ── Wallet info (provider) ─────────────────────────────────────────────── */
route('GET', '/wallet', function () {
    $u = require_user();
    wallet_ensure((int)$u['id']);
    $w = row('SELECT * FROM wallets WHERE user_id = ?', [$u['id']]);
    $recent = rows('SELECT t.*, b.skill FROM transactions t LEFT JOIN bookings b ON b.id = t.booking_id
                    WHERE t.user_id = ? ORDER BY t.id DESC LIMIT 30', [$u['id']]);
    $escrows = rows(
        "SELECT ep.id, ep.booking_id, ep.amount, ep.provider_share, ep.commission_amt, ep.payment_method,
                ep.transaction_id, ep.status, ep.paid_at, ep.delivered_at, ep.released_at, ep.refunded_at,
                b.skill, b.booking_date, c.name AS customer_name
         FROM escrow_payments ep
         JOIN bookings b ON b.id = ep.booking_id
         JOIN users c ON c.id = ep.payer_id
         WHERE ep.provider_id = ?
         ORDER BY ep.id DESC LIMIT 50",
        [$u['id']]
    );
    out([
        'balance'     => (int)$w['balance'],
        'escrowHold'  => (int)$w['escrow_hold'],
        'totalEarned' => (int)$w['total_earned'],
        'recent'      => array_map(fn($t) => [
            'id'        => (int)$t['id'],
            'bookingId' => $t['booking_id'] ? (int)$t['booking_id'] : null,
            'skill'     => $t['skill'] ?? '',
            'type'      => $t['type'],
            'amount'    => (int)$t['amount'],
            'status'    => $t['status'],
            'method'    => $t['method'],
            'ref'       => $t['reference'],
            'note'      => $t['notes'],
            'date'      => (int)$t['created_at'],
        ], $recent),
        'escrows'     => array_map(fn($ep) => [
            'id'            => (int)$ep['id'],
            'bookingId'     => (int)$ep['booking_id'],
            'transactionId' => $ep['transaction_id'] ?: ('PAY-' . $ep['id']),
            'amount'        => (int)$ep['amount'],
            'providerShare' => (int)$ep['provider_share'],
            'commission'    => (int)$ep['commission_amt'],
            'method'        => $ep['payment_method'],
            'status'        => $ep['status'],
            'skill'         => $ep['skill'],
            'bookingDate'   => $ep['booking_date'],
            'customerName'  => $ep['customer_name'],
            'paidAt'        => $ep['paid_at'] ? (int)$ep['paid_at'] : null,
            'releasedAt'    => $ep['released_at'] ? (int)$ep['released_at'] : null,
        ], $escrows),
    ]);
});

/** ── Request withdrawal ─────────────────────────────────────────────────── */
route('POST', '/wallet/withdraw', function () {
    $u   = require_user('provider');
    $b   = input();
    $method = (string)($b['method'] ?? 'jazzcash');
    if (!in_array($method, ['jazzcash', 'easypaisa', 'bank'], true)) fail('Invalid withdrawal method.', 422);
    $amount      = int_in($b, 'amount', 100, 999999999, 'Amount');
    $accountNo   = strtoupper(preg_replace('/[\s-]+/', '', (string)($b['accountNo'] ?? '')));
    $accountName = preg_replace('/\s+/', ' ', trim((string)($b['accountName'] ?? '')));

    if ($method === 'jazzcash' || $method === 'easypaisa') {
        if (!preg_match('/^03\d{9}$/', $accountNo)) {
            fail('Enter a valid 11-digit Pakistani mobile number starting with 03 (e.g. 03001234567).', 422);
        }
    } else {
        if (str_starts_with($accountNo, 'PK')) {
            if (!preg_match('/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/', $accountNo)) {
                fail('Pakistani IBAN must be 24 alphanumeric characters starting with PK.', 422);
            }
        } elseif (!preg_match('/^\d{8,20}$/', $accountNo)) {
            fail('Enter a valid domestic bank account number (8–20 digits) or 24-character PK IBAN.', 422);
        }
    }
    if (mb_strlen($accountName) < 3 || mb_strlen($accountName) > 80) {
        fail('Account holder name must be 3–80 characters.', 422);
    }

    wallet_ensure((int)$u['id']);
    $w = row('SELECT balance FROM wallets WHERE user_id = ?', [$u['id']]);
    if ((int)$w['balance'] < $amount) fail('Insufficient available balance.', 422);

    $pending = val("SELECT COUNT(*) FROM withdrawals WHERE provider_id = ? AND status='pending'", [$u['id']]);
    if ((int)$pending >= 3) fail('You already have 3 pending withdrawal requests. Please wait for them to process.', 429);

    $maskedNo = strlen($accountNo) > 6 ? (substr($accountNo, 0, 4) . '••••' . substr($accountNo, -4)) : $accountNo;
    $now = time();
    tx(function () use ($u, $amount, $method, $maskedNo, $accountName, $now) {
        q('UPDATE wallets SET balance = balance - ?, updated_at = ? WHERE user_id = ?',
          [$amount, $now, $u['id']]);
        q_insert('INSERT INTO withdrawals (provider_id, amount, method, account_no, account_name, status, created_at)
                  VALUES (?,?,?,?,?,?,?)',
                 [$u['id'], $amount, $method, $maskedNo, $accountName, 'pending', $now]);
        $admin = row("SELECT id FROM users WHERE role='admin' AND status='active' LIMIT 1");
        if ($admin) notify_user((int)$admin['id'], '💸 Withdrawal Request', $u['name'] . ' requested withdrawal of Rs ' . number_format($amount) . ' via ' . strtoupper($method));
    });
    out(['ok' => true, 'newBalance' => (int)$w['balance'] - $amount]);
});

/** ── Withdrawal history (provider) ──────────────────────────────────────── */
route('GET', '/wallet/withdrawals', function () {
    $u = require_user('provider');
    $list = rows('SELECT * FROM withdrawals WHERE provider_id = ? ORDER BY id DESC LIMIT 50', [$u['id']]);
    out(['withdrawals' => array_map(fn($r) => [
        'id'          => (int)$r['id'],
        'amount'      => (int)$r['amount'],
        'method'      => $r['method'],
        'accountNo'   => $r['account_no'],
        'accountName' => $r['account_name'],
        'status'      => $r['status'],
        'ref'         => $r['ref'],
        'note'        => $r['note'],
        'date'        => (int)$r['created_at'],
        'processedAt' => $r['processed_at'] ? (int)$r['processed_at'] : null,
    ], $list)]);
});
