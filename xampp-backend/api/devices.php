<?php
declare(strict_types=1);

/**
 * api/devices.php — authorize kiosk / registration devices. Admin session only.
 *
 *   GET                -> list devices (never returns tokens)
 *   POST {name, kind}  -> create a device, returns the plaintext token ONCE
 *   DELETE ?id=N       -> revoke a device
 */

require_once __DIR__ . '/../lib/bootstrap.php';

ng_boot();
$auth = ng_require_auth(['admin']);
$pdo = ng_db();
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

if ($method === 'GET') {
    $rows = $pdo->query(
        'SELECT id, name, kind, created_at, last_seen_at, revoked_at FROM devices ORDER BY id DESC'
    )->fetchAll();

    $devices = [];
    foreach ($rows as $row) {
        $devices[] = [
            'id' => (int) $row['id'],
            'name' => (string) $row['name'],
            'kind' => (string) $row['kind'],
            'createdAt' => ng_iso((string) $row['created_at']),
            'lastSeenAt' => $row['last_seen_at'] ? ng_iso((string) $row['last_seen_at']) : null,
            'revoked' => $row['revoked_at'] !== null,
        ];
    }

    ng_ok(['devices' => $devices]);
}

if ($method === 'POST') {
    $body = ng_body();
    $name = trim((string) ($body['name'] ?? ''));
    $kind = (string) ($body['kind'] ?? 'kiosk');

    if ($name === '' || mb_strlen($name) > 120) {
        ng_error(422, 'invalid_name', 'Give the device a name of 1-120 characters.');
    }
    if (!in_array($kind, ['registration', 'kiosk'], true)) {
        ng_error(422, 'invalid_kind', 'Device kind must be "registration" or "kiosk".');
    }

    $token = bin2hex(random_bytes(24));
    $pdo->prepare('INSERT INTO devices (name, kind, token_hash) VALUES (?, ?, ?)')
        ->execute([$name, $kind, ng_token_hash($token)]);

    ng_ok([
        'device' => [
            'id' => (int) $pdo->lastInsertId(),
            'name' => $name,
            'kind' => $kind,
        ],
        // Shown once. Only the hash is stored.
        'token' => $token,
    ]);
}

if ($method === 'DELETE') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) {
        ng_error(422, 'invalid_id', 'A device id is required.');
    }
    $pdo->prepare('UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
        ->execute([date('Y-m-d H:i:s'), $id]);
    ng_ok(['revoked' => $id]);
}

ng_error(405, 'method_not_allowed', 'Use GET, POST or DELETE.');
