/**
 * PostgreSQL database connection and helper functions.
 * Uses environment variables for configuration:
 *   DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS
 * The module exports a `pool` (pg.Pool) and utility functions:
 *   query(text, params) – simple wrapper around pool.query
 *   ensureSuperAdmin() – creates a default super admin if none exists.
 */

require("dotenv").config();
const { Pool } = require("pg");
const bcrypt = require("bcrypt");

// Create a connection pool using environment variables.
// Fallback defaults are provided for local development.
const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 5432,
  database: process.env.DB_NAME || "rsms",
  user: process.env.DB_USER || "postgres",
  password: process.env.DB_PASS || "",
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

/**
 * Simple query wrapper that logs errors.
 * @param {string} text - SQL query text
 * @param {Array<any>} params - Query parameters
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params = []) {
  try {
    return await pool.query(text, params);
  } catch (err) {
    console.error("Database query error:", err.message);
    throw err;
  }
}

/**
 * Ensures that a super admin user exists.
 * If no users are present, creates one using the SUPERADMIN_PASSWORD env var.
 * Password is hashed with bcrypt before storage.
 */
async function ensureSuperAdmin() {
  const res = await query(
    `SELECT id FROM users WHERE role = 'superadmin' LIMIT 1;`
  );
  if (res.rowCount > 0) {
    console.log("Super admin already exists.");
    return;
  }

  const password =
    process.env.SUPERADMIN_PASSWORD ||
    "ChangeMe123!"; // fallback for local dev; should be overridden in production
  const hash = await bcrypt.hash(password, 10);

  // Insert a default super admin user.
  await query(
    `INSERT INTO users (email, password_hash, name, role, created_at)
     VALUES ($1, $2, $3, $4, NOW())
     RETURNING id;`,
    ["admin@rsms.local", hash, "Super Admin", "superadmin"]
  );

  console.log("Super admin account created (email: admin@rsms.local).");
}

// Export the pool and helper functions.
module.exports = {
  pool,
  query,
  ensureSuperAdmin,
};