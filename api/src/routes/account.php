<?php
declare(strict_types=1);

route('POST', '/profile/update', function () {
    $u = require_user();
    $name = preg_replace('/\s+/', ' ', str_in(input(), 'name', 4, 30, 'Name'));
    if (!preg_match('/^[A-Za-z ]+$/', $name)) fail('Name must contain only letters and spaces.', 422);
    q('UPDATE users SET name = ? WHERE id = ?', [$name, $u['id']]);
    out(['user' => user_public(me(true))]);
});
route('POST', '/profile/avatar', function () {
    $u = require_user();
    session_limit('upload', 40, 'Too many uploads. Please try again in a while.');
    $path = save_image(str_in(input(), 'image', 20, 6 * 1024 * 1024, 'Image'), 400);
    remember_upload($path);
    q('UPDATE users SET avatar = ? WHERE id = ?', [$path, $u['id']]);
    delete_upload($u['avatar']);
    out(['user' => user_public(me(true))]);
});
route('POST', '/profile/avatar/remove', function () {
    $u = require_user();
    q('UPDATE users SET avatar = ? WHERE id = ?', [default_avatar($u['role']), $u['id']]);
    delete_upload($u['avatar']);
    out(['user' => user_public(me(true))]);
});
route('POST', '/account/mode', function () {
    $u = require_user();
    if (!is_registered_provider($u)) fail('You must be a registered service provider to switch modes.', 403);
    $b = input();
    $mode = strtolower(trim((string)($b['mode'] ?? '')));
    if ($mode !== 'user' && $mode !== 'provider') fail('Invalid mode. Choose user or provider.', 422);
    $_SESSION['active_mode'] = $mode;
    out(['ok' => true, 'mode' => $mode, 'user' => user_public(me(true))]);
});
route('POST', '/upload', function () {
    $u = require_user('provider', 'user');   // customers may upload only while finishing "Become a Service Provider"
    if (!can_onboard($u)) fail('Please complete your personal information first.', 403);
    $img = str_in(input(), 'image', 20, 6 * 1024 * 1024, 'Image');
    session_limit('upload', 40, 'Too many uploads. Please try again in a while.');
    $path = save_image($img, 1600);
    remember_upload($path);
    out(['url' => $path], 201);
});


