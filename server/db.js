// Persistent database layer. Data is written to data/db.json with an atomic
// write (temp file + rename) so a crash can never leave a half-written file.
// Every product is stored with a shopId, so each shop only sees its own records.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

const seed = () => ({
  shops: [{ id: "shop1", name: "Al-Noor General Store" }],
  users: [
    { id: "u1", shopId: "shop1", name: "Owner Account", email: "owner@rsms.pk", password: "Owner@123", role: "Owner", active: true },
    { id: "u2", shopId: "shop1", name: "Ali Cashier", email: "cashier@rsms.pk", password: "Cashier@123", role: "Cashier", active: true },
  ],
  sessions: {},
  categories: [
    { id: "c1", shopId: "shop1", name: "Grocery" },
    { id: "c2", shopId: "shop1", name: "Beverages" },
    { id: "c3", shopId: "shop1", name: "Personal Care" },
  ],
  products: [],
  counters: { product: 0 },
});

let state = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function load() {
  ensureDir();
  if (!fs.existsSync(DB_FILE)) {
    state = seed();
    save();
    return state;
  }
  // A corrupt file must not be silently replaced by the seed (that would lose data).
  state = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  return state;
}

// Atomic write: write to a temp file, then rename over the real file.
export function save() {
  ensureDir();
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmp, DB_FILE);
}

export function db() {
  if (!state) load();
  return state;
}

// Runs fn on a copy of the data. Only commits to disk if fn succeeds.
export function transaction(fn) {
  const work = db();
  const snapshot = JSON.parse(JSON.stringify(work));
  try {
    const result = fn(work);
    save();
    return result;
  } catch (err) {
    state = snapshot;
    throw err;
  }
}

export function newId(prefix) {
  return prefix + crypto.randomBytes(8).toString("hex");
}