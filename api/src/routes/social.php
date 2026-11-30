<?php
declare(strict_types=1);

route('POST', '/notifications/read', function () {
    $u = require_user();
    $b = input();
    if (!empty($b['all'])) q('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [$u['id']]);
    else q('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [int_in($b, 'id', 1, PHP_INT_MAX, 'Notification'), $u['id']]);
    out(['ok' => true]);
});
route('POST', '/notifications/clear', function () {
    $u = require_user();
    q('DELETE FROM notifications WHERE user_id = ?', [$u['id']]);
    out(['ok' => true]);
});

route('POST', '/chat/send', function () {
    $u = require_user();
    $b = input();
    $to = str_in($b, 'to', 8, 32, 'Recipient');
    $text = str_in($b, 'text', 1, 1000, 'Message');
    $r = row('SELECT id FROM users WHERE public_id = ? AND status = ?', [$to, 'active']);
    if (!$r) fail('Recipient not found.', 404);
    if ((int)$r['id'] === (int)$u['id']) fail("You can't message yourself.", 422);
    if ((int)val('SELECT COUNT(*) FROM messages WHERE sender_id = ? AND created_at > ?', [$u['id'], time() - 60]) >= 30) fail('You are sending messages too fast.', 429);
    q('INSERT INTO messages (sender_id, receiver_id, body, is_read, created_at) VALUES (?,?,?,0,?)', [$u['id'], $r['id'], $text, time()]);
    out(['ok' => true], 201);
});
route('POST', '/chat/read', function () {
    $u = require_user();
    $with = str_in(input(), 'with', 8, 32, 'User');
    $o = row('SELECT id FROM users WHERE public_id = ?', [$with]);
    if ($o) q('UPDATE messages SET is_read = 1 WHERE receiver_id = ? AND sender_id = ?', [$u['id'], $o['id']]);
    out(['ok' => true]);
});


