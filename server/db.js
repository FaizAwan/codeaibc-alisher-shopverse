// RSMS API storage: a simple persistent JSON database (server/data.json).
// Provides db(), transaction(), newId() and load() used by server/index.js.
const fs = require('fs');
const path = require('path');
const DB_FILE = path.join(__dirname, 'data.json');

const SEED = {
  sessions: {},
  users: [
    { id: 'u1', shopId: 'shop1', name: 'Ahmed Raza', email: 'owner@rsms.pk', password: 'Owner@123', role: 'Owner', active: true },
    { id: 'u2', shopId: 'shop1', name: 'Bilal Khan', email: 'cashier@rsms.pk', password: 'Cashier@123', role: 'Cashier', active: true },
  ],
  categories: [],
  products: [],
};

let data = null;

function load() {
  if (fs.existsSync(DB_FILE)) {
    try {
      data = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
    } catch {
      data = null;
    }
  }
  if (!data) {
    data = JSON.parse(JSON.stringify(SEED));
    persist();
  }
  // Ensure every section exists even if the file is from an older version.
  for (const key of Object.keys(SEED)) {
    if (data[key] === undefined) data[key] = JSON.parse(JSON.stringify(SEED[key]));
  }
  return data;
}

function persist() {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// Read-only snapshot for checks.
function db() {
  if (!data) load();
  return data;
}

// Atomic-style write: mutate the object inside the callback, then persist once.
function transaction(fn) {
  const result = fn(data);
  persist();
  return result;
}

function newId(prefix = 'id_') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

module.exports = { load, db, transaction, newId };