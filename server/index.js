// RSMS API server. Run: npm install && npm start (serves on http://localhost:3000).
import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import { db, transaction, newId, load } from "./db.js";

const PORT = process.env.PORT || 3000;
const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

load();

// ---------- Auth ----------
// Simple bearer tokens stored in the database so sessions survive server restarts.
// Logging out only removes the token. Product records are never touched.
function requireAuth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const session = db().sessions[token];
  if (!session) return res.status(401).json({ error: "Please sign in again" });
  const user = db().users.find((u) => u.id === session.userId && u.active);
  if (!user) return res.status(401).json({ error: "Account is not active" });
  req.user = user;
  next();
}

app.post("/api/auth/login", (req, res) => {
  const email = String(req.body?.email || "").toLowerCase();
  const password = String(req.body?.password || "");
  const user = db().users.find((u) => u.email.toLowerCase() === email && u.active);
  if (!user || user.password !== password) return res.status(401).json({ error: "Email or password is incorrect" });
  const token = crypto.randomBytes(24).toString("hex");
  transaction((d) => { d.sessions[token] = { userId: user.id, created: Date.now() }; });
  res.json({ token, user: { id: user.id, shopId: user.shopId, name: user.name, role: user.role, email: user.email } });
});

app.post("/api/auth/logout", requireAuth, (req, res) => {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  transaction((d) => { delete d.sessions[token]; });
  res.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  const { id, shopId, name, role, email } = req.user;
  res.json({ user: { id, shopId, name, role, email } });
});

// ---------- Products ----------
const CAN_WRITE = ["Owner", "Manager", "Accountant"];

function validateProduct(body, shopId, existingId = null) {
  const errors = {};
  const name = String(body.name ?? "").trim();
  const sku = String(body.sku ?? "").trim().toUpperCase();
  const categoryId = String(body.categoryId ?? "").trim();
  const description = String(body.description ?? "").trim();
  const imageUrl = String(body.imageUrl ?? "").trim();
  const purchasePrice = Number(body.purchasePrice);
  const sellingPrice = Number(body.sellingPrice);
  const stock = Number(body.stock);
  if (!name) errors.name = "Product name cannot be empty";
  if (!sku) errors.sku = "Product code / SKU is required";
  if (!Number.isFinite(purchasePrice) || purchasePrice < 0) errors.purchasePrice = "Purchase price must be a valid number";
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0) errors.sellingPrice = "Selling price must be a valid number";
  if (!Number.isInteger(stock) || stock < 0) errors.stock = "Stock quantity must be a whole number, 0 or more";
  if (Object.keys(errors).length) return { errors };

  const d = db();
  // SKU must be unique within the shop (ignore the product being edited and soft-deleted rows).
  const dup = d.products.find((p) => p.shopId === shopId && !p.deleted && p.sku === sku && p.id !== existingId);
  if (dup) return { errors: { sku: "This SKU is already used by another product" } };
  if (categoryId && !d.categories.find((c) => c.id === categoryId && c.shopId === shopId)) {
    return { errors: { categoryId: "Selected category does not exist" } };
  }
  return {
    value: {
      name, sku, categoryId, description, imageUrl,
      purchasePrice: Math.round(purchasePrice * 100) / 100,
      sellingPrice: Math.round(sellingPrice * 100) / 100,
      stock,
    },
  };
}

function publicProduct(p) {
  return { ...p };
}

app.get("/api/categories", requireAuth, (req, res) => {
  res.json({ categories: db().categories.filter((c) => c.shopId === req.user.shopId) });
});

// All products for the logged-in user's shop only.
app.get("/api/products", requireAuth, (req, res) => {
  const list = db().products
    .filter((p) => p.shopId === req.user.shopId && !p.deleted)
    .sort((a, b) => a.name.localeCompare(b.name));
  res.json({ products: list.map(publicProduct) });
});

app.post("/api/products", requireAuth, (req, res) => {
  if (!CAN_WRITE.includes(req.user.role)) return res.status(403).json({ error: "Your role cannot add products" });
  const checked = validateProduct(req.body || {}, req.user.shopId);
  if (checked.errors) return res.status(422).json({ error: "Please fix the highlighted fields", errors: checked.errors });
  try {
    const product = transaction((d) => {
      const now = new Date().toISOString();
      const p = {
        id: newId("p_"), shopId: req.user.shopId, ...checked.value,
        active: true, deleted: false, createdBy: req.user.name, createdAt: now, updatedAt: now,
      };
      d.products.push(p);
      return p;
    });
    res.status(201).json({ product: publicProduct(product) });
  } catch (err) {
    res.status(500).json({ error: "Could not save the product to the database. Please try again." });
  }
});

// Edit by unique ID. Never creates a new record.
app.put("/api/products/:id", requireAuth, (req, res) => {
  if (!CAN_WRITE.includes(req.user.role)) return res.status(403).json({ error: "Your role cannot edit products" });
  const id = req.params.id;
  const existing = db().products.find((p) => p.id === id && p.shopId === req.user.shopId && !p.deleted);
  if (!existing) return res.status(404).json({ error: "Product not found" });
  const checked = validateProduct(req.body || {}, req.user.shopId, id);
  if (checked.errors) return res.status(422).json({ error: "Please fix the highlighted fields", errors: checked.errors });
  try {
    const product = transaction((d) => {
      const p = d.products.find((x) => x.id === id && x.shopId === req.user.shopId);
      Object.assign(p, checked.value, { updatedAt: new Date().toISOString(), updatedBy: req.user.name });
      return p;
    });
    res.json({ product: publicProduct(product), message: "Product updated successfully." });
  } catch (err) {
    res.status(500).json({ error: "Could not update the product in the database. Your changes were not saved." });
  }
});

// Activate / deactivate a product. Persisted to the database so it survives refresh and logout.
app.patch("/api/products/:id/active", requireAuth, (req, res) => {
  if (!CAN_WRITE.includes(req.user.role)) return res.status(403).json({ error: "Your role cannot change product status" });
  const id = req.params.id;
  const existing = db().products.find((p) => p.id === id && p.shopId === req.user.shopId && !p.deleted);
  if (!existing) return res.status(404).json({ error: "Product not found" });
  const active = req.body?.active === true;
  try {
    const product = transaction((d) => {
      const p = d.products.find((x) => x.id === id && x.shopId === req.user.shopId);
      p.active = active;
      p.updatedAt = new Date().toISOString();
      p.updatedBy = req.user.name;
      return p;
    });
    res.json({ product: publicProduct(product), message: active ? "Product activated." : "Product deactivated." });
  } catch (err) {
    res.status(500).json({ error: "Could not update the product status in the database." });
  }
});

// Soft delete keeps history intact. Records are never physically removed.
app.delete("/api/products/:id", requireAuth, (req, res) => {
  if (!["Owner", "Manager"].includes(req.user.role)) return res.status(403).json({ error: "Only Owner or Manager can delete products" });
  const id = req.params.id;
  const exists = db().products.find((p) => p.id === id && p.shopId === req.user.shopId && !p.deleted);
  if (!exists) return res.status(404).json({ error: "Product not found" });
  transaction((d) => {
    const p = d.products.find((x) => x.id === id);
    p.deleted = true; p.active = false; p.deletedAt = new Date().toISOString();
  });
  res.json({ ok: true });
});

app.get("/api/health", (req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`RSMS API running on http://localhost:${PORT}`);
});