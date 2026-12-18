<?php
declare(strict_types=1);

/**
 * Nursery-Guard PHP backend — shared bootstrap.
 * Every endpoint starts with: require __DIR__ . '/../lib/bootstrap.php';
 */

require_once __DIR__ . '/respond.php';
require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/faces.php';

/** @return array<string,mixed> */
function ng_config(): array
{
    static $config = null;
    if (is_array($config)) {
        return $config;
    }

    $path = dirname(__DIR__) . '/config.php';
    if (!is_file($path)) {
        ng_error(500, 'server_not_configured', 'config.php is missing. Copy config.sample.php to config.php and fill it in.');
    }

    $loaded = require $path;
    if (!is_array($loaded)) {
        ng_error(500, 'server_not_configured', 'config.php must return an array.');
    }

    $config = $loaded + [
        'db_host' => '127.0.0.1',
        'db_port' => 3306,
        'db_name' => 'nursery_guard',
        'db_user' => 'root',
        'db_pass' => '',
        'allowed_origins' => [],
        'require_https' => true,
        'timezone' => 'Asia/Manila',
        'session_hours' => 12,
        'match_rate_limit_per_minute' => 120,
        'login_rate_limit_per_5_minutes' => 10,
        'max_photo_bytes' => 1500000,
    ];

    date_default_timezone_set((string) $config['timezone']);

    return $config;
}

/** Reject plain-HTTP calls from anything other than localhost. */
function ng_require_https(): void
{
    $config = ng_config();
    if (empty($config['require_https'])) {
        return;
    }

    $https = (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    if ($https) {
        return;
    }

    $host = (string) ($_SERVER['HTTP_HOST'] ?? '');
    $isLocal = preg_match('/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i', $host) === 1;
    if (!$isLocal) {
        ng_error(403, 'https_required', 'This API must be called over HTTPS.');
    }
}

/** Common entry point: load config, enforce HTTPS, answer CORS preflight. */
function ng_boot(): void
{
    ng_config();
    ng_require_https();
    ng_cors();
}
