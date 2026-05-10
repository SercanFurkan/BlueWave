<?php
declare(strict_types=1);

namespace BoatWave;

use PDO;
use PDOException;

function db(): PDO {
  static $pdo = null;
  if ($pdo instanceof PDO) return $pdo;

  $host = getenv('DB_HOST') ?: 'localhost';
  $dbname = getenv('DB_NAME') ?: 'bluewaves';
  $user = getenv('DB_USER') ?: 'root';
  $pass = getenv('DB_PASS') ?: '';

  // Try create DB if missing (works on many local setups)
  try {
    $tmp = new PDO("mysql:host={$host};charset=utf8mb4", $user, $pass, [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    ]);
    $tmp->exec("CREATE DATABASE IF NOT EXISTS `{$dbname}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
  } catch (PDOException $e) {
    // ignore; may lack privilege
  }

  $pdo = new PDO("mysql:host={$host};dbname={$dbname};charset=utf8mb4", $user, $pass, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
  ]);

  ensure_schema($pdo);

  return $pdo;
}

function ensure_schema(PDO $pdo): void {
  // users
  $pdo->exec('
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NULL,
      phone VARCHAR(60) NULL,
      email VARCHAR(190) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM("admin","customer") NOT NULL DEFAULT "customer",
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  ');

  // yachts
  $pdo->exec('
    CREATE TABLE IF NOT EXISTS yachts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(190) NOT NULL,
      type VARCHAR(120) NOT NULL,
      location VARCHAR(190) NOT NULL,
      price DECIMAL(10,2) NOT NULL,
      guests INT NOT NULL,
      cabins INT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  ');

  // bookings
  $pdo->exec('
    CREATE TABLE IF NOT EXISTS bookings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      yacht_id INT NOT NULL,
      yacht_name VARCHAR(190) NULL,
      customer_email VARCHAR(190) NULL,
      checkin DATE NOT NULL,
      checkout DATE NOT NULL,
      guests INT NULL,
      nights INT NULL,
      total DECIMAL(10,2) NULL,
      payment_status VARCHAR(40) NULL,
      status ENUM("pending","approved","rejected","cancelled") NOT NULL DEFAULT "pending",
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_bookings_yacht (yacht_id),
      INDEX idx_bookings_user (user_id),
      CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_bookings_yacht FOREIGN KEY (yacht_id) REFERENCES yachts(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  ');

  seed_admin($pdo);
  seed_sample_yachts($pdo);
}

function seed_admin(PDO $pdo): void {
  // Default admin for demo: admin@gmail.com / 1234
  $email = getenv('ADMIN_EMAIL') ?: 'admin@gmail.com';
  $password = getenv('ADMIN_PASS') ?: '1234';

  $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
  $stmt->execute([$email]);
  if ($stmt->fetch()) return;

  $hash = password_hash($password, PASSWORD_DEFAULT);
  $stmt = $pdo->prepare('INSERT INTO users (name, phone, email, password_hash, role) VALUES (?, ?, ?, ?, "admin")');
  $stmt->execute(['Admin', null, $email, $hash]);
}

function seed_sample_yachts(PDO $pdo): void {
  // If there are already yachts, don't seed.
  $cnt = (int)$pdo->query('SELECT COUNT(*) AS c FROM yachts')->fetch()['c'];
  if ($cnt > 0) return;

  $samples = [
    ['Aegean Breeze', 'Gulet', 'Bodrum', 450.00, 10, 5],
    ['Marmaris Star', 'Motor', 'Marmaris', 600.00, 8, 4],
    ['Blue Lagoon', 'Catamaran', 'Fethiye', 520.00, 12, 6],
    ['Wind Chaser', 'Sailing', 'Gocek', 380.00, 6, 3],
  ];

  $stmt = $pdo->prepare('INSERT INTO yachts (name, type, location, price, guests, cabins) VALUES (?, ?, ?, ?, ?, ?)');
  foreach ($samples as $s) {
    $stmt->execute([$s[0], $s[1], $s[2], $s[3], $s[4], $s[5]]);
  }
}
