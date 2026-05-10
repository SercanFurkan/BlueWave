<?php
// api/contact_messages.php
// Admin: list & delete contact form submissions
// - GET  /api/contact_messages.php?limit=200
// - DELETE /api/contact_messages.php?id=123

header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/db.php';

try {
  // Ensure table exists (same schema as contact.php)
  $pdo->exec("CREATE TABLE IF NOT EXISTS contact_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(190) NOT NULL,
    message TEXT NOT NULL,
    ip VARCHAR(64) NULL,
    user_agent VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

  $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

  if ($method === 'GET') {
    $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 200;
    if ($limit <= 0) $limit = 200;
    if ($limit > 500) $limit = 500;

    // Note: some MySQL versions don't allow binding LIMIT as a parameter unless emulation is on.
    // We keep it safe by casting to int above and injecting.
    $sql = "SELECT id, name, email, message, ip, user_agent, created_at
            FROM contact_messages
            ORDER BY id DESC
            LIMIT {$limit}";
    $stmt = $pdo->query($sql);
    $items = $stmt ? $stmt->fetchAll() : [];

    echo json_encode(['ok' => true, 'items' => $items]);
    exit;
  }

  // DELETE (preferred) or POST {action:"delete", id}
  if ($method === 'DELETE' || $method === 'POST') {
    $id = isset($_GET['id']) ? (int)$_GET['id'] : 0;
    if ($id <= 0 && $method === 'POST') {
      $raw = file_get_contents('php://input');
      $data = json_decode($raw, true);
      if (!is_array($data)) $data = [];
      if (($data['action'] ?? '') === 'delete') {
        $id = (int)($data['id'] ?? 0);
      }
    }
    if ($id <= 0) {
      http_response_code(400);
      echo json_encode(['ok' => false, 'message' => 'Missing id']);
      exit;
    }

    $stmt = $pdo->prepare('DELETE FROM contact_messages WHERE id = :id');
    $stmt->execute([':id' => $id]);

    echo json_encode(['ok' => true]);
    exit;
  }

  http_response_code(405);
  echo json_encode(['ok' => false, 'message' => 'Method not allowed']);
} catch (Throwable $e) {
  http_response_code(500);
  echo json_encode(['ok' => false, 'message' => 'Server error']);
}
