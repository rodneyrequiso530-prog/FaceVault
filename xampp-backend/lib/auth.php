<?php
declare(strict_types=1);

/**
 * Bearer-token authentication.
 *
 * Two kinds of caller are accepted:
 *   - admin  : a session token created by api/admin_login.php
 *   - device : a token created by the Head Admin in api/devices.php
 *
 * Only SHA-256 hashes are stored, so the database never holds a usable token.
 */

function ng_bearer(): string
{
    $header = (string) ($_SERVER['HTTP_AUTHORIZATION'] ?? '');

    if ($header === '' && function_exists('apache_request_headers')) {
        foreach (apache_request_headers() as $name => $value) {
            if (strtolower((string) $name) === 'authorization') {
                $header = (string) $value;
                break;
            }
        }
    }

    if (preg_match('/^Bearer\s+(\S+)$/i', $header, $m) !== 1) {
        ng_error(401, 'missing_token', 'An admin session or an authorized device token is required.');
    }

    return $m[1];
}

function ng_token_hash(string $token): string
{
    return hash('sha256', $token);
}

/**
 * Verify the caller and return its identity.
 *
 * @param list<string> $allow subset of ['device', 'admin']
 * @return array{kind:string, admin_id?:int, email?:string, device_id?:int, device_name?:string, device_kind?:string}
 */
function ng_require_auth(array $allow = ['device', 'admin']): array
{
    $hash = ng_token_hash(ng_bearer());
    $pdo = ng_db();

    if (in_array('admin', $allow, true)) {
        $stmt = $pdo->prepare(
            'SELECT s.admin_id, s.expires_at, a.email
               FROM admin_sessions s
               JOIN admins a ON a.id = s.admin_id
              WHERE s.token_hash = ?
              LIMIT 1'
        );
        $stmt->execute([$hash]);
        $row = $stmt->fetch();
        if (is_array($row) && strtotime((string) $row['expires_at']) > time()) {
            return [
                'kind' => 'admin',
                'admin_id' => (int) $row['admin_id'],
                'email' => (string) $row['email'],
            ];
        }
    }

    if (in_array('device', $allow, true)) {
        $stmt = $pdo->prepare(
            'SELECT id, name, kind FROM devices WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1'
        );
        $stmt->execute([$hash]);
        $row = $stmt->fetch();
        if (is_array($row)) {
            $pdo->prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?')
                ->execute([date('Y-m-d H:i:s'), $row['id']]);
            return [
                'kind' => 'device',
                'device_id' => (int) $row['id'],
                'device_name' => (string) $row['name'],
                'device_kind' => (string) $row['kind'],
            ];
        }
    }

    ng_error(401, 'invalid_token', 'This device is not authorized. Ask the Head Admin to authorize it.');
}

/** Fixed-window rate limit. Exits with 429 when the bucket is exhausted. */
function ng_rate_limit(string $bucket, int $max, int $windowSeconds): void
{
    $pdo = ng_db();
    $window = (int) floor(time() / max(1, $windowSeconds));

    $pdo->prepare(
        'INSERT INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 1)
         ON DUPLICATE KEY UPDATE hits = hits + 1'
    )->execute([$bucket, $window]);

    $stmt = $pdo->prepare('SELECT hits FROM rate_limits WHERE bucket = ? AND window_start = ?');
    $stmt->execute([$bucket, $window]);
    $hits = (int) $stmt->fetchColumn();

    if ($hits > $max) {
        ng_error(429, 'rate_limited', 'Too many scans in a short time. Wait a moment and try again.');
    }

    // Cheap opportunistic cleanup of old windows.
    if (random_int(1, 25) === 1) {
        $pdo->prepare('DELETE FROM rate_limits WHERE window_start < ?')->execute([$window - 2]);
    }
}
