<?php
declare(strict_types=1);

/**
 * GET api/ping.php — connection test. No token required, no data returned
 * beyond the service name and version, so the Head Admin can check the URL.
 */

require_once __DIR__ . '/../lib/bootstrap.php';

ng_boot();
ng_method('GET');

$pdo = ng_db();
$pdo->query('SELECT 1');

ng_ok([
    'service' => 'nursery-guard',
    'version' => '1.0.0',
    'time' => gmdate('c'),
]);
