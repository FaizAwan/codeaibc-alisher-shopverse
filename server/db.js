const fs = require('fs');
const path = require('path');
const DB_FILE = path.join(__dirname, 'data.json');

// Ensure the data file exists
if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify({ users: [], products: [] }, null, 2));
}

// Helper to read the whole DB
function readDB() {
  const raw = fs.readFileSync(DB_FILE, 'utf-8');
  return JSON.parse(raw);
}

// Helper to write the whole DB
function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// ---------- USER HANDLING ----------
function findUserByEmail(email) {
  const db = readDB();
  return db.users.find(u => u.email === email);
}

function createUser(email, passwordHash, role) {
  const db = readDB();
  const id = Date.now().toString(); // simple unique id
  const user = { id, email, passwordHash, role };
  db.users.push(user);
  writeDB(db);
  return user;
}

// ---------- PRODUCT HANDLING ----------
function getProductsByUserId(userId) {
  const db = readDB();
  return db.products.filter(p => p.ownerId === userId);
}

function addProduct(product) {
  const db = readDB();
  const newProduct = { ...product, id: Date.now().toString() };
  db.products.push(newProduct);
  writeDB(db);
  return newProduct;
}

function updateProduct(productId, updates, userId) {
  const db = readDB();
  const idx = db.products.findIndex(p => p.id === productId && p.ownerId === userId);
  if (idx === -1) return null;
  db.products[idx] = { ...db.products[idx], ...updates };
  writeDB(db);
  return db.products[idx];
}

function deleteProduct(productId, userId) {
  const db = readDB();
  const before = db.products.length;
  db.products = db.products.filter(p => !(p.id === productId && p.ownerId === userId));
  const after = db.products.length;
  writeDB(db);
  return before !== after;
}

function toggleProductActive(productId, userId) {
  const db = readDB();
  const product = db.products.find(p => p.id === productId && p.ownerId === userId);
  if (!product) return null;
  product.active = !product.active;
  writeDB(db);
  return product;
}

// Export API
module.exports = {
  findUserByEmail,
  createUser,
  getProductsByUserId,
  addProduct,
  updateProduct,
  deleteProduct,
  toggleProductActive,
};