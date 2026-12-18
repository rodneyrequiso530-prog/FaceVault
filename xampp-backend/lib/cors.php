<?php
declare(strict_types=1);

/**
 * CORS limited to the origins listed in config.php.
 *
 * The browser calls this API directly from the app, so the origin must match
 * exactly (scheme + host + port). Requests without an Origin header (curl,
 * server-to-server) are allowed through and still need a token.
 */
function ng_cors(): void
{
    $config = ng_config();
    $allowed = array_map('strval', (array) ($config['allowed_origins'] ?? []));
    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');

    if ($origin !== '') {
        if (!in_array($origin, $allowed, true)) {
            ng_error(403, 'origin_not_allowed', 'This origin is not allowed to call the Nursery-Guard API.');
        }
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
    }

    header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Access-Control-Max-Age: 600');

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}
