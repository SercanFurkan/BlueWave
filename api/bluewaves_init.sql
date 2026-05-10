-- BlueWaves test database init
-- This matches the API schema used by /api (users, yachts, bookings)
-- Admin + sample yachts will be auto-seeded by the API on first request (if tables are empty).

CREATE DATABASE IF NOT EXISTS `bluewaves` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `bluewaves`;

CREATE TABLE IF NOT EXISTS `users` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(120) NULL,
  `phone` VARCHAR(60) NULL,
  `email` VARCHAR(190) NOT NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('admin','customer') NOT NULL DEFAULT 'customer',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `yachts` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(190) NOT NULL,
  `type` VARCHAR(120) NOT NULL,
  `location` VARCHAR(190) NOT NULL,
  `price` DECIMAL(10,2) NOT NULL,
  `guests` INT NOT NULL,
  `cabins` INT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `bookings` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `yacht_id` INT NOT NULL,
  `yacht_name` VARCHAR(190) NULL,
  `customer_email` VARCHAR(190) NULL,
  `checkin` DATE NOT NULL,
  `checkout` DATE NOT NULL,
  `guests` INT NULL,
  `nights` INT NULL,
  `total` DECIMAL(10,2) NULL,
  `payment_status` VARCHAR(40) NULL,
  `status` ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_bookings_yacht` (`yacht_id`),
  INDEX `idx_bookings_user` (`user_id`),
  CONSTRAINT `fk_bookings_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_bookings_yacht` FOREIGN KEY (`yacht_id`) REFERENCES `yachts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
