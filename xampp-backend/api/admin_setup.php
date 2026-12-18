<?php
declare(strict_types=1);

/**
 * POST api/admin_setup.php — create the first API admin.
 *
 * Only works while the admins table is empty, so it cannot be used to add
 * extra admins later. Body: { "email": "...", "password": "..." }
 */

require_once __DIR__ . '/../lib/bootstrap.php';

ng_boot();
ng_method('POST');

$pdo = ng_db();
$count = (int) $pdo->query('SELECT COUNT(*) FROM admins')->fetchColumn();
if ($count > 0) {
    ng_error(409, 'admin_exists', 'An admin account already exists. Sign in instead.');
}

$body = ng_body();
$email = strtolower(trim((string) ($body['email'] ?? '')));
$password = (string) ($body['password'] ?? '');

if (filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
    ng_error(422, 'invalid_email', 'Enter a valid email address.');
}
if (strlen($password) < 8) {
    ng_error(422, 'weak_password', 'Use a password of at least 8 characters.');
}

$pdo->prepare('INSERT INTO admins (email, password_hash) VALUES (?, ?)')
    ->execute([$email, password_hash($password, PASSWORD_DEFAULT)]);

ng_ok(['admin' => ['email' => $email]]);
