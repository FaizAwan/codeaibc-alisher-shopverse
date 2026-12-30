const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
});

/* -------------------------------------------------
   CREATE / ALTER USERS TABLE (if not exists)
   Added columns: trial_start TIMESTAMP, trial_end TIMESTAMP, trial_status TEXT
------------------------------------------------- */
const initDb = async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(100) UNIQUE NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      trial_start TIMESTAMP,
      trial_end TIMESTAMP,
      trial_status VARCHAR(20) DEFAULT 'NONE'   -- NONE | ACTIVE | EXPIRED
    );
  `);
};
initDb().catch(err => console.error('DB init error:', err));

/* -------------------------------------------------
   Helper: create a new user and start a 14‑day trial
------------------------------------------------- */
const createUserWithTrial = async ({ username, email, passwordHash }) => {
  const now = new Date();
  const trialStart = now;
  const trialEnd = new Date(now);
  trialEnd.setDate(trialEnd.getDate() + 14); // 14‑day trial

  const result = await pool.query(
    `INSERT INTO users (username, email, password_hash, trial_start, trial_end, trial_status)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [username, email, passwordHash, trialStart, trialEnd, 'ACTIVE']
  );
  return result.rows[0];
};

/* -------------------------------------------------
   Helper: fetch user by id and refresh trial status
------------------------------------------------- */
const getUserById = async (id) => {
  const { rows } = await pool.query(`SELECT * FROM users WHERE id = $1`, [id]);
  if (rows.length === 0) return null;
  const user = rows[0];

  // Update trial status if needed
  if (user.trial_status === 'ACTIVE' && user.trial_end) {
    const now = new Date();
    if (now > user.trial_end) {
      await pool.query(
        `UPDATE users SET trial_status = $1 WHERE id = $2`,
        ['EXPIRED', id]
      );
      user.trial_status = 'EXPIRED';
    }
  }
  return user;
};

module.exports = {
  pool,
  createUserWithTrial,
  getUserById,
};