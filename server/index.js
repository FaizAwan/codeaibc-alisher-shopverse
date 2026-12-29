import express from "express";
import cors from "cors";
import { pool } from "./db.js";
import bcrypt from "bcrypt";

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors({ origin: "*", credentials: true }));
app.use(express.json());

// Simple health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

/* ---------- Authentication Routes ---------- */

// Login
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await pool.query(
      "SELECT id, shop_id, password_hash, is_demo, demo_expires_at FROM users WHERE email = $1",
      [email]
    );
    if (result.rowCount === 0) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    const user = result.rows[0];
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    // Check demo expiry
    if (user.is_demo && user.demo_expires_at && new Date(user.demo_expires_at) < new Date()) {
      return res
        .status(402)
        .json({ error: "Demo period expired. Please subscribe to continue." });
    }
    // Create simple session token (for demo only – replace with JWT in production)
    const token = Buffer.from(`${user.id}:${user.shop_id}`).toString("base64");
    res.json({ token, shopId: user.shop_id, userId: user.id });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// Demo registration (creates a private demo shop)
app.post("/api/auth/demo", async (req, res) => {
  const { name, shopName, email, password } = req.body;
  try {
    // Ensure email not already used
    const exist = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (exist.rowCount > 0) {
      return res.status(400).json({ error: "Email already in use" });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    // Start a transaction
    await pool.query("BEGIN");
    const shopRes = await pool.query(
      "INSERT INTO shops (name, is_demo) VALUES ($1, true) RETURNING id",
      [shopName]
    );
    const shopId = shopRes.rows[0].id;
    const demoExpiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // 14 days

    const userRes = await pool.query(
      `INSERT INTO users (shop_id, name, email, password_hash, is_demo, demo_expires_at)
       VALUES ($1, $2, $3, $4, true, $5) RETURNING id`,
      [shopId, name, email, passwordHash, demoExpiresAt]
    );
    const userId = userRes.rows[0].id;

    // Seed some sample data for the demo shop (products, parties, etc.)
    // This is a minimal example – extend as needed.
    await pool.query(
      "INSERT INTO products (shop_id, name, price, stock) VALUES ($1, $2, $3, $4)",
      [shopId, "Sample Product", 9.99, 100]
    );

    await pool.query("COMMIT");

    const token = Buffer.from(`${userId}:${shopId}`).toString("base64");
    res.json({ token, shopId, userId });
  } catch (err) {
    await pool.query("ROLLBACK");
    console.error("Demo registration error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// Regular registration (paid or free trial)
app.post("/api/auth/register", async (req, res) => {
  const { name, shopName, email, password } = req.body;
  try {
    const exist = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (exist.rowCount > 0) {
      return res.status(400).json({ error: "Email already in use" });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await pool.query("BEGIN");
    const shopRes = await pool.query(
      "INSERT INTO shops (name, is_demo) VALUES ($1, false) RETURNING id",
      [shopName]
    );
    const shopId = shopRes.rows[0].id;
    const userRes = await pool.query(
      `INSERT INTO users (shop_id, name, email, password_hash, is_demo)
       VALUES ($1, $2, $3, $4, false) RETURNING id`,
      [shopId, name, email, passwordHash]
    );
    const userId = userRes.rows[0].id;
    await pool.query("COMMIT");

    const token = Buffer.from(`${userId}:${shopId}`).toString("base64");
    res.json({ token, shopId, userId });
  } catch (err) {
    await pool.query("ROLLBACK");
    console.error("Registration error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/* ---------- Example Protected Route ---------- */

app.get("/api/shop/:shopId/info", async (req, res) => {
  const { shopId } = req.params;
  const auth = req.headers.authorization?.split(" ")[1];
  if (!auth) return res.status(401).json({ error: "Missing token" });
  const [userId, tokenShopId] = Buffer.from(auth, "base64").toString().split(":");
  if (parseInt(tokenShopId) !== parseInt(shopId)) {
    return res.status(403).json({ error: "Access denied" });
  }
  try {
    const shop = await pool.query("SELECT id, name, is_demo FROM shops WHERE id = $1", [
      shopId,
    ]);
    res.json(shop.rows[0]);
  } catch (err) {
    console.error("Shop info error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// Start server
app.listen(PORT, "0.0.0.0", () => {
  console.log(`RSMS API listening on http://0.0.0.0:${PORT}`);
});

export default app;