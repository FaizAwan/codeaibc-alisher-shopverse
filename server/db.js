// PostgreSQL connection pool + first-run bootstrap (super admin).
// Credentials come only from the environment: DATABASE_URL.
import pg from "pg";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export async function query(text, params) {
  return pool.query(text, params);
}

// Creates the single super admin account on first start.
export async function ensureSuperAdmin() {
  const email = (process.env.SUPERADMIN_EMAIL || "admin@rsms.app").toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD || "SuperAdmin@123";
  const existing = await query("SELECT id FROM users WHERE email = $1", [email]);
  if (existing.rows.length) return;
  const bcrypt = (await import("bcrypt")).default;
  const hash = await bcrypt.hash(password, 10);
  await query(
    "INSERT INTO users (shop_id, name, email, password_hash, role) VALUES (NULL, 'Super Admin', $1, $2, 'superadmin')",
    [email, hash]
  );
  console.log(`Super admin created: ${email}`);
}