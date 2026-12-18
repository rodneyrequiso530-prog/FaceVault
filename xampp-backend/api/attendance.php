<?php
declare(strict_types=1);

/**
 * api/attendance.php — save one check-in or check-out.
 *
 * POST body: { studentId, type: "checkin"|"checkout", device, photo,
 *              pickedUpBy, notOnList }
 *   -> { duplicate: false, record: {...} } or { duplicate: true, record: null }
 *
 * POST body: { action: "update", recordId, pickedUpBy }
 *   -> sets who picked the child up on an existing check-out.
 *
 * DELETE ?id=N — removes a saved check-out (used when the adult turns out not
 *   to be on the pickup list, so the check-out is undone).
 *
 * Rules enforced here (in the database, not the browser):
 *   - the same child cannot be checked in twice within 10 minutes;
 *   - a child must be checked in today before they can be checked out;
 *   - a child cannot be checked out twice in one day.
 */

require_once __DIR__ . '/../lib/bootstrap.php';

ng_boot();

$auth = ng_require_auth(['device', 'admin']);
$config = ng_config();
$pdo = ng_db();
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

/* ---------------- undo a check-out ---------------- */

if ($method === 'DELETE') {
    $recordId = (int) ($_GET['id'] ?? 0);
    if ($recordId <= 0) {
        ng_error(422, 'invalid_record', 'A record id is required.');
    }
    $pdo->prepare("DELETE FROM checkins WHERE id = ? AND type = 'checkout'")->execute([$recordId]);
    ng_ok(['deleted' => $recordId]);
}

if ($method !== 'POST') {
    ng_error(405, 'method_not_allowed', 'Use POST or DELETE for this endpoint.');
}

$body = ng_body();

/* ---------------- set who picked the child up ---------------- */

if (($body['action'] ?? '') === 'update') {
    $recordId = (int) ($body['recordId'] ?? 0);
    if ($recordId <= 0) {
        ng_error(422, 'invalid_record', 'A record id is required.');
    }
    $pickedUpBy = trim((string) ($body['pickedUpBy'] ?? ''));
    $pickedUpBy = $pickedUpBy === '' ? null : mb_substr($pickedUpBy, 0, 120);
    $pdo->prepare('UPDATE checkins SET picked_up_by = ? WHERE id = ?')
        ->execute([$pickedUpBy, $recordId]);
    ng_ok(['updated' => $recordId, 'pickedUpBy' => $pickedUpBy]);
}

/* ---------------- save a check-in / check-out ---------------- */

$studentId = trim((string) ($body['studentId'] ?? ''));
$type = (string) ($body['type'] ?? '');

if ($studentId === '') {
    ng_error(422, 'invalid_student', 'A student id is required.');
}
if (!in_array($type, ['checkin', 'checkout'], true)) {
    ng_error(422, 'invalid_type', 'Type must be "checkin" or "checkout".');
}

$photo = (string) ($body['photo'] ?? '');
if (strlen($photo) > (int) $config['max_photo_bytes']) {
    ng_error(413, 'photo_too_large', 'The check-in photo is too large.');
}

$deviceName = mb_substr(
    trim((string) ($body['device'] ?? ($auth['device_name'] ?? 'unknown'))),
    0,
    120
);
$pickedUpBy = trim((string) ($body['pickedUpBy'] ?? ''));
$pickedUpBy = $pickedUpBy === '' ? null : mb_substr($pickedUpBy, 0, 120);
$notOnList = !empty($body['notOnList']);

$stmt = $pdo->prepare('SELECT id FROM students WHERE id = ? LIMIT 1');
$stmt->execute([$studentId]);
if ($stmt->fetch() === false) {
    ng_error(404, 'student_not_found', 'That student is not registered.');
}

$now = time();
$today = date('Y-m-d');

if ($type === 'checkin') {
    $stmt = $pdo->prepare(
        "SELECT id, occurred_at FROM checkins
          WHERE student_id = ? AND type = 'checkin'
          ORDER BY occurred_at DESC LIMIT 1"
    );
    $stmt->execute([$studentId]);
    $last = $stmt->fetch();
    if (is_array($last)) {
        $lastTs = strtotime((string) $last['occurred_at']);
        if ($lastTs !== false && $now - $lastTs < 600) {
            ng_ok([
                'duplicate' => true,
                'record' => null,
                'lastCheckInAt' => ng_iso((string) $last['occurred_at']),
            ]);
        }
    }
} else {
    $stmt = $pdo->prepare(
        "SELECT id FROM checkins
          WHERE student_id = ? AND type = 'checkin' AND DATE(occurred_at) = ?
          LIMIT 1"
    );
    $stmt->execute([$studentId, $today]);
    if ($stmt->fetch() === false) {
        ng_error(409, 'not_checked_in', 'This child has not been checked in today.');
    }

    $stmt = $pdo->prepare(
        "SELECT id, occurred_at FROM checkins
          WHERE student_id = ? AND type = 'checkout' AND DATE(occurred_at) = ?
          ORDER BY occurred_at DESC LIMIT 1"
    );
    $stmt->execute([$studentId, $today]);
    $lastOut = $stmt->fetch();
    if (is_array($lastOut)) {
        ng_ok([
            'duplicate' => true,
            'record' => null,
            'lastCheckOutAt' => ng_iso((string) $lastOut['occurred_at']),
        ]);
    }
}

$occurredAt = date('Y-m-d H:i:s');
$pdo->prepare(
    'INSERT INTO checkins (student_id, type, occurred_at, device, picked_up_by, not_on_list, photo)
     VALUES (?, ?, ?, ?, ?, ?, ?)'
)->execute([$studentId, $type, $occurredAt, $deviceName, $pickedUpBy, $notOnList ? 1 : 0, $photo]);

ng_ok([
    'duplicate' => false,
    'record' => [
        'id' => (int) $pdo->lastInsertId(),
        'studentId' => $studentId,
        'type' => $type,
        'timestamp' => ng_iso($occurredAt),
        'device' => $deviceName,
        'pickedUpBy' => $pickedUpBy,
        'notOnList' => $notOnList,
    ],
]);
