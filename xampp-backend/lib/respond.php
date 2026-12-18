<?php
declare(strict_types=1);

/**
 * JSON response helpers. Every response is JSON; errors always look like:
 *   { "ok": false, "error": { "code": "...", "message": "..." } }
 */

function ng_json(int $status, array $body): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

/** @param array<string,mixed> $data */
function ng_ok(array $data = []): void
{
    ng_json(200, ['ok' => true] + $data);
}

/** @param array<string,mixed> $extra */
function ng_error(int $status, string $code, string $message, array $extra = []): void
{
    ng_json($status, [
        'ok' => false,
        'error' => ['code' => $code, 'message' => $message] + $extra,
    ]);
}

/** @return array<string,mixed> */
function ng_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        ng_error(400, 'invalid_json', 'The request body must be a JSON object.');
    }
    return $data;
}

function ng_method(string $expected): void
{
    $actual = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (strtoupper($actual) !== $expected) {
        ng_error(405, 'method_not_allowed', 'Use ' . $expected . ' for this endpoint.');
    }
}

/**
 * Convert a stored DATETIME (school-local time, see config.php 'timezone') to an
 * ISO-8601 string carrying the correct UTC offset, so the browser renders the
 * right local time instead of shifting it by the offset twice.
 */
function ng_iso(string $datetime): string
{
    try {
        $zone = new DateTimeZone((string) ng_config()['timezone']);
        return (new DateTimeImmutable($datetime, $zone))->format('c');
    } catch (Throwable $e) {
        $ts = strtotime($datetime);
        return $ts === false ? $datetime : date('c', $ts);
    }
}
