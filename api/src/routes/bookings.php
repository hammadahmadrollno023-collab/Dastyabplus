<?php
declare(strict_types=1);

/** Same policy the UI shows: >48h full, 24-48h half, <24h none, past date = courtesy full refund. */
function compute_refund(array $b): array {
    $total = (int)$b['total'];
    $ts = strtotime($b['booking_date'] . ' 09:00:00');
    $hours = $ts === false ? 99999 : ($ts - time()) / 3600;
    if ($hours > 48) return [$total, 0];
    if ($hours > 24) { $r = (int)round($total * 0.5); return [$r, $total - $r]; }
    if ($hours > 0) return [0, $total];
    return [$total, 0];
}

route('POST', '/bookings/create', function () {
    $u = require_user('user');
    if ((int)val('SELECT COUNT(*) FROM bookings WHERE customer_id = ? AND created_at > ?', [$u['id'], time() - 3600]) >= 15) fail('You have sent many booking requests in the last hour. Please wait a little before booking again.', 429);
    $b = input();
    $sid = int_in($b, 'serviceId', 1, PHP_INT_MAX, 'Service');
    $date = str_in($b, 'date', 10, 10, 'Date');
    $d = DateTime::createFromFormat('Y-m-d', $date);
    if (!$d || $d->format('Y-m-d') !== $date) fail('Please choose a valid date.', 422);
    if ($date < date('Y-m-d') || $date > date('Y-m-d', strtotime('+1 year'))) fail('Please choose a date within the next year.', 422);
    $addr = str_in($b, 'address', 5, 500, 'Address');
    $notes = str_in($b, 'notes', 0, 1000, 'Notes');
    $urgent = !empty($b['urgent']) ? 1 : 0;
    $s = row("SELECT * FROM services WHERE id = ? AND status = 'available'", [$sid]);
    if (!$s) fail('This provider is not available.', 404);
    if ((int)$s['owner_id'] === (int)$u['id']) fail('You cannot book your own service.', 422);
    $total = (int)$s['price'] + ($urgent ? (int)cfg('urgent_fee') : 0);
    $id = tx(function () use ($u, $s, $date, $addr, $notes, $urgent, $total) {
        $id = q_insert('INSERT INTO bookings (service_id, customer_id, provider_id, skill, price, total, urgent, booking_date, address, notes, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          [$s['id'], $u['id'], $s['owner_id'], $s['skill'], $s['price'], $total, $urgent, $date, $addr, $notes, 'pending', time()]);
        notify_user((int)$s['owner_id'], '?? New booking request', $u['name'] . ' booked your ' . $s['skill'] . ' for ' . $date . ' (Rs ' . number_format($total) . ').');
        notify_user((int)$u['id'], 'Booking request sent', 'Your request to ' . row('SELECT name FROM users WHERE id = ?', [$s['owner_id']])['name'] . ' for ' . $date . ' was sent. You will be notified when the provider accepts.');
        return $id;
    });
    out(['ok' => true, 'id' => $id], 201);
});

route('POST', '/bookings/advance', function () {
    $u = require_user();
    $id = int_in(input(), 'id', 1, PHP_INT_MAX, 'Booking');
    $b = row('SELECT * FROM bookings WHERE id = ?', [$id]);
    if (!$b) fail('Booking not found.', 404);
    $isProvider = (int)$b['provider_id'] === (int)$u['id'];
    $isCustomer = (int)$b['customer_id'] === (int)$u['id'];
    $isAdmin = $u['role'] === 'admin';
    if (!$isProvider && !$isCustomer && !$isAdmin) fail('Not allowed.', 403);

    if ($b['status'] === 'pending') {
        if (!$isProvider && !$isAdmin) fail('Only the provider can accept a booking.', 403);
        if (q("UPDATE bookings SET status = 'inprogress' WHERE id = ? AND status = 'pending'", [$id])->rowCount() !== 1) fail('Booking already updated.', 409);
        notify_user((int)$b['customer_id'], 'Job started', 'Your provider accepted and started your ' . $b['skill'] . ' job.');
        out(['ok' => true, 'status' => 'inprogress']);
    }
    if ($b['status'] === 'inprogress') {
        // With escrow: provider marks delivered via /payment/deliver; admin can still force-complete
        if (!$isAdmin) fail('Please use "Mark as Delivered" to submit your work for customer approval.', 409);
        // Admin force-complete
        tx(function () use ($b, $id) {
            if (q("UPDATE bookings SET status='completed', payment_status='released', completed_at=? WHERE id=? AND status='inprogress'", [time(), $id])->rowCount() !== 1) fail('Booking already updated.', 409);
            q('UPDATE services SET jobs = jobs + 1 WHERE id = ?', [$b['service_id']]);
            $ep = row('SELECT id FROM escrow_payments WHERE booking_id = ?', [$id]);
            if ($ep) { try { release_escrow_payment((int)$ep['id'], null, 'Force-completed by admin'); } catch (Throwable $e) {} }
        });
        out(['ok' => true, 'status' => 'completed']);
    }
    if ($b['status'] === 'delivered') {
        if (!$isAdmin) fail('Waiting for customer approval.', 409);
        $ep = row('SELECT id FROM escrow_payments WHERE booking_id = ?', [$id]);
        if ($ep) release_escrow_payment((int)$ep['id'], null, 'Force-released by admin');
        out(['ok' => true, 'status' => 'released']);
    }
    fail('This booking can no longer be updated.', 409);
});

route('POST', '/bookings/cancel', function () {
    $u = require_user('user', 'admin');
    $b0 = input();
    $id = int_in($b0, 'id', 1, PHP_INT_MAX, 'Booking');
    $reason = str_in($b0, 'reason', 0, 100, 'Reason');
    $b = row('SELECT * FROM bookings WHERE id = ?', [$id]);
    if (!$b) fail('Booking not found.', 404);
    if ($u['role'] !== 'admin' && (int)$b['customer_id'] !== (int)$u['id']) fail('Not allowed.', 403);
    if (!in_array($b['status'], ['pending', 'inprogress'], true)) fail('This booking cannot be cancelled.', 409);
    [$refund, $forfeit] = compute_refund($b);
    tx(function () use ($b, $id, $reason, $refund, $forfeit) {
        if (q("UPDATE bookings SET status = 'cancelled', cancel_reason = ?, refund_amount = ?, cancelled_at = ? WHERE id = ? AND status IN ('pending','inprogress')", [$reason, $refund, time(), $id])->rowCount() !== 1) fail('Booking already updated.', 409);
        $cust = row('SELECT name FROM users WHERE id = ?', [$b['customer_id']])['name'];
        notify_user((int)$b['provider_id'], 'Booking cancelled', $cust . ' cancelled the booking for ' . $b['booking_date'] . ($forfeit > 0 ? '. Cancellation fee: Rs ' . number_format($forfeit) . '.' : '.'));
        notify_user((int)$b['customer_id'], 'Cancellation confirmed', $forfeit > 0 ? 'A cancellation fee of Rs ' . number_format($forfeit) . ' applies.' : 'You will not be charged for this booking.');
    });
    // Also refund the escrow payment if it exists and is in escrow
    $ep2 = row("SELECT id, status FROM escrow_payments WHERE booking_id = ?", [$id]);
    if ($ep2 && in_array($ep2['status'], ['in_escrow', 'delivered', 'on_hold'], true)) {
        try { refund_escrow_payment((int)$ep2['id'], (int)$u['id'], 'Booking cancelled' . ($reason ? ': '  . $reason : '')); }
        catch (Throwable $re) { error_log('[escrow cancel refund] ' . $re->getMessage()); }
    }
    out(['ok' => true, 'refund' => $refund, 'forfeit' => $forfeit]);
});

/** The provider turns down a request that is still pending (full refund record, customer is told). */
route('POST', '/bookings/decline', function () {
    $u = require_user('provider');
    $b0 = input();
    $id = int_in($b0, 'id', 1, PHP_INT_MAX, 'Booking');
    $reason = str_in($b0, 'reason', 0, 100, 'Reason');
    $b = row('SELECT * FROM bookings WHERE id = ? AND provider_id = ?', [$id, $u['id']]);
    if (!$b) fail('Booking not found.', 404);
    if ($b['status'] !== 'pending') fail('Only a pending request can be declined.', 409);
    tx(function () use ($b, $id, $reason) {
        if (q("UPDATE bookings SET status = 'cancelled', cancel_reason = ?, refund_amount = ?, cancelled_at = ? WHERE id = ? AND status = 'pending'",
              [$reason !== '' ? $reason : 'Declined by provider', (int)$b['total'], time(), $id])->rowCount() !== 1) fail('Booking already updated.', 409);
        notify_user((int)$b['customer_id'], 'Request declined', 'The provider could not take your ' . $b['skill'] . ' booking for ' . $b['booking_date'] . '. You will not be charged. Please pick another provider.');
    });
    out(['ok' => true]);
});



