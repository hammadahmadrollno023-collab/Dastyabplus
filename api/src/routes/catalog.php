<?php
declare(strict_types=1);

function services_payload(int $viewerId): array {
    $rows = rows('SELECT s.*, u.public_id AS owner_pid, u.name AS owner_name FROM services s JOIN users u ON u.id = s.owner_id
                  WHERE s.status = ? OR s.owner_id = ? ORDER BY s.id', ['available', $viewerId]);
    $revs = [];
    foreach (rows('SELECT * FROM reviews ORDER BY created_at DESC, id DESC LIMIT 1500') as $r) {
        $revs[(int)$r['service_id']][] = ['name' => $r['reviewer_name'], 'avatar' => $r['reviewer_avatar'], 'stars' => (int)$r['stars'], 'date' => ago((int)$r['created_at']), 'text' => $r['body']];
    }
    $out = [];
    foreach ($rows as $s) {
        $id = (int)$s['id'];
        $out[] = ['id' => $id, '_owner_id' => (int)$s['owner_id'], 'ownerId' => $s['owner_pid'], 'name' => $s['owner_name'], 'skill' => $s['skill'],
                  'price' => (int)$s['price'], 'rating' => round((float)$s['rating'], 1), 'city' => $s['city'], 'status' => $s['status'],
                  'img' => $s['img'], 'jobs' => (int)$s['jobs'], 'reviewCount' => (int)$s['review_count'], 'sellerLevel' => $s['seller_level'], 'title' => $s['title'],
                  'thumbnail' => $s['thumbnail'], 'description' => $s['description'], 'reviews' => array_slice($revs[$id] ?? [], 0, 20)];
    }
    return $out;
}

/** A picture may be used if it is one the owner already has, or one THIS session just uploaded (never somebody else's file). */
function media_ok(string $v, string ...$allowedExisting): bool {
    return in_array($v, $allowedExisting, true) || (is_upload_path($v) && is_file(ROOT_DIR . '/' . $v) && owns_upload($v));
}

route('POST', '/services/save', function () {
    $u = require_user('provider', 'user');
    if (!can_onboard($u)) fail('Please complete your personal information first (Become a Service Provider).', 403);
    $b = input();
    $skill = str_in($b, 'skill', 2, 100, 'Service category');
    $city = str_in($b, 'city', 2, 80, 'City');
    $title = str_in($b, 'title', 3, 160, 'Title');
    $desc = str_in($b, 'description', 10, 3000, 'Description');
    $price = int_in($b, 'price', 100, 1000000, 'Price');
    $thumb = str_in($b, 'thumbnail', 1, 255, 'Cover photo');
    $img = str_in($b, 'img', 1, 255, 'Profile photo');
    $old = row('SELECT * FROM services WHERE owner_id = ?', [$u['id']]);
    // The title is printed on the shop signboard: 5-22 characters. A longer title that already exists may stay unchanged until its owner edits it.
    $titleLen = mb_strlen($title);
    if ($titleLen < 5 || ($titleLen > 22 && !($old && $old['title'] === $title))) fail('The gig title must be 5 to 22 characters.', 422);
    if (!media_ok($thumb, $old['thumbnail'] ?? '')) fail('Please upload the cover photo again.', 422);
    if (!media_ok($img, $old['img'] ?? '', $u['avatar'])) fail('Please upload the profile photo again.', 422);
    $now = time();
    if ($old) {
        q('UPDATE services SET skill=?, city=?, title=?, description=?, thumbnail=?, img=?, price=?, updated_at=? WHERE id=?', [$skill, $city, $title, $desc, $thumb, $img, $price, $now, $old['id']]);
        if ($old['thumbnail'] !== $thumb) delete_upload($old['thumbnail']);
        if ($old['img'] !== $img) delete_upload($old['img']);
        out(['ok' => true, 'created' => false, 'id' => (int)$old['id']]);
    }
    // Section B done: publish the gig and, for a customer who completed Section A, switch the role to provider in the same transaction.
    $promote = $u['role'] === 'user';
    try {
        $id = tx(function () use ($u, $skill, $city, $title, $desc, $thumb, $img, $price, $now, $promote) {
            $sid = q_insert('INSERT INTO services (owner_id, skill, city, title, description, thumbnail, img, price, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
              [$u['id'], $skill, $city, $title, $desc, $thumb, $img, $price, 'available', $now, $now]);
            q('UPDATE users SET city = ? WHERE id = ?', [$city, $u['id']]);
            if ($promote) q("UPDATE users SET role = 'provider' WHERE id = ? AND role = 'user'", [$u['id']]);
            return $sid;
        });
    } catch (PDOException $ex) {
        if (in_array((string)$ex->getCode(), ['23505', '23000'], true)) fail('You already have a gig.', 409);
        throw $ex;
    }
    notify_user((int)$u['id'], $promote ? 'You are now a Service Provider 🎉' : 'Gig published', $promote ? 'Your gig "' . $title . '" is live. Customers can book you now.' : 'Your gig "' . $title . '" is now live.');
    if ($promote) {
        $_SESSION['active_mode'] = 'provider';
        foreach (rows("SELECT id FROM users WHERE role = 'admin'") as $a) notify_user((int)$a['id'], 'New provider', $u['name'] . ' became a service provider.');
    }
    out(['ok' => true, 'created' => true, 'id' => $id, 'roleChanged' => $promote, 'user' => user_public(me(true))], 201);
});

route('POST', '/services/review', function () {
    $u = require_user('user');
    $b = input();
    $sid = int_in($b, 'serviceId', 1, PHP_INT_MAX, 'Service');
    $stars = int_in($b, 'stars', 1, 5, 'Rating');
    $text = str_in($b, 'text', 0, 1000, 'Review');
    $s = row('SELECT * FROM services WHERE id = ?', [$sid]);
    if (!$s) fail('Provider not found.', 404);
    $bk = row("SELECT b.id FROM bookings b WHERE b.customer_id = ? AND b.service_id = ? AND b.status = 'completed'
               AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id) ORDER BY b.id DESC LIMIT 1", [$u['id'], $sid]);
    if (!$bk) fail('You can review a provider after a completed booking (one review per booking).', 403);
    tx(function () use ($u, $s, $bk, $stars, $text) {
        q('INSERT INTO reviews (booking_id, service_id, user_id, reviewer_name, reviewer_avatar, stars, body, created_at) VALUES (?,?,?,?,?,?,?,?)',
          [$bk['id'], $s['id'], $u['id'], $u['name'], $u['avatar'], $stars, $text !== '' ? $text : 'Great service!', time()]);
        $agg = row('SELECT AVG(stars) AS a, COUNT(*) AS n FROM reviews WHERE service_id = ?', [$s['id']]);   // exact average, no rounding drift
        q('UPDATE services SET rating = ?, review_count = ? WHERE id = ?', [round((float)$agg['a'], 1), (int)$agg['n'], $s['id']]);
        notify_user((int)$s['owner_id'], 'New review ⭐', $u['name'] . ' rated you ' . $stars . '★');
    });
    out(['ok' => true]);
});

route('POST', '/favorites/toggle', function () {
    $u = require_user('user');
    $sid = int_in(input(), 'serviceId', 1, PHP_INT_MAX, 'Service');
    if (!row('SELECT id FROM services WHERE id = ?', [$sid])) fail('Provider not found.', 404);
    if (q('DELETE FROM favorites WHERE user_id = ? AND service_id = ?', [$u['id'], $sid])->rowCount() === 0) {
        q('INSERT INTO favorites (user_id, service_id) VALUES (?,?)', [$u['id'], $sid]);
    }
    out(['favorites' => array_map('intval', array_column(rows('SELECT service_id FROM favorites WHERE user_id = ?', [$u['id']]), 'service_id'))]);
});

/** Public, read-only teaser for the landing page: the top-rated available gigs. No account, contact or booking data is exposed;
 *  everything else (full browse, booking, chat ...) still requires a signed-in user. */
route('GET', '/public/popular', function () {
    $rows = rows('SELECT s.id, s.skill, s.price, s.rating, s.city, s.img, s.jobs, s.review_count, s.title, s.thumbnail, u.name AS owner_name
                  FROM services s JOIN users u ON u.id = s.owner_id
                  WHERE s.status = ? ORDER BY s.rating DESC, s.jobs DESC, s.id DESC LIMIT 8', ['available']);
    $out = [];
    foreach ($rows as $s) {
        $out[] = ['id' => (int)$s['id'], 'name' => $s['owner_name'], 'skill' => $s['skill'], 'price' => (int)$s['price'], 'rating' => round((float)$s['rating'], 1),
                  'city' => $s['city'], 'img' => $s['img'], 'jobs' => (int)$s['jobs'], 'reviewCount' => (int)$s['review_count'], 'title' => $s['title'], 'thumbnail' => $s['thumbnail']];
    }
    out(['services' => $out, 'total' => (int)val('SELECT COUNT(*) FROM services WHERE status = ?', ['available'])]);
});

/** A provider can hide their gig from customers (holiday, busy) and show it again. Admin-suspended gigs cannot be re-opened by the owner. */
route('POST', '/services/status', function () {
    $u = require_user('provider');
    $want = str_in(input(), 'status', 3, 12, 'Status');
    if (!in_array($want, ['available', 'paused'], true)) fail('Invalid status.', 422);
    $s = row('SELECT id, status FROM services WHERE owner_id = ?', [$u['id']]);
    if (!$s) fail('You do not have a gig yet.', 404);
    if ($s['status'] === 'suspended') fail('Your gig was suspended by the DastyabPlus team. Please contact support.', 403);
    q('UPDATE services SET status = ? WHERE id = ?', [$want, $s['id']]);
    out(['ok' => true, 'status' => $want]);
});


