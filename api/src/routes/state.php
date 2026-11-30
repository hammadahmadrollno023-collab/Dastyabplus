<?php
declare(strict_types=1);

route('GET', '/session', function () {
    try {
        $u = me();
        if (!$u) val('SELECT 1 FROM users LIMIT 1');   // health check: is the database reachable and installed?
    } catch (PDOException $e) {
        error_log('[dastyabplus] database not ready: ' . $e->getMessage());
        out(['error' => 'Cannot use the database. Check your Supabase/PostgreSQL credentials and run the installer (api/install.php).'] + (cfg('env') === 'local' ? ['debug' => $e->getMessage()] : []), 503);
    }
    out(['user' => $u ? user_public($u) : null, 'csrf' => $_SESSION['csrf']]);
});

/** Everything the single-page UI needs, already filtered for the signed-in role. */
route('GET', '/bootstrap', function () {
    $u = require_user();
    $uid = (int)$u['id'];
    $admin = $u['role'] === 'admin';

    $services = services_payload($uid);
    $people = [$uid => true];
    foreach ($services as $s) $people[(int)$s['_owner_id']] = true;
    foreach ($services as &$s) unset($s['_owner_id']); unset($s);

    // bookings
    $isProv = is_registered_provider($u);
    $where = $admin ? '1=1' : ($isProv ? '(b.provider_id = ? OR b.customer_id = ?)' : 'b.customer_id = ?');
    $bk = rows("SELECT b.*, c.public_id AS cpid, c.name AS cname, p.public_id AS ppid, p.name AS pname,
                       (SELECT COUNT(*) FROM reviews r WHERE r.booking_id = b.id) AS reviewed,
                       ep.status AS ep_status, ep.paid_at, ep.delivered_at, ep.released_at, ep.auto_approve_at
                FROM bookings b JOIN users c ON c.id = b.customer_id JOIN users p ON p.id = b.provider_id
                LEFT JOIN escrow_payments ep ON ep.booking_id = b.id
                WHERE $where ORDER BY b.id DESC LIMIT 500", $admin ? [] : ($isProv ? [$uid, $uid] : [$uid]));
    $bookings = [];
    foreach ($bk as $b) {
        $amt = settled_amounts($b);
        $people[(int)$b['provider_id']] = true;
        if (!$admin) $people[(int)$b['customer_id']] = true;   // admins must not learn about normal users
        $bookings[] = [
            'id' => (int)$b['id'], 'serviceId' => (int)$b['service_id'], 'name' => $b['pname'], 'skill' => $b['skill'],
            'price' => (int)$b['price'], 'total' => (int)$b['total'], 'paid' => $amt['paid'], 'earned' => $amt['earned'], 'urgent' => (bool)$b['urgent'],
            'ownerId' => $b['ppid'], 'userId' => $admin ? '' : $b['cpid'], 'userName' => $admin ? '' : $b['cname'],
            'date' => $b['booking_date'], 'address' => $b['address'], 'notes' => $b['notes'], 'status' => $b['status'],
            'cancelReason' => $b['cancel_reason'], 'refundAmount' => (int)$b['refund_amount'], 'reviewed' => (int)$b['reviewed'] > 0,
            'createdAt' => gmdate('c', (int)$b['created_at']),
            'paymentStatus' => $b['ep_status'] ?? $b['payment_status'] ?? '',
            'autoApproveAt' => isset($b['auto_approve_at']) && $b['auto_approve_at'] ? (int)$b['auto_approve_at'] : null,
            'paidAt'        => isset($b['paid_at'])        && $b['paid_at']        ? (int)$b['paid_at']        : null,
            'deliveredAt'   => isset($b['delivered_at'])   && $b['delivered_at']   ? (int)$b['delivered_at']   : null,
            'releasedAt'    => isset($b['released_at'])    && $b['released_at']    ? (int)$b['released_at']    : null,
        ];
    }

    // notifications
    $notifs = [];
    foreach (rows('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [$uid]) as $n) {
        $notifs[] = ['id' => (int)$n['id'], 'title' => $n['title'], 'message' => $n['message'], 'time' => ago((int)$n['created_at']), 'unread' => !$n['is_read']];
    }

    // chats, keyed exactly like the UI expects: "a@x__b@y" (emails sorted)
    $msgs = array_reverse(rows('SELECT m.*, s.public_id AS se, r.public_id AS re FROM messages m JOIN users s ON s.id = m.sender_id JOIN users r ON r.id = m.receiver_id
                                WHERE m.sender_id = ? OR m.receiver_id = ? ORDER BY m.id DESC LIMIT 2000', [$uid, $uid]));
    $chats = [];
    foreach ($msgs as $m) {
        $pair = [$m['se'], $m['re']]; sort($pair, SORT_STRING);
        $mine = (int)$m['sender_id'] === $uid;
        $people[(int)($mine ? $m['receiver_id'] : $m['sender_id'])] = true;
        $chats[implode('__', $pair)][] = ['me' => $mine, 'text' => $m['body'], 'time' => (int)$m['created_at'] * 1000, 'read' => $mine ? true : (bool)$m['is_read']];
    }

    $favs = array_map('intval', array_column(rows('SELECT service_id FROM favorites WHERE user_id = ?', [$uid]), 'service_id'));

    // directory of people the UI may need to show (names/avatars). Admins get providers (+ their own chat partners), never the customer list.
    if ($admin) $acc = rows("SELECT public_id AS id, name, avatar, role FROM users WHERE role = 'provider' OR id IN (" . implode(',', array_fill(0, count($people), '?')) . ') ORDER BY id', array_keys($people));
    else {
        $ids = array_keys($people);
        $acc = rows('SELECT public_id AS id, name, avatar, role FROM users WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')', $ids);
    }

    $payload = ['user' => user_public($u), 'services' => $services, 'bookings' => $bookings, 'notifications' => $notifs,
         'chats' => (object)$chats, 'favorites' => $favs, 'accounts' => $acc,
         // tells the UI whether Section A (personal information) is done; it never carries the details themselves
         'onboarding' => $admin ? null : ['complete' => profile_complete(provider_profile($uid))]];
    // The page polls this every 12 s: when nothing changed, answer 304 with no body instead of re-sending every gig and review.
    $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    $etag = '"' . md5($json) . '"';
    header('ETag: ' . $etag);
    if (($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) { http_response_code(304); exit; }
    out($payload);
});

