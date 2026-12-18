<?php
declare(strict_types=1);

/**
 * POST api/match.php — compare ONE live descriptor against every active
 * student and return only the result plus the details needed at the door.
 *
 * Body: { "descriptor": [128 numbers] }
 * Returns: { matched, distance, confidence, student|null,
 *            checkedInToday, checkedOutToday, lastCheckInAt }
 *
 * Rate limited per device token. Face descriptors are never returned.
 */

require_once __DIR__ . '/../lib/bootstrap.php';

ng_boot();
ng_method('POST');

$auth = ng_require_auth(['device', 'admin']);
$config = ng_config();
$pdo = ng_db();
$body = ng_body();

$descriptor = ng_validate_descriptor($body['descriptor'] ?? null);

ng_rate_limit(
    'match:' . ng_token_hash(ng_bearer()),
    (int) $config['match_rate_limit_per_minute'],
    60
);

$match = ng_best_match($pdo, $descriptor, true);
$distance = is_finite($match['distance']) ? round($match['distance'], 4) : 1.0;
$student = $match['student_id'] !== null ? ng_student_payload($pdo, (string) $match['student_id'], true) : null;

$checkedInToday = false;
$checkedOutToday = false;
$lastCheckInAt = null;

if ($student !== null) {
    $stmt = $pdo->prepare(
        'SELECT type, occurred_at FROM checkins
          WHERE student_id = ? AND DATE(occurred_at) = ?
          ORDER BY occurred_at DESC'
    );
    $stmt->execute([$student['id'], date('Y-m-d')]);
    foreach ($stmt->fetchAll() as $row) {
        if ($row['type'] === 'checkin') {
            $checkedInToday = true;
            if ($lastCheckInAt === null) {
                $lastCheckInAt = ng_iso((string) $row['occurred_at']);
            }
        } else {
            $checkedOutToday = true;
        }
    }
}

ng_ok([
    'matched' => $student !== null,
    'distance' => $distance,
    'confidence' => round(ng_confidence((float) $match['distance']), 3),
    'student' => $student,
    'checkedInToday' => $checkedInToday,
    'checkedOutToday' => $checkedOutToday,
    'lastCheckInAt' => $lastCheckInAt,
    'device' => $auth['kind'] === 'device' ? ($auth['device_name'] ?? null) : 'admin',
]);
