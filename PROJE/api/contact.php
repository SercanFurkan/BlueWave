<?php
// api/contact.php
// Contact form submission -> DB insert
// Expected JSON: { name: string, email: string, message: string }
// Saves: name, email, message, ip, user_agent, created_at

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
  http_response_code(405);
  echo json_encode(['ok' => false, 'message' => 'Method not allowed']);
  exit;
}

$raw = file_get_contents('php://input');
$data = json_decode($raw, true);
if (!is_array($data)) $data = [];

$name = trim((string)($data['name'] ?? ''));
$email = trim((string)($data['email'] ?? ''));
$message = trim((string)($data['message'] ?? ''));

if ($name === '' || $email === '' || $message === '') {
  http_response_code(400);
  echo json_encode(['ok' => false, 'message' => 'Name, email and message are required.']);
  exit;
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
  http_response_code(400);
  echo json_encode(['ok' => false, 'message' => 'Invalid email address.']);
  exit;
}

require_once __DIR__ . '/db.php';

try {
  // Create table if not exists (safe, runs once)
  $pdo->exec("CREATE TABLE IF NOT EXISTS contact_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(190) NOT NULL,
    message TEXT NOT NULL,
    ip VARCHAR(64) NULL,
    user_agent VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

  $stmt = $pdo->prepare('INSERT INTO contact_messages (name, email, message, ip, user_agent) VALUES (:name, :email, :message, :ip, :ua)');
  $stmt->execute([
    ':name' => $name,
    ':email' => $email,
    ':message' => $message,
    ':ip' => $_SERVER['REMOTE_ADDR'] ?? null,
    ':ua' => substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 255),
  ]);

  echo json_encode(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
} catch (Throwable $e) {
  http_response_code(500);
  echo json_encode(['ok' => false, 'message' => 'Failed to save message']);
}
