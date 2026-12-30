/**
 * Simple client‑side store that persists data in `localStorage`.
 * It loads the whole application state from `localStorage` on first use,
 * provides helper methods to read/write the store, and ensures that default
 * demo products are only inserted once (first‑time setup).
 *
 * The store shape (relevant parts):
 * {
 *   initialized: true,          // flag set after first‑time seed runs
 *   products: [ { id, name, price, ... }, ... ],
 *   users: [ { id, username, role, ... }, ... ],
 *   // ...other collections
 * }
 */

const STORAGE_KEY = "rsms_store";

/**
 * Returns the raw store object from localStorage.
 * If none exists, creates an empty skeleton.
 */
function loadStore() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch (e) {
      console.error("Corrupt store data, resetting:", e);
    }
  }
  return { initialized: false, products: [], users: [] };
}

/**
 * Persists the given store object back to localStorage.
 * @param {object} store
 */
function saveStore(store) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

/**
 * Returns the current store (read‑only). Use `updateStore` to modify.
 */
export function getStore() {
  return loadStore();
}

/**
 * Updates the store via a callback and saves it.
 * The callback receives a mutable draft of the store.
 * @param {function(object):void} updater
 */
export function updateStore(updater) {
  const store = loadStore();
  updater(store);
  saveStore(store);
}

/**
 * First‑time seed logic.
 * If `store.initialized` is false, we insert a small set of demo products
 * and then mark the store as initialized so they are not recreated on
 * subsequent logins or page reloads.
 */
export function seedIfNeeded() {
  const store = loadStore();
  if (!store.initialized) {
    // Demo products – these can be removed by the user permanently.
    const demoProducts = [
      { id: generateId(), name: "Demo Pen", price: 1.5, category: "Stationery", stock: 100 },
      { id: generateId(), name: "Demo Notebook", price: 3.0, category: "Stationery", stock: 80 },
      { id: generateId(), name: "Demo Coffee Mug", price: 5.0, category: "Kitchenware", stock: 50 },
      { id: generateId(), name: "Demo USB Cable", price: 2.5, category: "Electronics", stock: 120 },
      { id: generateId(), name: "Demo Water Bottle", price: 4.0, category: "Sports", stock: 70 },
    ];
    store.products.push(...demoProducts);
    store.initialized = true;
    saveStore(store);
    console.info("Demo products seeded.");
  }
}

/**
 * Simple incremental ID generator (non‑secure, fine for demo/local storage).
 */
function generateId() {
  // Use current timestamp + random to avoid collisions.
  return `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

/**
 * Helper to permanently delete a product by its ID.
 * Returns true if a product was removed, false otherwise.
 * @param {string} productId
 */
export function deleteProduct(productId) {
  let removed = false;
  updateStore((store) => {
    const index = store.products.findIndex((p) => p.id === productId);
    if (index !== -1) {
      store.products.splice(index, 1);
      removed = true;
    }
  });
  return removed;
}