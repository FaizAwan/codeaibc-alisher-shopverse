/**
 * Minimal Express API for RSMS.
 * Provides authentication (handled elsewhere) and CRUD for products.
 * Data persistence is simulated with a JSON file (`data/store.json`) that
 * mirrors the client‑side `localStorage` structure for the live preview.
 */

const express = require("express");
const path = require("path");
const fs = require("fs");
const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, ".."))); // serve static front‑end

const STORE_PATH = path.join(__dirname, "store.json");

// ---------- Helper functions ----------
function loadStore() {
  if (fs.existsSync(STORE_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
    } catch (e) {
      console.error("Failed to parse store.json, resetting:", e);
    }
  }
  return { products: [] };
}

function saveStore(store) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

// ---------- Seed demo products (run once) ----------
function seedDemoProducts() {
  const store = loadStore();
  if (!store._seeded) {
    store.products = [
      { id: "demo-1", name: "Demo Pen", price: 1.5, category: "Stationery", stock: 100 },
      { id: "demo-2", name: "Demo Notebook", price: 3.0, category: "Stationery", stock: 80 },
      { id: "demo-3", name: "Demo Coffee Mug", price: 5.0, category: "Kitchenware", stock: 50 },
      { id: "demo-4", name: "Demo USB Cable", price: 2.5, category: "Electronics", stock: 120 },
      { id: "demo-5", name: "Demo Water Bottle", price: 4.0, category: "Sports", stock: 70 },
    ];
    store._seeded = true;
    saveStore(store);
    console.info("Demo products seeded on server.");
  }
}
seedDemoProducts();

// ---------- API routes ----------
const apiRouter = express.Router();

// GET all products
apiRouter.get("/products", (req, res) => {
  const store = loadStore();
  res.json(store.products);
});

// DELETE a product permanently
apiRouter.delete("/products/:id", (req, res) => {
  const productId = req.params.id;
  const store = loadStore();
  const index = store.products.findIndex((p) => p.id === productId);
  if (index === -1) {
    return res.status(404).json({ message: "Product not found" });
  }
  store.products.splice(index, 1);
  saveStore(store);
  res.json({ message: "Product deleted successfully" });
});

// (Other CRUD routes would go here – omitted for brevity)

app.use("/api", apiRouter);

// Fallback to index.html for SPA routes
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "index.html"));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`RSMS server listening on port ${PORT}`);
});