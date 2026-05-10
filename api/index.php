<?php
declare(strict_types=1);

// BoatWave minimal REST API router
// Routes:
//   POST   /api/signup
//   POST   /api/login
//   POST   /api/logout
//   GET    /api/yachts
//   POST   /api/yachts                 (admin)
//   DELETE /api/yachts/:id             (admin)
//   GET    /api/bookings               (admin: all, customer: own)
//   POST   /api/bookings               (create pending + date overlap validation)
//   PATCH  /api/bookings/:id           (approve/reject OR cancel via status)
//   PATCH  /api/bookings/:id/cancel    (cancel)

require_once __DIR__ . '/lib/bootstrap.php';

use function BoatWave\json_response;
use function BoatWave\read_json;
use function BoatWave\get_auth_user;
use function BoatWave\require_auth;
use function BoatWave\require_admin;
use function BoatWave\db;

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

// ----- figure out path relative to /api -----
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$scriptName = $_SERVER['SCRIPT_NAME'] ?? ''; // e.g. /api/index.php
$base = rtrim(str_replace('/index.php', '', $scriptName), '/'); // e.g. /api
$path = $uriPath;

if ($base !== '' && strpos($uriPath, $base) === 0) {
  $path = substr($uriPath, strlen($base));
}
$path = '/' . ltrim($path ?: '/', '/'); // normalize
$parts = array_values(array_filter(explode('/', trim($path, '/')))); // segments after /api

// Preflight (if someone hosts frontend separately)
if ($method === 'OPTIONS') {
  json_response(['ok' => true], 200);
}

try {
  // health
  if (count($parts) === 0) {
    json_response(['ok' => true, 'message' => 'BoatWave API'], 200);
  }

  $resource = $parts[0] ?? '';


  // Compatibility: /api/auth (action style) and /api/auth/login|signup
  if ($resource === 'auth') {
    if ($method === 'POST' && count($parts) === 1) {
      $body = read_json();
      $action = strtolower(trim((string)($body['action'] ?? '')));
      if ($action === 'login') {
        // alias to /login handler
        $parts = ['login'];
        $resource = 'login';
      } elseif ($action === 'signup') {
        $parts = ['signup'];
        $resource = 'signup';
      } elseif ($action === 'logout') {
        $parts = ['logout'];
        $resource = 'logout';
      } else {
        json_response(['ok' => false, 'message' => 'Unknown auth action'], 400);
      }
    } elseif (isset($parts[1])) {
      $sub = $parts[1];
      if ($sub === 'login') {
        if ($method !== 'POST') json_response(['ok' => false, 'message' => 'Method not allowed'], 405);
        $parts = ['login'];
        $resource = 'login';
      } elseif ($sub === 'signup') {
        if ($method !== 'POST') json_response(['ok' => false, 'message' => 'Method not allowed'], 405);
        $parts = ['signup'];
        $resource = 'signup';
      }
    }
  }


  // ---------------- AUTH ----------------
  if ($resource === 'signup') {
    if ($method !== 'POST') json_response(['ok' => false, 'message' => 'Method not allowed'], 405);

    $body = read_json();
    $name = trim((string)($body['name'] ?? ''));
    $phone = trim((string)($body['phone'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');

    if ($email === '' || $password === '') {
      json_response(['ok' => false, 'message' => 'Email and password are required'], 400);
    }

    $pdo = db();
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    if ($stmt->fetch()) {
      json_response(['ok' => false, 'message' => 'Email is already registered'], 409);
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare('INSERT INTO users (name, phone, email, password_hash, role) VALUES (?, ?, ?, ?, ?)');
    $stmt->execute([$name, $phone, $email, $hash, 'customer']);

    $id = (int)$pdo->lastInsertId();
    $user = ['id' => $id, 'name' => $name, 'email' => $email, 'role' => 'customer'];

    // optional: auto-login
    $_SESSION['user'] = $user;

    json_response(['ok' => true, 'user' => $user], 201);
  }

  if ($resource === 'login') {
    if ($method !== 'POST') json_response(['ok' => false, 'message' => 'Method not allowed'], 405);

    $body = read_json();
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');

    if ($email === '' || $password === '') {
      json_response(['ok' => false, 'message' => 'Email and password are required'], 400);
    }

    $pdo = db();
    $stmt = $pdo->prepare('SELECT id, name, email, role, password_hash FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$row || !password_verify($password, (string)$row['password_hash'])) {
      json_response(['ok' => false, 'message' => 'Invalid credentials'], 401);
    }

    $user = [
      'id' => (int)$row['id'],
      'name' => (string)($row['name'] ?? ''),
      'email' => (string)$row['email'],
      'role' => (string)$row['role'],
    ];

    $_SESSION['user'] = $user;

    json_response(['ok' => true, 'user' => $user], 200);
  }

  if ($resource === 'logout') {
    if ($method !== 'POST') json_response(['ok' => false, 'message' => 'Method not allowed'], 405);

    // destroy session
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
      $params = session_get_cookie_params();
      setcookie(session_name(), '', time() - 42000,
        $params['path'] ?? '/',
        $params['domain'] ?? '',
        (bool)($params['secure'] ?? false),
        (bool)($params['httponly'] ?? true)
      );
    }
    session_destroy();

    json_response(['ok' => true], 200);
  }

  // ---------------- YACHTS ----------------
  if ($resource === 'yachts') {
    $pdo = db();
    $bodyCache = null;
    if ($method === "POST") { $bodyCache = read_json(); }

    // Action-style compatibility: POST /api/yachts {action:"list"|"create"|"add"|"delete"|"remove"}
    if ($method === "POST" && count($parts) === 1 && is_array($bodyCache)) {
      $action = strtolower(trim((string)($bodyCache["action"] ?? "")));
      if ($action === "list") {
        $stmt = $pdo->query("SELECT id, name, type, location, price, guests, cabins, created_at AS createdAt FROM yachts ORDER BY id DESC");
        $yachts = $stmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($yachts as &$y) { $y["id"]=(int)$y["id"]; $y["price"]=(float)$y["price"]; $y["guests"]=(int)$y["guests"]; $y["cabins"]=(int)$y["cabins"]; }
        json_response(["ok"=>true, "yachts"=>$yachts], 200);
      }
      if ($action === "delete" || $action === "remove") {
        require_admin();
        $id = (int)($bodyCache["id"] ?? 0);
        if (!$id) json_response(["ok"=>false, "message"=>"Missing yacht id"], 400);
        $pdo->beginTransaction();
        $stmt = $pdo->prepare("DELETE FROM bookings WHERE yacht_id = ?"); $stmt->execute([$id]);
        $stmt = $pdo->prepare("DELETE FROM yachts WHERE id = ?"); $stmt->execute([$id]);
        $pdo->commit();
        json_response(["ok"=>true], 200);
      }
      if ($action === "create" || $action === "add") {
        // fall through to normal POST create handler below using $bodyCache
      }
    }

    // GET /api/yachts
    if ($method === 'GET' && count($parts) === 1) {
      $stmt = $pdo->query('SELECT id, name, type, location, price, guests, cabins, created_at AS createdAt FROM yachts ORDER BY id DESC');
      $yachts = $stmt->fetchAll(PDO::FETCH_ASSOC);
      // normalize number types
      foreach ($yachts as &$y) {
        $y['id'] = (int)$y['id'];
        $y['price'] = (float)$y['price'];
        $y['guests'] = (int)$y['guests'];
        $y['cabins'] = (int)$y['cabins'];
      }
      json_response(['ok' => true, 'yachts' => $yachts], 200);
    }

    // POST /api/yachts (admin)
    if ($method === 'POST' && count($parts) === 1) {
      require_admin();
      $body = is_array($bodyCache) ? $bodyCache : read_json();

      $name = trim((string)($body['name'] ?? ''));
      $type = trim((string)($body['type'] ?? ''));
      $location = trim((string)($body['location'] ?? ''));
      $price = $body['price'] ?? null;
      $guests = $body['guests'] ?? null;
      $cabins = $body['cabins'] ?? null;

      if ($name === '' || $type === '' || $location === '' || $price === null || $guests === null || $cabins === null) {
        json_response(['ok' => false, 'message' => 'Missing yacht fields'], 400);
      }

      $stmt = $pdo->prepare('INSERT INTO yachts (name, type, location, price, guests, cabins) VALUES (?, ?, ?, ?, ?, ?)');
      $stmt->execute([$name, $type, $location, (float)$price, (int)$guests, (int)$cabins]);

      $id = (int)$pdo->lastInsertId();
      $yacht = [
        'id' => $id,
        'name' => $name,
        'type' => $type,
        'location' => $location,
        'price' => (float)$price,
        'guests' => (int)$guests,
        'cabins' => (int)$cabins,
        'createdAt' => (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format(DateTimeInterface::ATOM),
      ];

      json_response(['ok' => true, 'yacht' => $yacht], 201);
    }

    // DELETE /api/yachts/:id (admin)
    if ($method === 'DELETE') {
      require_admin();
      $id = null;
      if (count($parts) >= 2) {
        $id = (int)$parts[1];
      } else if (isset($_GET['id'])) {
        $id = (int)$_GET['id'];
      }

      if (!$id) json_response(['ok' => false, 'message' => 'Missing yacht id'], 400);

      // Also delete related bookings (or you can restrict). We'll cascade for simplicity.
      $pdo->beginTransaction();
      $stmt = $pdo->prepare('DELETE FROM bookings WHERE yacht_id = ?');
      $stmt->execute([$id]);

      $stmt = $pdo->prepare('DELETE FROM yachts WHERE id = ?');
      $stmt->execute([$id]);
      $pdo->commit();

      json_response(['ok' => true], 200);
    }

    json_response(['ok' => false, 'message' => 'Not found'], 404);
  }

  // ---------------- BOOKINGS ----------------
  if ($resource === 'bookings') {
    $pdo = db();
    $bodyCache = null;
    if ($method === "POST" || $method === "PATCH") { $bodyCache = read_json(); }

    // Action-style compatibility: POST /api/bookings {action:"list"|"byUser"|"create"|"add"|"cancel"|"updateStatus"|"setStatus"}
    if ($method === "POST" && count($parts) === 1 && is_array($bodyCache)) {
      $action = strtolower(trim((string)($bodyCache["action"] ?? "")));
      if ($action === "list") {
        // fall through to GET-like handler below
        $_GET["userId"] = $_GET["userId"] ?? ($bodyCache["userId"] ?? null);
        // use same code path by faking method
        $method = "GET";
      } elseif ($action === "byuser") {
        $_GET["userId"] = $_GET["userId"] ?? ($bodyCache["userId"] ?? null);
        $method = "GET";
      } elseif ($action === "create" || $action === "add") {
        // fall through to normal POST create handler below using $bodyCache
      } elseif ($action === "cancel") {
        // emulate PATCH cancel
        $id = (int)($bodyCache["id"] ?? 0);
        if (!$id) json_response(["ok"=>false, "message"=>"Missing booking id"], 400);
        // cancel via same PATCH handler below
        $parts = ["bookings", (string)$id, "cancel"];
        $method = "PATCH";
      } elseif ($action === "updatestatus" || $action === "setstatus") {
        $id = (int)($bodyCache["id"] ?? 0);
        if (!$id) json_response(["ok"=>false, "message"=>"Missing booking id"], 400);
        $parts = ["bookings", (string)$id];
        $method = "PATCH";
      } elseif ($action !== "") {
        json_response(["ok"=>false, "message"=>"Unknown bookings action"], 400);
      }
    }

    // GET /api/bookings  (admin: all, customer: own)
    if ($method === 'GET' && count($parts) === 1) {
      $user = require_auth();

      $requestedUserId = isset($_GET['userId']) ? (int)$_GET['userId'] : null;

      $isAdmin = ($user['role'] ?? '') === 'admin';
      if (!$isAdmin) {
        // customer can only request themselves
        $requestedUserId = (int)$user['id'];
      } else if ($requestedUserId === null) {
        // admin: if no filter, all
        $requestedUserId = null;
      }

      if ($requestedUserId !== null) {
        $stmt = $pdo->prepare('
          SELECT b.id, b.user_id AS userId, b.yacht_id AS yachtId, b.yacht_name AS yachtName,
                 b.customer_email AS customerEmail, b.checkin, b.checkout, b.guests, b.nights,
                 b.total, b.payment_status AS paymentStatus, b.status, b.created_at AS createdAt, b.updated_at AS updatedAt
          FROM bookings b
          WHERE b.user_id = ?
          ORDER BY b.id DESC
        ');
        $stmt->execute([$requestedUserId]);
      } else {
        $stmt = $pdo->query('
          SELECT b.id, b.user_id AS userId, b.yacht_id AS yachtId, b.yacht_name AS yachtName,
                 b.customer_email AS customerEmail, b.checkin, b.checkout, b.guests, b.nights,
                 b.total, b.payment_status AS paymentStatus, b.status, b.created_at AS createdAt, b.updated_at AS updatedAt
          FROM bookings b
          ORDER BY b.id DESC
        ');
      }

      $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
      foreach ($rows as &$r) {
        $r['id'] = (int)$r['id'];
        $r['userId'] = (int)$r['userId'];
        $r['yachtId'] = (int)$r['yachtId'];
        $r['guests'] = $r['guests'] !== null ? (int)$r['guests'] : null;
        $r['nights'] = $r['nights'] !== null ? (int)$r['nights'] : null;
        $r['total'] = $r['total'] !== null ? (float)$r['total'] : null;
      }

      json_response(['ok' => true, 'bookings' => $rows], 200);
    }

    // POST /api/bookings  (create pending + overlap validation)
    if ($method === 'POST' && count($parts) === 1) {
      $user = require_auth();
      $body = is_array($bodyCache) ? $bodyCache : read_json();

      $yachtId = (int)($body['yachtId'] ?? 0);
      $checkin = trim((string)($body['checkin'] ?? ''));
      $checkout = trim((string)($body['checkout'] ?? ''));
      $guests = isset($body['guests']) ? (int)$body['guests'] : null;

      if (!$yachtId || $checkin === '' || $checkout === '') {
        json_response(['ok' => false, 'message' => 'Missing yachtId/checkin/checkout'], 400);
      }

      // Parse as dates
      $ci = DateTimeImmutable::createFromFormat('Y-m-d', $checkin);
      $co = DateTimeImmutable::createFromFormat('Y-m-d', $checkout);
      if (!$ci || !$co) {
        json_response(['ok' => false, 'message' => 'Dates must be in YYYY-MM-DD format'], 400);
      }
      if ($co <= $ci) {
        json_response(['ok' => false, 'message' => 'Checkout must be after checkin'], 400);
      }

      // Yacht exists?
      $stmt = $pdo->prepare('SELECT id, name FROM yachts WHERE id = ? LIMIT 1');
      $stmt->execute([$yachtId]);
      $y = $stmt->fetch(PDO::FETCH_ASSOC);
      if (!$y) json_response(['ok' => false, 'message' => 'Yacht not found'], 404);

      // Overlap validation: existing.checkin < new.checkout AND existing.checkout > new.checkin
      $stmt = $pdo->prepare('
        SELECT id, checkin, checkout, status
        FROM bookings
        WHERE yacht_id = ?
          AND status IN ("pending", "approved")
          AND checkin < ?
          AND checkout > ?
        LIMIT 1
      ');
      $stmt->execute([$yachtId, $checkout, $checkin]);
      $conflict = $stmt->fetch(PDO::FETCH_ASSOC);
      if ($conflict) {
        json_response([
          'ok' => false,
          'code' => 'CONFLICT',
          'message' => 'Date overlap',
          'conflict' => $conflict
        ], 409);
      }

      $yachtName = (string)($body['yachtName'] ?? $y['name'] ?? '');
      $customerEmail = (string)($body['customerEmail'] ?? ($user['email'] ?? ''));

      $nights = isset($body['nights']) ? (int)$body['nights'] : null;
      $total = isset($body['total']) ? (float)$body['total'] : null;
      $paymentStatus = (string)($body['paymentStatus'] ?? 'paid');

      $stmt = $pdo->prepare('
        INSERT INTO bookings (user_id, yacht_id, yacht_name, customer_email, checkin, checkout, guests, nights, total, payment_status, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, "pending")
      ');
      $stmt->execute([
        (int)$user['id'],
        $yachtId,
        $yachtName,
        $customerEmail,
        $checkin,
        $checkout,
        $guests,
        $nights,
        $total,
        $paymentStatus,
      ]);

      $id = (int)$pdo->lastInsertId();
      $booking = [
        'id' => $id,
        'userId' => (int)$user['id'],
        'yachtId' => $yachtId,
        'yachtName' => $yachtName,
        'customerEmail' => $customerEmail,
        'checkin' => $checkin,
        'checkout' => $checkout,
        'guests' => $guests,
        'nights' => $nights,
        'total' => $total,
        'paymentStatus' => $paymentStatus,
        'status' => 'pending',
        'createdAt' => (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format(DateTimeInterface::ATOM),
      ];

      json_response(['ok' => true, 'booking' => $booking], 201);
    }

    // PATCH /api/bookings/:id  OR  /api/bookings/:id/cancel
    if ($method === 'PATCH' && count($parts) >= 2) {
      $user = require_auth();
      $id = (int)$parts[1];
      if (!$id) json_response(['ok' => false, 'message' => 'Missing booking id'], 400);

      $isCancelPath = (count($parts) >= 3 && $parts[2] === 'cancel');
      $body = is_array($bodyCache) ? $bodyCache : read_json();

      // load booking
      $stmt = $pdo->prepare('SELECT * FROM bookings WHERE id = ? LIMIT 1');
      $stmt->execute([$id]);
      $b = $stmt->fetch(PDO::FETCH_ASSOC);
      if (!$b) json_response(['ok' => false, 'message' => 'Booking not found'], 404);

      $isAdmin = ($user['role'] ?? '') === 'admin';
      $ownerId = (int)$b['user_id'];

      // cancel
      if ($isCancelPath || (isset($body['status']) && strtolower((string)$body['status']) === 'cancelled')) {
        if (!$isAdmin && (int)$user['id'] !== $ownerId) {
          json_response(['ok' => false, 'message' => 'Forbidden'], 403);
        }

        $stmt = $pdo->prepare('UPDATE bookings SET status = "cancelled", updated_at = CURRENT_TIMESTAMP WHERE id = ?');
        $stmt->execute([$id]);

        json_response(['ok' => true, 'booking' => ['id' => $id, 'status' => 'cancelled']], 200);
      }

      // approve/reject (admin)
      $newStatus = strtolower(trim((string)($body['status'] ?? '')));
      if ($newStatus === '') {
        // allow { action: "approve" }
        $action = strtolower(trim((string)($body['action'] ?? '')));
        if ($action === 'approve') $newStatus = 'approved';
        if ($action === 'reject') $newStatus = 'rejected';
      }

      if (!in_array($newStatus, ['approved', 'rejected', 'pending'], true)) {
        json_response(['ok' => false, 'message' => 'Invalid status'], 400);
      }

      if (!$isAdmin) {
        json_response(['ok' => false, 'message' => 'Admin only'], 403);
      }

      // If approving, re-check overlap against other approved bookings (and pending maybe)
      if ($newStatus === 'approved') {
        $stmt = $pdo->prepare('
          SELECT id
          FROM bookings
          WHERE yacht_id = ?
            AND id <> ?
            AND status IN ("pending","approved")
            AND checkin < ?
            AND checkout > ?
          LIMIT 1
        ');
        $stmt->execute([(int)$b['yacht_id'], $id, (string)$b['checkout'], (string)$b['checkin']]);
        $conflict = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($conflict) {
          json_response([
            'ok' => false,
            'code' => 'CONFLICT',
            'message' => 'Cannot approve: overlaps an approved booking',
            'conflict' => $conflict
          ], 409);
        }
      }

      $stmt = $pdo->prepare('UPDATE bookings SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
      $stmt->execute([$newStatus, $id]);

      json_response(['ok' => true, 'booking' => ['id' => $id, 'status' => $newStatus]], 200);
    }

    json_response(['ok' => false, 'message' => 'Not found'], 404);
  }

} catch (Throwable $e) {
  // Generic server error with minimal leak
  json_response(['ok' => false, 'message' => 'Server error', 'detail' => $e->getMessage()], 500);
}