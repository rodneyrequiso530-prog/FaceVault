<?php
declare(strict_types=1);

/** Shared PDO connection (prepared statements only, exceptions on). */
function ng_db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $config = ng_config();
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        (string) $config['db_host'],
        (int) $config['db_port'],
        (string) $config['db_name']
    );

    try {
        $pdo = new PDO($dsn, (string) $config['db_user'], (string) $config['db_pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (Throwable $e) {
        ng_error(500, 'db_unavailable', 'The school database is not reachable. Check config.php and that MySQL is running.');
    }

    // Keep MySQL's session clock on the school's timezone so NOW(), CURRENT_TIMESTAMP
    // defaults and DATE(occurred_at) all agree with PHP's date() calls.
    try {
        $offset = (new DateTimeImmutable('now', new DateTimeZone((string) $config['timezone'])))->format('P');
        $pdo->exec('SET time_zone = ' . $pdo->quote($offset));
    } catch (Throwable $e) {
        // A numeric offset always works; if even that fails, PHP dates are still local.
    }

    return $pdo;
}
