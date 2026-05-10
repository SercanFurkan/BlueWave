<?php
declare(strict_types=1);

namespace BoatWave;

function json_response(array $payload, int $statusCode = 200): void {
  http_response_code($statusCode);
  header('Content-Type: application/json; charset=utf-8');

  // CORS (optional). If you serve frontend + api from same origin, this doesn't matter.
  $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
  if ($origin !== '') {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
    header('Access-Control-Allow-Credentials: true');
  } else {
    header('Access-Control-Allow-Origin: *');
  }
  header('Access-Control-Allow-Headers: Content-Type, Accept');
  header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');

  echo json_encode($payload, JSON_UNESCAPED_UNICODE);
  exit;
}

function read_json(): array {
  $raw = file_get_contents('php://input');
  if ($raw === false || trim($raw) === '') return [];
  $data = json_decode($raw, true);
  if (json_last_error() !== JSON_ERROR_NONE) {
    json_response(['ok' => false, 'message' => 'Invalid JSON'], 400);
  }
  return is_array($data) ? $data : [];
}

function get_auth_user(): ?array {
  return isset($_SESSION['user']) && is_array($_SESSION['user']) ? $_SESSION['user'] : null;
}

function require_auth(): array {
  $u = get_auth_user();
  if (!$u) json_response(['ok' => false, 'message' => 'Unauthorized'], 401);
  return $u;
}

function require_admin(): array {
  $u = require_auth();
  if (($u['role'] ?? '') !== 'admin') json_response(['ok' => false, 'message' => 'Forbidden'], 403);
  return $u;
}
