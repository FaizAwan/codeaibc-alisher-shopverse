// RSMS SaaS API. Run: cd server && npm install && npm start
// Multi-tenant: every query is scoped by the shop_id taken from the server
// session, never from the request. Expired subscriptions return 402.
import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import bcrypt from "bcrypt";
import { query, ensureSuperAdmin } from "./db.js";

const PORT = process.env.PORT || 3000;
const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const DEMO_DAYS = 14;
const TRIAL_DAYS = 14;

// ---------- helpers ----------
const token = () => crypto.randomBytes(24).toString("hex");
const bad = (res, code, error, errors) => res.status(code).json(errors ? { error, errors } : { error });

async function latestSubscription(shopId) {
  const r = await query(
    "SELECT * FROM subscriptions WHERE shop_id = $1 ORDER BY expires_at DESC LIMIT 1",
    [shopId]
  );
  return r.rows[0] || null;
}

function publicUser(u) {
  return { id: u.id, shopId: u.shop_id, name: u.name, role: u.role, email: u.email };
}

// Auth middleware: resolves the user (and shop) from the bearer token.
async function requireAuth(req, res, next) {
  const t = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!t) return bad(res, 401, "Please sign in again");
  const r = await query(
    `SELECT u.*, s.status AS shop_status, s.is_demo, s.name AS shop_name
     FROM sessions se JOIN users u ON u.id = se.user_id
     LEFT JOIN shops s ON s.id = u.shop_id
     WHERE se.token = $1 AND u.active = true`,
    [t]
  );
  if (!r.rows.length) return bad(res, 401, "Please sign in again");
  req.user = r.rows[0];
  req.token = t;
  next();
}

// Subscription middleware: blocks suspended shops and expired subscriptions.
// Data is never deleted; renewing restores full access.
async function requireActiveShop(req, res, next) {
  if (req.user.role === "superadmin") return next();
  if (req.user.shop_status === "suspended") return bad(res, 403, "This shop account is suspended. Contact support to reactivate.");
  if (req.user.shop_status === "deactivated") return bad(res, 403, "This shop account is deactivated.");
  const sub = await latestSubscription(req.user.shop_id);
  if (!sub || sub.status !== "active" || new Date(sub.expires_at) < new Date()) {
    return res.status(402).json({
      error: "Your subscription has expired. Choose a Monthly or Yearly plan to continue — all your data is safe and will be restored immediately after renewal.",
      upgrade: true,
    });
  }
  req.subscription = sub;
  next();
}

const adminOnly = (req, res, next) =>
  req.user.role === "superadmin" ? next() : bad(res, 403, "Super admin access only");

const OWNER = ["Owner"];
const CAN_WRITE = ["Owner", "Manager", "Accountant"];

// Validates the shared registration payload (used by both register and demo).
function validateRegistration(body) {
  const shopName = String(body?.shopName || "").trim();
  const name = String(body?.name || "").trim();
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  const errors = {};
  if (!shopName) errors.shopName = "Shop name is required";
  if (!name) errors.name = "Your name is required";
  if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = "Enter a valid email address";
  if (password.length < 8) errors.password = "Password must be at least 8 characters";
  return { shopName, name, email, password, errors };
}

// Seeds a new shop with a small sample catalogue so it is explorable immediately.
async function seedSampleData(shopId) {
  const cat = (await query("INSERT INTO categories (shop_id, name) VALUES ($1, 'Groceries') RETURNING id", [shopId])).rows[0].id;
  const brand = (await query("INSERT INTO brands (shop_id, name) VALUES ($1, 'Sample Brand') RETURNING id", [shopId])).rows[0].id;
  const samples = [
    ["S001", "Sugar 5kg Bag", 900, 1050, 20],
    ["S002", "Tea Pack 950g", 1500, 1750, 12],
    ["S003", "Cooking Oil 5L", 2800, 3200, 8],
    ["S004", "Soft Drink 1.5L", 180, 250, 48],
  ];
  for (const [sku, name, cost, price, stock] of samples) {
    await query(
      "INSERT INTO products (shop_id, sku, name, category_id, brand_id, purchase_price, selling_price, stock, min_stock) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,5)",
      [shopId, sku, name, cat, brand, cost, price, stock]
    );
  }
}

// ---------- auth ----------
app.post("/api/auth/register", async (req, res) => {
  try {
    const { shopName, name, email, password, errors } = validateRegistration(req.body);
    if (Object.keys(errors).length) return bad(res, 422, "Please fix the highlighted fields", errors);

    const dup = await query("SELECT id FROM users WHERE email = $1", [email]);
    if (dup.rows.length) return bad(res, 422, "Please fix the highlighted fields", { email: "This email is already registered" });

    const hash = await bcrypt.hash(password, 10);
    const shop = (await query(
      "INSERT INTO shops (name, owner_email, status) VALUES ($1, $2, 'active') RETURNING *",
      [shopName, email]
    )).rows[0];
    const user = (await query(
      "INSERT INTO users (shop_id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, 'Owner') RETURNING *",
      [shop.id, name, email, hash]
    )).rows[0];
    await query(
      "INSERT INTO subscriptions (shop_id, plan, status, expires_at) VALUES ($1, 'trial', 'active', NOW() + INTERVAL '" + TRIAL_DAYS + " days')",
      [shop.id]
    );
    await query("INSERT INTO settings (shop_id, data) VALUES ($1, '{}')", [shop.id]);
    const t = token();
    await query("INSERT INTO sessions (token, user_id) VALUES ($1, $2)", [t, user.id]);
    res.status(201).json({ token: t, user: publicUser(user) });
  } catch (err) {
    console.error(err);
    bad(res, 500, "Registration failed. Please try again.");
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const r = await query("SELECT * FROM users WHERE email = $1 AND active = true", [email]);
    const user = r.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash)))
      return bad(res, 401, "Email or password is incorrect");
    const t = token();
    await query("INSERT INTO sessions (token, user_id) VALUES ($1, $2)", [t, user.id]);
    res.json({ token: t, user: publicUser(user) });
  } catch (err) {
    console.error(err);
    bad(res, 500, "Sign-in failed. Please try again.");
  }
});

// Demo registration: each visitor gets their OWN private demo shop with their own
// email + bcrypt-hashed password, sample data, and every feature a paid account has.
// The 14-day countdown starts at creation; expiry blocks access but never deletes data.
app.post("/api/auth/demo", async (req, res) => {
  try {
    const { shopName, name, email, password, errors } = validateRegistration(req.body);
    if (Object.keys(errors).length) return bad(res, 422, "Please fix the highlighted fields", errors);

    const dup = await query("SELECT id FROM users WHERE email = $1", [email]);
    if (dup.rows.length) return bad(res, 422, "Please fix the highlighted fields", { email: "This email is already registered — sign in instead" });

    const hash = await bcrypt.hash(password, 10);
    const shop = (await query(
      "INSERT INTO shops (name, owner_email, status, is_demo) VALUES ($1, $2, 'active', true) RETURNING *",
      [shopName, email]
    )).rows[0];
    const user = (await query(
      "INSERT INTO users (shop_id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, 'Owner') RETURNING *",
      [shop.id, name, email, hash]
    )).rows[0];
    await query(
      "INSERT INTO subscriptions (shop_id, plan, status, starts_at, expires_at) VALUES ($1, 'demo', 'active', NOW(), NOW() + INTERVAL '" + DEMO_DAYS + " days')",
      [shop.id]
    );
    await query("INSERT INTO settings (shop_id, data) VALUES ($1, '{}')", [shop.id]);
    await seedSampleData(shop.id);
    const t = token();
    await query("INSERT INTO sessions (token, user_id) VALUES ($1, $2)", [t, user.id]);
    res.status(201).json({ token: t, user: publicUser(user), demo: true, days: DEMO_DAYS });
  } catch (err) {
    console.error(err);
    bad(res, 500, "Could not start the demo. Please try again.");
  }
});

app.post("/api/auth/logout", requireAuth, async (req, res) => {
  await query("DELETE FROM sessions WHERE token = $1", [req.token]);
  res.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, async (req, res) => {
  const u = req.user;
  let shop = null;
  if (u.shop_id) {
    const s = (await query("SELECT id, name, status, is_demo FROM shops WHERE id = $1", [u.shop_id])).rows[0];
    const sub = await latestSubscription(u.shop_id);
    const expired = !sub || sub.status !== "active" || new Date(sub.expires_at) < new Date();
    shop = { ...s, plan: sub?.plan || null, expiresAt: sub?.expires_at || null, expired };
  }
  res.json({ user: { ...publicUser(u), shop } });
});

// ---------- settings (per shop) ----------
app.get("/api/settings", requireAuth, requireActiveShop, async (req, res) => {
  const r = await query("SELECT data FROM settings WHERE shop_id = $1", [req.user.shop_id]);
  res.json({ settings: r.rows[0]?.data || {} });
});

app.put("/api/settings", requireAuth, requireActiveShop, async (req, res) => {
  if (!OWNER.includes(req.user.role) && !CAN_WRITE.includes(req.user.role))
    return bad(res, 403, "Your role cannot change settings");
  await query(
    "INSERT INTO settings (shop_id, data) VALUES ($1, $2) ON CONFLICT (shop_id) DO UPDATE SET data = $2",
    [req.user.shop_id, JSON.stringify(req.body || {})]
  );
  res.json({ ok: true });
});

// ---------- users (owner manages staff within own shop only) ----------
app.get("/api/users", requireAuth, requireActiveShop, async (req, res) => {
  const r = await query("SELECT id, name, email, role, active FROM users WHERE shop_id = $1 ORDER BY id", [req.user.shop_id]);
  res.json({ users: r.rows });
});

app.post("/api/users", requireAuth, requireActiveShop, async (req, res) => {
  if (!OWNER.includes(req.user.role)) return bad(res, 403, "Only the Owner can add users");
  const { name, email, role, password } = req.body || {};
  if (!name || !/^\S+@\S+\.\S+$/.test(String(email || "")) || !["Manager", "Cashier", "Accountant"].includes(role) || String(password || "").length < 8)
    return bad(res, 422, "Name, valid email, role (Manager/Cashier/Accountant) and an 8+ character password are required");
  const dup = await query("SELECT id FROM users WHERE email = $1", [String(email).toLowerCase()]);
  if (dup.rows.length) return bad(res, 422, "Email already in use");
  const hash = await bcrypt.hash(password, 10);
  const u = (await query(
    "INSERT INTO users (shop_id, name, email, password_hash, role) VALUES ($1,$2,$3,$4,$5) RETURNING id, name, email, role, active",
    [req.user.shop_id, name, String(email).toLowerCase(), hash, role]
  )).rows[0];
  res.status(201).json({ user: u });
});

app.put("/api/users/:id", requireAuth, requireActiveShop, async (req, res) => {
  if (!OWNER.includes(req.user.role)) return bad(res, 403, "Only the Owner can edit users");
  const id = Number(req.params.id);
  const target = (await query("SELECT * FROM users WHERE id = $1 AND shop_id = $2", [id, req.user.shop_id])).rows[0];
  if (!target) return bad(res, 404, "User not found");
  const { name, role, active, password } = req.body || {};
  if (target.id === req.user.id && active === false) return bad(res, 422, "You cannot disable your own account");
  const hash = password ? await bcrypt.hash(String(password), 10) : target.password_hash;
  await query(
    "UPDATE users SET name = $1, role = $2, active = $3, password_hash = $4 WHERE id = $5",
    [name || target.name, role || target.role, active !== false, hash, id]
  );
  res.json({ ok: true });
});

// ---------- products (shop-scoped) ----------
app.get("/api/products", requireAuth, requireActiveShop, async (req, res) => {
  const r = await query(
    "SELECT * FROM products WHERE shop_id = $1 AND deleted = false ORDER BY name",
    [req.user.shop_id]
  );
  res.json({ products: r.rows });
});

app.post("/api/products", requireAuth, requireActiveShop, async (req, res) => {
  if (!CAN_WRITE.includes(req.user.role)) return bad(res, 403, "Your role cannot add products");
  const b = req.body || {};
  const sku = String(b.sku || "").trim();
  if (!b.name || !sku) return bad(res, 422, "Name and SKU are required");
  const dup = await query("SELECT id FROM products WHERE shop_id = $1 AND sku = $2 AND deleted = false", [req.user.shop_id, sku]);
  if (dup.rows.length) return bad(res, 422, "This SKU is already used by another product");
  const r = await query(
    `INSERT INTO products (shop_id, sku, barcode, name, category_id, brand_id, unit, purchase_price, selling_price, wholesale_price, stock, min_stock, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [req.user.shop_id, sku, b.barcode || null, b.name, b.categoryId || null, b.brandId || null,
     b.unit || "pcs", Number(b.purchasePrice) || 0, Number(b.sellingPrice) || 0, Number(b.wholesalePrice) || 0,
     Number.isInteger(b.stock) ? b.stock : 0, Number(b.minStock) || 0, req.user.name]
  );
  res.status(201).json({ product: r.rows[0] });
});

app.put("/api/products/:id", requireAuth, requireActiveShop, async (req, res) => {
  if (!CAN_WRITE.includes(req.user.role)) return bad(res, 403, "Your role cannot edit products");
  const id = Number(req.params.id);
  const existing = (await query("SELECT * FROM products WHERE id = $1 AND shop_id = $2 AND deleted = false", [id, req.user.shop_id])).rows[0];
  if (!existing) return bad(res, 404, "Product not found");
  const b = req.body || {};
  await query(
    `UPDATE products SET sku = $1, name = $2, purchase_price = $3, selling_price = $4, stock = $5,
     min_stock = $6, updated_at = NOW() WHERE id = $7`,
    [b.sku || existing.sku, b.name || existing.name, Number(b.purchasePrice ?? existing.purchase_price),
     Number(b.sellingPrice ?? existing.selling_price), Number.isInteger(b.stock) ? b.stock : existing.stock,
     Number(b.minStock ?? existing.min_stock), id]
  );
  res.json({ ok: true });
});

app.delete("/api/products/:id", requireAuth, requireActiveShop, async (req, res) => {
  if (!["Owner", "Manager"].includes(req.user.role)) return bad(res, 403, "Only Owner or Manager can delete products");
  const r = await query("UPDATE products SET deleted = true, active = false WHERE id = $1 AND shop_id = $2 AND deleted = false RETURNING id",
    [Number(req.params.id), req.user.shop_id]);
  if (!r.rows.length) return bad(res, 404, "Product not found");
  res.json({ ok: true });
});

// ---------- super admin ----------
app.get("/api/admin/shops", requireAuth, adminOnly, async (req, res) => {
  const r = await query(
    `SELECT s.id, s.name, s.owner_email, s.status, s.is_demo, s.created_at,
            sub.plan, sub.status AS sub_status, sub.expires_at
     FROM shops s
     LEFT JOIN LATERAL (SELECT * FROM subscriptions WHERE shop_id = s.id ORDER BY expires_at DESC LIMIT 1) sub ON true
     ORDER BY s.created_at DESC`
  );
  res.json({ shops: r.rows });
});

// Activate/suspend/deactivate, or set a plan (months = 1 or 12) / extend.
app.patch("/api/admin/shops/:id", requireAuth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  const shop = (await query("SELECT * FROM shops WHERE id = $1", [id])).rows[0];
  if (!shop) return bad(res, 404, "Shop not found");
  const { status, plan, months } = req.body || {};
  if (status && ["active", "suspended", "deactivated"].includes(status)) {
    await query("UPDATE shops SET status = $1 WHERE id = $2", [status, id]);
  }
  if (plan && ["monthly", "yearly"].includes(plan) && Number(months) > 0) {
    await query("UPDATE subscriptions SET status = 'expired' WHERE shop_id = $1 AND status = 'active'", [id]);
    await query(
      "INSERT INTO subscriptions (shop_id, plan, status, expires_at) VALUES ($1, $2, 'active', NOW() + ($3 || ' months')::interval)",
      [id, plan, String(Number(months))]
    );
    if (shop.status !== "active") await query("UPDATE shops SET status = 'active' WHERE id = $1", [id]);
  }
  res.json({ ok: true });
});

app.get("/api/admin/stats", requireAuth, adminOnly, async (req, res) => {
  const shops = (await query("SELECT status, is_demo, COUNT(*)::int AS n FROM shops GROUP BY status, is_demo")).rows;
  const subs = (await query("SELECT plan, COUNT(*)::int AS n FROM subscriptions WHERE status = 'active' AND expires_at > NOW() GROUP BY plan")).rows;
  const revenueRows = (await query(
    `SELECT plan, expires_at, starts_at FROM subscriptions WHERE plan IN ('monthly','yearly') AND status = 'active'`
  )).rows;
  // Revenue is indicative: monthly = fixed plan price, yearly = 10x monthly.
  const PRICE = Number(process.env.PLAN_PRICE || 2500);
  const revenue = revenueRows.reduce((a, s) => a + (s.plan === "yearly" ? PRICE * 10 : PRICE), 0);
  res.json({ shops, subs, revenue, currency: "PKR", note: "Indicative revenue at PLAN_PRICE per monthly plan" });
});

app.get("/api/health", (req, res) => res.json({ ok: true }));

const boot = async () => {
  try { await ensureSuperAdmin(); } catch (e) { console.error("Super admin bootstrap failed:", e.message); }
  app.listen(PORT, () => console.log(`RSMS SaaS API running on http://localhost:${PORT}`));
};
boot();