<?php
declare(strict_types=1);

/**
 * POST api/register.php — save a student, their face descriptors and their
 * pickup people. Requires an authorized device token or an admin session.
 *
 * Body:
 * {
 *   "student": { id, fullName, birthdate, classSection, parentName, phone,
 *                email, address, emergencyContact, consentAt, profilePhoto },
 *   "descriptors": [ [128 numbers], ... ],
 *   "pickupPeople": [ { name, photo, relationship, phone } ],
 *   "override": false   // admin only: approve a twin / duplicate on purpose
 * }
 *
 * Duplicate checks run here as well as in the browser: the Student ID, the
 * name + birthdate pair, and the face against every stored student.
 */

require_once __DIR__ . '/../lib/bootstrap.php';

ng_boot();
ng_method('POST');

$auth = ng_require_auth(['device', 'admin']);
$config = ng_config();
$pdo = ng_db();
$body = ng_body();

$student = $body['student'] ?? null;
if (!is_array($student)) {
    ng_error(422, 'invalid_student', 'A student object is required.');
}

$id = trim((string) ($student['id'] ?? ''));
$fullName = trim((string) ($student['fullName'] ?? ''));
$birthdate = trim((string) ($student['birthdate'] ?? ''));
$classSection = trim((string) ($student['classSection'] ?? ''));
$guardianName = trim((string) ($student['parentName'] ?? ''));
$phone = trim((string) ($student['phone'] ?? ''));
$email = trim((string) ($student['email'] ?? ''));
$address = trim((string) ($student['address'] ?? ''));
$emergency = trim((string) ($student['emergencyContact'] ?? ''));
$consentAt = trim((string) ($student['consentAt'] ?? ''));
$profilePhoto = (string) ($student['profilePhoto'] ?? '');

if ($id === '' || preg_match('/^[A-Za-z0-9-]{1,40}$/', $id) !== 1) {
    ng_error(422, 'invalid_student_id', 'Student ID can only contain letters, numbers and dashes (max 40).');
}
if ($fullName === '' || mb_strlen($fullName) > 120) {
    ng_error(422, 'invalid_name', 'A student full name of 1-120 characters is required.');
}
if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $birthdate) !== 1) {
    ng_error(422, 'invalid_birthdate', 'Birthdate must be YYYY-MM-DD.');
}
if ($classSection === '' || mb_strlen($classSection) > 80) {
    ng_error(422, 'invalid_class', 'A class / section is required.');
}
if ($guardianName === '') {
    ng_error(422, 'invalid_guardian', 'A parent / guardian name is required.');
}
if ($consentAt === '') {
    ng_error(422, 'consent_required', 'Consent from the parent / guardian is required.');
}
if (strlen($profilePhoto) > (int) $config['max_photo_bytes']) {
    ng_error(413, 'photo_too_large', 'The profile photo is too large.');
}

$rawDescriptors = $body['descriptors'] ?? null;
if (!is_array($rawDescriptors) || count($rawDescriptors) < 1 || count($rawDescriptors) > 5) {
    ng_error(422, 'invalid_descriptor', 'Between 1 and 5 face descriptors are required.');
}
$descriptors = [];
foreach (array_values($rawDescriptors) as $raw) {
    $descriptors[] = ng_validate_descriptor($raw);
}

$pickupPeople = [];
if (isset($body['pickupPeople']) && is_array($body['pickupPeople'])) {
    foreach (array_slice(array_values($body['pickupPeople']), 0, 10) as $person) {
        if (!is_array($person)) {
            continue;
        }
        $personName = trim((string) ($person['name'] ?? ''));
        if ($personName === '') {
            continue;
        }
        $pickupPeople[] = [
            'name' => mb_substr($personName, 0, 120),
            'photo' => (string) ($person['photo'] ?? ''),
            'relationship' => mb_substr(trim((string) ($person['relationship'] ?? '')), 0, 60),
            'phone' => mb_substr(trim((string) ($person['phone'] ?? '')), 0, 40),
        ];
    }
}

$isAdmin = $auth['kind'] === 'admin';
$override = !empty($body['override']) && $isAdmin;

/* ---------------- duplicate checks ---------------- */

// 1. Student ID already used (ignoring capitals and spaces).
$stmt = $pdo->prepare(
    "SELECT id FROM students
      WHERE LOWER(REPLACE(id, CHAR(32), '')) = LOWER(REPLACE(?, CHAR(32), ''))
      LIMIT 1"
);
$stmt->execute([$id]);
if ($stmt->fetch() !== false) {
    ng_error(409, 'student_id_taken', 'This Student ID is already used by another student.');
}

// 2. Same full name + birthdate.
$stmt = $pdo->prepare(
    'SELECT id, full_name, class_section FROM students
      WHERE LOWER(TRIM(full_name)) = LOWER(?) AND birthdate = ? LIMIT 1'
);
$stmt->execute([$fullName, $birthdate]);
$detailsDup = $stmt->fetch();
if (is_array($detailsDup) && !$override) {
    ng_error(
        409,
        'details_duplicate',
        'A student with this name and birthdate is already registered. Please see the teacher.',
        [
            'matched' => $isAdmin ? [
                'id' => (string) $detailsDup['id'],
                'fullName' => (string) $detailsDup['full_name'],
                'classSection' => (string) $detailsDup['class_section'],
            ] : null,
        ]
    );
}

// 3. Face already registered to another student (any status).
foreach ($descriptors as $descriptor) {
    $match = ng_best_match($pdo, $descriptor, false);
    if ($match['student_id'] === null) {
        continue;
    }
    if ($override) {
        break;
    }
    $matched = ng_student_payload($pdo, (string) $match['student_id'], false);
    ng_error(
        409,
        'face_duplicate',
        'This face is already registered to an existing student account. Each student can only have one account. Please see the teacher.',
        ['matched' => $isAdmin ? $matched : null]
    );
}

/* ---------------- save ---------------- */

$consentTimestamp = strtotime($consentAt);
$consentSql = date('Y-m-d H:i:s', $consentTimestamp === false ? time() : $consentTimestamp);

$pdo->beginTransaction();
try {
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
        'active',
        $profilePhoto,
        $consentSql,
        $guardianName,
        $phone,
        $email,
        $address,
        $emergency,
    ]);

    $descriptorStmt = $pdo->prepare(
        'INSERT INTO face_descriptors (student_id, slot, descriptor) VALUES (?, ?, ?)'
    );
    foreach ($descriptors as $slot => $descriptor) {
        $descriptorStmt->execute([$id, $slot, json_encode($descriptor)]);
    }

    if ($pickupPeople !== []) {
        $pickupStmt = $pdo->prepare(
            'INSERT INTO pickup_people (student_id, name, photo, relationship, phone)
             VALUES (?, ?, ?, ?, ?)'
        );
        foreach ($pickupPeople as $person) {
            $pickupStmt->execute([
                $id,
                $person['name'],
                $person['photo'],
                $person['relationship'],
                $person['phone'],
            ]);
        }
    }

    $pdo->commit();
} catch (Throwable $e) {
    $pdo->rollBack();
    ng_error(500, 'save_failed', 'The student could not be saved. Nothing was written.');
}

ng_ok([
    'student' => ng_student_payload($pdo, $id, true),
    'override' => $override,
]);
