<?php
declare(strict_types=1);
/**
 * Removes the demo accounts that older versions of DastyabPlus created (the seeded @dastyab.pk users and the fake
 * Google / Facebook "demo" accounts) together with everything attached to them: gigs, bookings, reviews, messages,
 * notifications, favourites and provider details. Command line only.
 *
 *   php api/tools/remove-demo-data.php          shows what WOULD be deleted (nothing is changed)
 *   php api/tools/remove-demo-data.php --yes    deletes it
 *   php api/tools/remove-demo-data.php --email=someone@example.com --yes    also delete one extra account by e-mail
 *
 * Real accounts are never touched: only the exact e-mail addresses below (plus any --email you pass) are matched.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
define('ROOT_DIR', dirname(__DIR__, 2));
require __DIR__ . '/../src/core.php';

$demo = ['admin@dastyab.pk', 'user@dastyab.pk', 'ahmed@dastyab.pk', 'bilal@dastyab.pk', 'fatima@dastyab.pk', 'hassan@dastyab.pk', 'ayesha@dastyab.pk',
         'usman@dastyab.pk', 'kamran@dastyab.pk', 'demo@gmail.com', 'sara.ali@gmail.com', 'hassan.dev@gmail.com', 'ayesha.g@gmail.com',
         'bilal.hussain@facebook.com', 'ayesha.malik@facebook.com', 'usman.fb@facebook.com'];
foreach ($argv as $a) if (str_starts_with($a, '--email=')) $demo[] = strtolower(trim(substr($a, 8)));
$yes = in_array('--yes', $argv, true);

$marks = implode(',', array_fill(0, count($demo), '?'));
$users = rows("SELECT id, email, name, role FROM users WHERE LOWER(email) IN ($marks) ORDER BY id", $demo);
if (!$users) { echo "No demo accounts found. Nothing to do.\n"; exit(0); }

echo ($yes ? "Deleting" : "Would delete") . " " . count($users) . " account(s):\n";
foreach ($users as $u) printf("  #%-4d %-32s %-9s %s\n", $u['id'], $u['email'], $u['role'], $u['name']);
if (!$yes) { echo "\nNothing was changed. Run again with --yes to delete them.\n"; exit(0); }

$ids = array_map(fn ($u) => (int)$u['id'], $users);
$in = implode(',', array_fill(0, count($ids), '?'));
$has = function (string $table): bool {
    try { db()->query("SELECT 1 FROM $table LIMIT 1"); return true; } catch (Throwable $e) { return false; }
};
$files = [];
if ($has('provider_profiles')) foreach (rows("SELECT cnic_front, cnic_back FROM provider_profiles WHERE user_id IN ($in)", $ids) as $r) { $files[] = $r['cnic_front']; $files[] = $r['cnic_back']; }

tx(function () use ($ids, $in, $has) {
    // bookings reference users and gigs without cascading, so they (and their reviews) go first
    $bk = array_column(rows("SELECT id FROM bookings WHERE customer_id IN ($in) OR provider_id IN ($in)", array_merge($ids, $ids)), 'id');
    if ($bk) {
        $bin = implode(',', array_fill(0, count($bk), '?'));
        q("DELETE FROM reviews WHERE booking_id IN ($bin)", $bk);
        q("DELETE FROM bookings WHERE id IN ($bin)", $bk);
    }
    q("DELETE FROM reviews WHERE user_id IN ($in)", $ids);
    q("DELETE FROM reviews WHERE service_id IN (SELECT id FROM services WHERE owner_id IN ($in))", $ids);
    foreach (['messages' => ['sender_id', 'receiver_id'], 'notifications' => ['user_id'], 'favorites' => ['user_id'], 'password_resets' => ['user_id']] as $t => $cols) {
        if (!$has($t)) continue;
        foreach ($cols as $c) q("DELETE FROM $t WHERE $c IN ($in)", $ids);
    }
    q("DELETE FROM favorites WHERE service_id IN (SELECT id FROM services WHERE owner_id IN ($in))", $ids);
    if ($has('provider_profiles')) q("DELETE FROM provider_profiles WHERE user_id IN ($in)", $ids);
    q("DELETE FROM services WHERE owner_id IN ($in)", $ids);
    q("DELETE FROM users WHERE id IN ($in)", $ids);
});
foreach ($files as $f) if (is_string($f) && is_cnic_file($f)) delete_cnic_file($f);
echo "\nDone. " . count($ids) . " demo account(s) and their data were removed.\n";
