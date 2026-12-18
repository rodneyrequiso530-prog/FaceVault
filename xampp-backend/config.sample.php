<?php
/**
 * Nursery-Guard PHP backend configuration.
 *
 * 1. Copy this file to `config.php` in the same folder.
 * 2. Fill in the database details and the allowed origins.
 * 3. Never commit config.php — it holds the database password.
 *
 * The keys below are read by lib/bootstrap.php (ng_config()).
 */

return [
    // ---- MySQL (XAMPP defaults shown) ----
    'db_host' => '127.0.0.1',
    'db_port' => 3306,
    'db_name' => 'nursery_guard',
    'db_user' => 'root',
    'db_pass' => '',

    // ---- CORS: only these origins may call the API ----
    // Exact origins (scheme + host + port) of the app you use.
    'allowed_origins' => [
        'https://preview-1796671333690240957.vibepreview.app',
        'http://localhost:8080',
        // 'https://nursery-guard.your-school.example',
    ],

    // ---- Security ----
    // Reject plain-HTTP calls from anything other than localhost.
    'require_https' => true,
    // Admin session lifetime in hours.
    'session_hours' => 12,
    // /api/match.php requests allowed per device per minute.
    'match_rate_limit_per_minute' => 120,
    // Sign-in attempts allowed per IP every 5 minutes.
    'login_rate_limit_per_5_minutes' => 10,
    // Largest accepted photo / snapshot (bytes).
    'max_photo_bytes' => 1500000,
    // School timezone. "Today", the 10-minute no-repeat rule and every stored
    // timestamp use this zone. Asia/Manila is UTC+8.
    'timezone' => 'Asia/Manila',
];
