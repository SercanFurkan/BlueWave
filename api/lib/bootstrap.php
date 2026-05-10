<?php
declare(strict_types=1);

namespace BoatWave;

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';

// Session (cookie-based auth)
if (session_status() !== PHP_SESSION_ACTIVE) {
  // Reasonable defaults for local dev
  ini_set('session.use_strict_mode', '1');
  ini_set('session.cookie_httponly', '1');
  // If you serve over HTTPS, you can set this to 1
  // ini_set('session.cookie_secure', '1');
  // PHP 7.3+ supports SameSite via session.cookie_samesite in php.ini;
  // we'll set cookie params below to be safe.
  session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'httponly' => true,
    'samesite' => 'Lax',
  ]);
  session_start();
}
