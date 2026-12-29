/**
 * Database connection and helper utilities for the RSMS backend.
 * Uses the `pg` package (node-postgres) with a connection pool.
 * All code is written in CommonJS to match the project's package.json
 * ("type": "commonjs").
 */

const { Pool } = require('pg');
const bcrypt = require('bcrypt');
require('dotenv').config();

// -----------------------------------------------------------------------------
// 1️⃣ Environment variables & connection configuration
// -----------------------------------------------------------------------------
/**
 * The backend can be configured in two ways:
 *   • Using a full DATABASE_URL (e.g. postgres://user:pass@host:port/db)
 *   • Using individual components (DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS)
 *
 * The code prefers DATABASE_URL if it exists, otherwise falls back to the
 * component variables. This matches the expectations of the rest of the
 * application and of most managed Postgres providers (Supabase, ElephantSQL, etc.).
 */
const connectionString = process.env.DATABASE_URL || (() => {
  const host = process.env.DB_HOST || 'localhost';
  const port = process.env.DB_PORT || 5432;
  const database = process.env.DB_NAME || 'rsms';
  const user = process.env.DB_USER || 'postgres';
  const password = process.env.DB_PASS || '';
  return `postgresql://${user}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
})();

const pool = new Pool({
  connectionString,
  // Optional: increase timeout for cloud providers that may have slower start‑up
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// -----------------------------------------------------------------------------
// 2️⃣ Helper: query wrapper
// -----------------------------------------------------------------------------
/**
 * Executes a parameterised query and returns rows.
 * Throws an error with a helpful message if the query fails.
 */
async function query(text, params) {
  const client = await pool.connect();
  try {
    const res = await client.query(text, params);
    return res.rows;
  } finally {
    client.release();
  }
}

// -----------------------------------------------------------------------------
// 3️⃣ Super‑admin creation (run on server start)
// -----------------------------------------------------------------------------
/**
 * Ensures a super‑admin account exists.
 * The password is taken from the SUPERADMIN_PASSWORD env var.
 * If the admin already exists (matched by email), nothing is changed.
 */
async function ensureSuperAdmin() {
  const adminEmail = process.env.SUPERADMIN_EMAIL || 'admin@rsms.com';
  const adminPassword = process.env.SUPERADMIN_PASSWORD;

  if (!adminPassword) {
    console.warn('⚠️  SUPERADMIN_PASSWORD not set – super‑admin will NOT be created.');
    return;
  }

  // Check if a user with this email already exists
  const existing = await query(
    'SELECT id FROM users WHERE email = $1',
    [adminEmail]
  );

  if (existing.length > 0) {
    console.log('✅ Super‑admin already exists.');
    return;
  }

  const hashed = await bcrypt.hash(adminPassword, 12);

  await query(
    `INSERT INTO users (email, password_hash, role, created_at)
     VALUES ($1, $2, 'superadmin', NOW())`,
    [adminEmail, hashed]
  );

  console.log('🛡️  Super‑admin account created.');
}

// -----------------------------------------------------------------------------
// 4️⃣ Exported API
// -----------------------------------------------------------------------------
module.exports = {
  pool,
  query,
  ensureSuperAdmin,
};