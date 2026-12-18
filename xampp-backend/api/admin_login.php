<?php
declare(strict_types=1);

/**
 * POST api/admin_login.php — exchange email + password for a bearer session.
 * Body: { "email": "...", "password": "..." }
 * Returns: { token, expiresAt, admin: { email } }
 */

require_once __DIR__ . '/../lib/bootstrap.php';

ng_boot();
ng_method('POST');

$config = ng_config();
$body = ng_body();
$email = strtolower(trim((string) ($body['email'] ?? '')));
$password = (string) ($body['password'] ?? '');

$pdo = ng_db();
ng_rate_limit(
    'login:' . (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'),
    (int) $config['login_rate_limit_per_5_minutes'],
    300
);

$stmt = $pdo->prepare('SELECT id, email, password_hash FROM admins WHERE email = ? LIMIT 1');
$stmt->execute([$email]);
$admin = $stmt->fetch();

if (!is_array($admin) || !password_verify($password, (string) $admin['password_hash'])) {
    ng_error(401, 'invalid_credentials', 'Incorrect email or password.');
}

$token = bin2hex(random_bytes(32));
$expires = date('Y-m-d H:i:s', time() + ((int) $config['session_hours']) * 3600);

$pdo->prepare('INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES (?, ?, ?)')
    ->execute([$admin['id'], ng_token_hash($token), $expires]);
$pdo->prepare('DELETE FROM admin_sessions WHERE expires_at < ?')->execute([date('Y-m-d H:i:s')]);

ng_ok([
    'token' => $token,
    'expiresAt' => ng_iso($expires),
    'admin' => ['email' => (string) $admin['email']],
]);
