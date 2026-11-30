<?php
declare(strict_types=1);
/**
 * "Become a Service Provider" - Section A (personal information) + who may see it.
 *   - A customer ("user") or provider can read/save ONLY their own record.
 *   - Admins can read every PROVIDER's record (view only: there is no admin write route).
 *   - Nobody else ever receives a provider's mobile numbers, CNIC or CNIC photos.
 */

route('GET', '/provider/profile', function () {
    $u = require_user('user', 'provider');
    $p = provider_profile((int)$u['id']);
    out(['profile' => profile_public($p), 'defaults' => ['fullName' => $u['name'], 'mobile' => $u['phone']], 'myId' => $u['public_id']]);
});

route('POST', '/provider/profile', function () {
    $u = require_user('user', 'provider');
    $uid = (int)$u['id'];
    $b = input();
    $old = provider_profile($uid);
    $str = fn (string $k): string => is_string($b[$k] ?? null) ? trim($b[$k]) : '';

    $full = preg_replace('/\s+/', ' ', $str('fullName'));
    $mobile = $str('mobile'); $mobile2 = $str('mobile2');
    $cnic = $str('cnic');
    $note = $str('experienceNote');
    $yearsRaw = $b['experienceYears'] ?? null;
    $years = (is_int($yearsRaw) || (is_string($yearsRaw) && ctype_digit($yearsRaw))) ? (int)$yearsRaw : null;

    $e = [];
    if ($full === '') $e['fullName'] = 'Full name is required.';
    elseif (!preg_match('/^[A-Za-z]+( [A-Za-z]+)*$/', $full)) $e['fullName'] = 'Full name can contain only letters and single spaces.';
    elseif (strlen($full) < 4 || strlen($full) > 60) $e['fullName'] = 'Full name must be 4 to 60 characters.';

    if ($mobile === '') $e['mobile'] = 'Primary mobile number is required.';
    elseif (!preg_match('/^\d{11}$/', $mobile)) $e['mobile'] = 'Mobile number must be exactly 11 digits (e.g. 03001234567).';

    if ($mobile2 !== '') {
        if (!preg_match('/^\d{11}$/', $mobile2)) $e['mobile2'] = 'Secondary mobile number must be exactly 11 digits.';
        elseif ($mobile2 === $mobile) $e['mobile2'] = 'Secondary number must be different from the primary number.';
    }

    if ($cnic === '') $e['cnic'] = 'CNIC is required.';
    elseif (!preg_match('/^\d{5}-\d{7}-\d$/', $cnic)) $e['cnic'] = 'CNIC must be 13 digits in the format 35202-1234567-1.';

    if ($years === null || $years < 0 || $years > 60) $e['experienceYears'] = 'Please select your years of experience.';
    if (mb_strlen($note) > 500) $e['experienceNote'] = 'Experience details must be 500 characters or fewer.';

    // Photos: a new data-URL replaces the old one; leaving it out keeps the existing photo (which must exist).
    $img = ['cnicFront' => 'cnic_front', 'cnicBack' => 'cnic_back'];
    foreach ($img as $field => $col) {
        $has = is_cnic_file($old[$col] ?? '');
        $sent = isset($b[$field]) && is_string($b[$field]) && $b[$field] !== '';
        if (!$sent && !$has) $e[$field] = ($field === 'cnicFront' ? 'CNIC front' : 'CNIC back') . ' picture is required.';
        elseif ($sent && !preg_match('~^data:image/(jpeg|png|webp);base64,~', $b[$field])) $e[$field] = 'Please choose an image (JPG, PNG or WebP).';
    }
    if ($e) fail(reset($e), 422, $e);

    if ($cnic !== ($old['cnic'] ?? null) && row('SELECT id FROM provider_profiles WHERE cnic = ? AND user_id <> ?', [$cnic, $uid]))
        fail('This CNIC is already registered.', 409, ['cnic' => 'This CNIC is already registered.']);

    $saved = [];   // files written by this request (removed again if anything fails)
    try {
        $files = [];
        foreach ($img as $field => $col) {
            if (!empty($b[$field])) {
                try { $files[$col] = store_image($b[$field], 1600, cnic_dir()); }
                catch (HttpError $he) { throw new HttpError($he->getMessage(), $he->status, [$field => $he->getMessage()]); }
                $saved[] = $files[$col];
            } else $files[$col] = $old[$col];
        }
        $now = time();
        tx(function () use ($uid, $old, $full, $mobile, $mobile2, $cnic, $years, $note, $files, $now) {
            if ($old) {
                q('UPDATE provider_profiles SET full_name=?, mobile=?, mobile2=?, cnic=?, cnic_front=?, cnic_back=?, experience_years=?, experience_note=?, updated_at=? WHERE user_id=?',
                  [$full, $mobile, $mobile2 !== '' ? $mobile2 : null, $cnic, $files['cnic_front'], $files['cnic_back'], $years, $note, $now, $uid]);
            } else {
                q('INSERT INTO provider_profiles (user_id, full_name, mobile, mobile2, cnic, cnic_front, cnic_back, experience_years, experience_note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                  [$uid, $full, $mobile, $mobile2 !== '' ? $mobile2 : null, $cnic, $files['cnic_front'], $files['cnic_back'], $years, $note, $now, $now]);
            }
            q('UPDATE users SET phone = ? WHERE id = ?', [$mobile, $uid]);
        });
    } catch (PDOException $ex) {
        foreach ($saved as $f) delete_cnic_file($f);
        if (in_array((string)$ex->getCode(), ['23505', '23000'], true)) fail('This CNIC is already registered.', 409, ['cnic' => 'This CNIC is already registered.']);
        throw $ex;
    } catch (Throwable $ex) { foreach ($saved as $f) delete_cnic_file($f); throw $ex; }

    if ($old) foreach (['cnic_front', 'cnic_back'] as $col) if ($files[$col] !== $old[$col]) delete_cnic_file($old[$col]);   // replaced photos are no longer needed
    $p = provider_profile($uid);
    out(['ok' => true, 'profile' => profile_public($p), 'user' => user_public(me(true))]);
});

/** Streams a CNIC photo. Only the owner and admins may open it; anyone else gets 403. */
route('GET', '/provider/cnic', function () {
    $viewer = require_user('user', 'provider', 'admin');
    $pid = is_string($_GET['pid'] ?? null) ? $_GET['pid'] : '';
    $side = ($_GET['side'] ?? '') === 'back' ? 'cnic_back' : (($_GET['side'] ?? '') === 'front' ? 'cnic_front' : '');
    if ($side === '' || !preg_match('/^[a-f0-9]{16}$/', $pid)) fail('Not found.', 404);
    $t = row('SELECT u.id, u.role, p.cnic_front, p.cnic_back FROM users u JOIN provider_profiles p ON p.user_id = u.id WHERE u.public_id = ?', [$pid]);
    if (!$t) fail('Not found.', 404);
    $mine = (int)$t['id'] === (int)$viewer['id'];
    if (!$mine && !($viewer['role'] === 'admin' && $t['role'] === 'provider')) fail('You are not allowed to do this.', 403);
    $file = $t[$side];
    if (!is_cnic_file($file) || !is_file(cnic_dir() . '/' . $file)) fail('Not found.', 404);
    header('Content-Type: image/jpeg');
    header('Content-Length: ' . filesize(cnic_dir() . '/' . $file));
    header('Cache-Control: private, no-store');
    header('Content-Disposition: inline; filename="cnic.jpg"');
    readfile(cnic_dir() . '/' . $file);
    exit;
});

/** Admin: every PROVIDER's personal details, read-only. Customers' data is never included. */
route('GET', '/admin/providers', function () {
    require_user('admin');
    $list = [];
    foreach (rows("SELECT u.public_id, u.name, u.avatar, u.created_at AS joined, p.full_name, p.mobile, p.mobile2, p.cnic, p.cnic_front, p.cnic_back,
                          p.experience_years, p.experience_note, p.updated_at, s.skill, s.city, s.status AS gig_status, u.status AS acct_status
                   FROM users u LEFT JOIN provider_profiles p ON p.user_id = u.id LEFT JOIN services s ON s.owner_id = u.id
                   WHERE u.role = 'provider' ORDER BY u.id DESC") as $r) {
        $list[] = ['id' => $r['public_id'], 'username' => $r['name'], 'avatar' => $r['avatar'], 'fullName' => $r['full_name'] ?? '', 'mobile' => $r['mobile'] ?? '',
                   'mobile2' => $r['mobile2'] ?? '', 'cnic' => $r['cnic'] ?? '', 'hasFront' => is_cnic_file($r['cnic_front'] ?? ''), 'hasBack' => is_cnic_file($r['cnic_back'] ?? ''),
                   'experienceYears' => ($r['experience_years'] ?? null) === null ? null : (int)$r['experience_years'], 'experienceNote' => $r['experience_note'] ?? '',
                   'skill' => $r['skill'] ?? '', 'city' => $r['city'] ?? '', 'suspended' => $r['acct_status'] !== 'active', 'gigStatus' => $r['gig_status'] ?? '', 'joinedAt' => gmdate('c', (int)$r['joined']), 'updatedAt' => (int)($r['updated_at'] ?? 0)];
    }
    out(['providers' => $list]);
});

/** Admin moderation: suspend a provider (account disabled, gig hidden, signed out) or restore them. */
route('POST', '/admin/provider/status', function () {
    require_user('admin');
    $b = input();
    $pid = str_in($b, 'id', 16, 16, 'Provider');
    $suspend = !empty($b['suspend']);
    $t = row("SELECT id FROM users WHERE public_id = ? AND role = 'provider'", [$pid]);
    if (!$t) fail('Provider not found.', 404);
    tx(function () use ($t, $suspend) {
        q('UPDATE users SET status = ? WHERE id = ?', [$suspend ? 'disabled' : 'active', $t['id']]);
        if ($suspend) q("UPDATE services SET status = 'suspended' WHERE owner_id = ?", [$t['id']]);
        else q("UPDATE services SET status = 'available' WHERE owner_id = ? AND status = 'suspended'", [$t['id']]);
    });
    out(['ok' => true, 'suspended' => $suspend]);
});


