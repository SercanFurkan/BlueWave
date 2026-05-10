<?php
// api/db.php
// DB ayarlarını kendi sunucuna göre doldur.
// İstersen ortam değişkeniyle de verebilirsin:
// BW_DB_HOST, BW_DB_NAME, BW_DB_USER, BW_DB_PASS

$DB_HOST = getenv('BW_DB_HOST') ?: 'localhost';
$DB_NAME = getenv('BW_DB_NAME') ?: 'bluewaves';
$DB_USER = getenv('BW_DB_USER') ?: 'root';
$DB_PASS = getenv('BW_DB_PASS') ?: '';
$DB_CHARSET = 'utf8mb4';

$dsn = "mysql:host={$DB_HOST};dbname={$DB_NAME};charset={$DB_CHARSET}";
$options = [
  PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
  PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
  PDO::ATTR_EMULATE_PREPARES => false,
];

try {
  $pdo = new PDO($dsn, $DB_USER, $DB_PASS, $options);
} catch (PDOException $e) {
  http_response_code(500);
  header('Content-Type: application/json; charset=utf-8');
  echo json_encode(['ok' => false, 'message' => 'DB connection failed']);
  exit;
}
