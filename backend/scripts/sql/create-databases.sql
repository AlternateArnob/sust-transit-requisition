-- One-time setup for a local MySQL 8 server. Run as an administrator:
--   mysql -u root -p < backend/scripts/sql/create-databases.sql
-- Creates the development and integration-test databases and the application user.
-- Change the password below, and use the same value for DB_PASSWORD in backend/.env.

CREATE DATABASE IF NOT EXISTS sust_transit
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

CREATE DATABASE IF NOT EXISTS sust_transit_test
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS 'sust_transit'@'%' IDENTIFIED BY 'change-me';

GRANT ALL PRIVILEGES ON sust_transit.* TO 'sust_transit'@'%';
GRANT ALL PRIVILEGES ON sust_transit_test.* TO 'sust_transit'@'%';
FLUSH PRIVILEGES;
