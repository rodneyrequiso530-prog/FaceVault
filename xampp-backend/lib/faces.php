<?php
declare(strict_types=1);

/**
 * Face matching — a PHP port of the app's findStudentMatch().
 *
 * Same Euclidean distance over the 128-number descriptor and the same 0.55
 * threshold, so a face that matched in the browser matches here too.
 *
 * Descriptors are only ever read on the server; no endpoint returns them.
 */

const NG_MATCH_THRESHOLD = 0.55;

/** Validate a descriptor: exactly 128 finite numbers. */
function ng_validate_descriptor(mixed $value): array
{
    if (!is_array($value) || count($value) !== 128) {
        ng_error(422, 'invalid_descriptor', 'A face descriptor must be exactly 128 finite numbers.');
    }

    $out = [];
    foreach ($value as $item) {
        if (!is_int($item) && !is_float($item)) {
            ng_error(422, 'invalid_descriptor', 'A face descriptor must be exactly 128 finite numbers.');
        }
        $number = (float) $item;
        if (!is_finite($number)) {
            ng_error(422, 'invalid_descriptor', 'A face descriptor must be exactly 128 finite numbers.');
        }
        $out[] = $number;
    }

    return $out;
}

/** Euclidean distance between two descriptors. */
function ng_distance(array $a, array $b): float
{
    $sum = 0.0;
    $length = min(count($a), count($b));
    for ($i = 0; $i < $length; $i++) {
        $delta = (float) $a[$i] - (float) $b[$i];
        $sum += $delta * $delta;
    }
    return sqrt($sum);
}

/** 0..1 confidence, matching the browser's formula. */
function ng_confidence(float $distance): float
{
    if (!is_finite($distance)) {
        return 0.0;
    }
    return max(0.0, 1.0 - $distance / NG_MATCH_THRESHOLD);
}

/**
 * Best (lowest-distance) match for a descriptor across stored descriptors.
 *
 * @param list<string> $excludeStudentIds
 * @return array{student_id:?string, distance:float}
 */
function ng_best_match(PDO $pdo, array $descriptor, bool $activeOnly = true, array $excludeStudentIds = []): array
{
    $sql = 'SELECT d.student_id, d.descriptor FROM face_descriptors d JOIN students s ON s.id = d.student_id';
    if ($activeOnly) {
        $sql .= " WHERE s.status = 'active'";
    }

    $stmt = $pdo->prepare($sql);
    $stmt->execute();

    $exclude = array_fill_keys($excludeStudentIds, true);
    $bestId = null;
    $best = INF;

    while ($row = $stmt->fetch()) {
        $studentId = (string) $row['student_id'];
        if (isset($exclude[$studentId])) {
            continue;
        }
        $stored = json_decode((string) $row['descriptor'], true);
        if (!is_array($stored) || count($stored) !== 128) {
            continue;
        }
        $distance = ng_distance($descriptor, array_map('floatval', $stored));
        if ($distance < $best) {
            $best = $distance;
            $bestId = $studentId;
        }
    }

    return [
        'student_id' => $best <= NG_MATCH_THRESHOLD ? $bestId : null,
        'distance' => $best,
    ];
}

/**
 * The student details the app needs for a check-in / check-out.
 * Deliberately excludes face descriptors.
 *
 * @return array<string,mixed>|null
 */
function ng_student_payload(PDO $pdo, string $studentId, bool $withPickup = true): ?array
{
    $stmt = $pdo->prepare(
        'SELECT id, full_name, class_section, status, profile_photo,
                guardian_name, guardian_phone, guardian_email
           FROM students WHERE id = ? LIMIT 1'
    );
    $stmt->execute([$studentId]);
    $row = $stmt->fetch();
    if (!is_array($row)) {
        return null;
    }

    $payload = [
        'id' => (string) $row['id'],
        'fullName' => (string) $row['full_name'],
        'classSection' => (string) $row['class_section'],
        'status' => (string) $row['status'],
        'profilePhoto' => (string) ($row['profile_photo'] ?? ''),
        'parentName' => (string) $row['guardian_name'],
        'phone' => (string) ($row['guardian_phone'] ?? ''),
        'email' => (string) ($row['guardian_email'] ?? ''),
    ];

    if ($withPickup) {
        $stmt = $pdo->prepare(
            'SELECT id, name, photo, relationship, phone FROM pickup_people WHERE student_id = ? ORDER BY id'
        );
        $stmt->execute([$studentId]);
        $people = [];
        foreach ($stmt->fetchAll() as $person) {
            $people[] = [
                'id' => (string) $person['id'],
                'name' => (string) $person['name'],
                'photo' => (string) ($person['photo'] ?? ''),
                'relationship' => (string) ($person['relationship'] ?? ''),
                'phone' => (string) ($person['phone'] ?? ''),
            ];
        }
        $payload['pickupPeople'] = $people;
    }

    return $payload;
}
