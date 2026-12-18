-- Nursery-Guard — XAMPP / MySQL schema
-- Import with phpMyAdmin:  Import -> choose this file -> Go
-- Safe to re-run: every statement uses IF NOT EXISTS.
--
-- This schema matches the PHP endpoints in /api (register, match, attendance,
-- devices, import, admin_login, admin_setup, ping). Face descriptors are stored
-- here and are never returned by any endpoint.

CREATE DATABASE IF NOT EXISTS nursery_guard
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE nursery_guard;

-- ---------------------------------------------------------------- admins
-- The Head Admin / teacher who manages devices and imports. Passwords are
-- bcrypt hashes (password_hash). Sessions live in admin_sessions.
CREATE TABLE IF NOT EXISTS admins (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Bearer sessions created by api/admin_login.php. Only the SHA-256 is stored.
CREATE TABLE IF NOT EXISTS admin_sessions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_admin (admin_id),
  CONSTRAINT fk_session_admin FOREIGN KEY (admin_id)
    REFERENCES admins(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- --------------------------------------------------------------- devices
-- Authorized kiosk / registration devices. Only the SHA-256 of the token is
-- stored, so the database never holds a usable token.
CREATE TABLE IF NOT EXISTS devices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  kind ENUM('kiosk','registration') NOT NULL DEFAULT 'kiosk',
  token_hash CHAR(64) NOT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NULL,
  revoked_at DATETIME NULL
) ENGINE=InnoDB;

-- -------------------------------------------------------------- students
CREATE TABLE IF NOT EXISTS students (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  birthdate DATE NOT NULL,
  class_section VARCHAR(80) NOT NULL,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  profile_photo MEDIUMTEXT NULL,
  consent_at DATETIME NULL,
  guardian_name VARCHAR(120) NOT NULL,
  guardian_phone VARCHAR(40) NULL,
  guardian_email VARCHAR(190) NULL,
  address VARCHAR(255) NULL,
  emergency_contact VARCHAR(190) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_name_birthdate (full_name, birthdate),
  KEY idx_class (class_section)
) ENGINE=InnoDB;

-- 128-number face descriptors, up to 5 per student. Never returned by the API.
CREATE TABLE IF NOT EXISTS face_descriptors (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(40) NOT NULL,
  slot TINYINT UNSIGNED NOT NULL,
  descriptor LONGTEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_student_slot (student_id, slot),
  CONSTRAINT fk_descriptor_student FOREIGN KEY (student_id)
    REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Authorized pickup people per child.
CREATE TABLE IF NOT EXISTS pickup_people (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  photo MEDIUMTEXT NULL,
  relationship VARCHAR(60) NULL,
  phone VARCHAR(40) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_student (student_id),
  CONSTRAINT fk_pickup_student FOREIGN KEY (student_id)
    REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------------------- checkins
-- One row per check-in or check-out. The 10-minute no-repeat rule and the
-- "must be checked in before check-out" rule are enforced in api/attendance.php.
CREATE TABLE IF NOT EXISTS checkins (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(40) NOT NULL,
  type ENUM('checkin','checkout') NOT NULL,
  occurred_at DATETIME NOT NULL,
  device VARCHAR(120) NULL,
  picked_up_by VARCHAR(120) NULL,
  not_on_list TINYINT(1) NOT NULL DEFAULT 0,
  photo MEDIUMTEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_student_type_at (student_id, type, occurred_at),
  KEY idx_occurred (occurred_at),
  CONSTRAINT fk_checkin_student FOREIGN KEY (student_id)
    REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ----------------------------------------------------------- rate limits
-- Fixed-window counters for the match and login endpoints.
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket VARCHAR(190) NOT NULL,
  window_start BIGINT NOT NULL,
  hits INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
) ENGINE=InnoDB;

-- --------------------------------------------------------------- import
-- One-time import of students that were registered in a browser's demo storage.
CREATE TABLE IF NOT EXISTS import_batches (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id INT UNSIGNED NULL,
  note VARCHAR(255) NULL,
  imported_count INT UNSIGNED NOT NULL DEFAULT 0,
  skipped_count INT UNSIGNED NOT NULL DEFAULT 0,
  flagged_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Conflicts found during import — never overwritten, always flagged for review.
CREATE TABLE IF NOT EXISTS import_conflicts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  batch_id INT UNSIGNED NOT NULL,
  student_id VARCHAR(40) NOT NULL,
  kind VARCHAR(40) NOT NULL,
  details VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_batch (batch_id),
  CONSTRAINT fk_conflict_batch FOREIGN KEY (batch_id)
    REFERENCES import_batches(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Optional: create the first API admin by hand (replace the hash).
-- Generate a hash with:  php -r "echo password_hash('YourPassword', PASSWORD_DEFAULT);"
-- INSERT INTO admins (email, password_hash) VALUES ('head@school.test', '<hash>');
