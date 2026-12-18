<?php
declare(strict_types=1);

/**
 * POST api/import.php — one-time import of students that were registered in a
 * browser's local demo storage. Admin session only.
 *
 * Body: { "students": [ { id, fullName, birthdate, classSection, parentName,
 *           phone, email, address, emergencyContact, consentAt, profilePhoto,
 *           descriptors: [[128]], pickupPeople: [...] } ], "note": "..." }
 *
 * Repeat imports are safe: a student that is already stored with the same
 * name and birthdate is skipped, never duplicated. A student ID that exists
 * with different data, or a face that already belongs to someone else, is
 * recorded in import_conflicts for the Head Admin to review instead of being
 * overwritten.
 */

require_once __DIR__ . '/../lib/bootstrap.php';

ng_boot();
ng_method('POST');

$auth = ng_require_auth(['admin']);
$config = ng_config();
$pdo = ng_db();
$body = ng_body();

$rows = $body['students'] ?? null;
if (!is_array($rows) || $rows === []) {
    ng_error(422, 'invalid_import', 'Send a non-empty "students" array.');
}
if (count($rows) > 50) {
    ng_error(422, 'import_too_large', 'Import at most 50 students per request.');
}

$note = mb_substr(trim((string) ($body['note'] ?? 'Browser import')), 0, 255);

$imported = 0;
$skipped = 0;
$conflicts = [];

$pdo->beginTransaction();
try {
    $pdo->prepare(
        'INSERT INTO import_batches (admin_id, note, imported_count, skipped_count, flagged_count)
         VALUES (?, ?, 0, 0, 0)'
    )->execute([$auth['admin_id'] ?? null, $note]);
    $batchId = (int) $pdo->lastInsertId();

    $conflictStmt = $pdo->prepare(
        'INSERT INTO import_conflicts (batch_id, student_id, kind, details) VALUES (?, ?, ?, ?)'
    );

    $acceptedDescriptors = [];

    foreach ($rows as $row) {
        if (!is_array($row)) {
            continue;
        }

        $id = trim((string) ($row['id'] ?? ''));
        $fullName = trim((string) ($row['fullName'] ?? ''));
        $birthdate = trim((string) ($row['birthdate'] ?? ''));
        $classSection = trim((string) ($row['classSection'] ?? ''));

        if ($id === '' || preg_match('/^[A-Za-z0-9-]{1,40}$/', $id) !== 1
            || $fullName === '' || preg_match('/^\d{4}-\d{2}-\d{2}$/', $birthdate) !== 1
            || $classSection === '') {
            $conflicts[] = ['studentId' => $id, 'kind' => 'invalid', 'details' => 'Missing or invalid student id, name, birthdate or class.'];
            $conflictStmt->execute([$batchId, $id === '' ? 'unknown' : $id, 'invalid', 'Missing or invalid student id, name, birthdate or class.']);
            continue;
        }

        $descriptors = [];
        $rawDescriptors = $row['descriptors'] ?? [];
        if (is_array($rawDescriptors)) {
            foreach (array_slice(array_values($rawDescriptors), 0, 5) as $raw) {
                if (is_array($raw) && count($raw) === 128) {
                    $clean = [];
                    $valid = true;
                    foreach ($raw as $number) {
                        if (!is_int($number) && !is_float($number)) {
                            $valid = false;
                            break;
                        }
                        $clean[] = (float) $number;
                    }
                    if ($valid) {
                        $descriptors[] = $clean;
                    }
                }
            }
        }

        // Already imported? Same id + same name + same birthdate -> skip.
        $stmt = $pdo->prepare(
            "SELECT id, full_name, birthdate FROM students
              WHERE LOWER(REPLACE(id, CHAR(32), '')) = LOWER(REPLACE(?, CHAR(32), ''))
              LIMIT 1"
        );
        $stmt->execute([$id]);
        $existing = $stmt->fetch();

        if (is_array($existing)) {
            $sameName = strtolower(trim((string) $existing['full_name'])) === strtolower($fullName);
            $sameBirthdate = (string) $existing['birthdate'] === $birthdate;
            if ($sameName && $sameBirthdate) {
                $skipped++;
                continue;
            }
            $details = 'Student ID ' . $id . ' already exists with different data ('
                . $existing['full_name'] . ', ' . $existing['birthdate'] . ').';
            $conflicts[] = ['studentId' => $id, 'kind' => 'id_mismatch', 'details' => $details];
            $conflictStmt->execute([$batchId, $id, 'id_mismatch', $details]);
            continue;
        }

        // Face already belongs to another student (in the database or earlier
        // in this same batch)?
        $faceConflict = null;
        foreach ($descriptors as $descriptor) {
            $match = ng_best_match($pdo, $descriptor, false);
            if ($match['student_id'] !== null) {
                $faceConflict = 'Face matches existing student ' . $match['student_id'] . '.';
                break;
            }
            foreach ($acceptedDescriptors as $accepted) {
                if (ng_distance($descriptor, $accepted['descriptor']) <= NG_MATCH_THRESHOLD) {
                    $faceConflict = 'Face matches ' . $accepted['studentId'] . ' in this import.';
                    break 2;
                }
            }
        }
        if ($faceConflict !== null) {
            $conflicts[] = ['studentId' => $id, 'kind' => 'face_mismatch', 'details' => $faceConflict];
            $conflictStmt->execute([$batchId, $id, 'face_mismatch', $faceConflict]);
            continue;
        }

        $consentTimestamp = strtotime(trim((string) ($row['consentAt'] ?? '')));
        $consentSql = date('Y-m-d H:i:s', $consentTimestamp === false ? time() : $consentTimestamp);
        $profilePhoto = (string) ($row['profilePhoto'] ?? '');
        if (strlen($profilePhoto) > (int) $config['max_photo_bytes']) {
            $profilePhoto = '';
        }

        $pdo->prepare(
            'INSERT INTO students
                (id, full_name, birthdate, class_section, status, profile_photo, consent_at,
                 guardian_name, guardian_phone, guardian_email, address, emergency_contact)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $id,
            $fullName,
            $birthdate,
            $classSection,
            ($row['status'] ?? 'active') === 'inactive' ? 'inactive' : 'active',
            $profilePhoto,
            $consentSql,
            trim((string) ($row['parentName'] ?? '')),
            trim((string) ($row['phone'] ?? '')),
            trim((string) ($row['email'] ?? '')),
            trim((string) ($row['address'] ?? '')),
            trim((string) ($row['emergencyContact'] ?? '')),
        ]);

        $descriptorStmt = $pdo->prepare(
            'INSERT INTO face_descriptors (student_id, slot, descriptor) VALUES (?, ?, ?)'
        );
        foreach ($descriptors as $slot => $descriptor) {
            $descriptorStmt->execute([$id, $slot, json_encode($descriptor)]);
            $acceptedDescriptors[] = ['studentId' => $id, 'descriptor' => $descriptor];
        }

        $people = $row['pickupPeople'] ?? [];
        if (is_array($people) && $people !== []) {
            $pickupStmt = $pdo->prepare(
                'INSERT INTO pickup_people (student_id, name, photo, relationship, phone)
                 VALUES (?, ?, ?, ?, ?)'
            );
            foreach (array_slice(array_values($people), 0, 10) as $person) {
                if (!is_array($person)) {
                    continue;
                }
                $personName = trim((string) ($person['name'] ?? ''));
                if ($personName === '') {
                    continue;
                }
                $pickupStmt->execute([
                    $id,
                    mb_substr($personName, 0, 120),
                    (string) ($person['photo'] ?? ''),
                    mb_substr(trim((string) ($person['relationship'] ?? '')), 0, 60),
                    mb_substr(trim((string) ($person['phone'] ?? '')), 0, 40),
                ]);
            }
        }

        $imported++;
    }

    $pdo->prepare(
        'UPDATE import_batches SET imported_count = ?, skipped_count = ?, flagged_count = ? WHERE id = ?'
    )->execute([$imported, $skipped, count($conflicts), $batchId]);

    $pdo->commit();
} catch (Throwable $e) {
    $pdo->rollBack();
    ng_error(500, 'import_failed', 'The import could not be completed. Nothing was written.');
}

ng_ok([
    'batchId' => $batchId,
    'imported' => $imported,
    'skipped' => $skipped,
    'flagged' => count($conflicts),
    'conflicts' => $conflicts,
]);
