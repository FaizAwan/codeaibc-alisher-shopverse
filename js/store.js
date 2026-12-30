/**
 * Simple in-memory store with persistence to localStorage.
 * Used for demo data like parties, products, purchases, etc.
 * All data is stored under a single key "rsms_store".
 */

const STORAGE_KEY = "rsms_store";

/**
 * Default empty state.
 */
const defaultState = {
  parties: [],      // customers and suppliers
  products: [],     // inventory items
  purchases: [],    // purchase records
  sales: [],        // sales records
  expenses: [],     // expense entries
  settings: {
    theme: "light",
  },
};

/**
 * Load the entire store from localStorage.
 * Returns a deep clone to avoid accidental mutations.
 */
function loadStore() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return { ...defaultState };
  }
  try {
    const parsed = JSON.parse(raw);
    return { ...defaultState, ...parsed };
  } catch {
    // Corrupted data – reset
    localStorage.removeItem(STORAGE_KEY);
    return { ...defaultState };
  }
}

/**
 * Save the entire store to localStorage.
 * @param {object} state Full state object
 */
function saveStore(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

/**
 * Public API – provides CRUD helpers for each entity type.
 */
export const store = {
  // Parties
  getParties() {
    return loadStore().parties.slice();
  },
  addParty(party) {
    const state = loadStore();
    party.id = Date.now();
    state.parties.push(party);
    saveStore(state);
    return party;
  },
  updateParty(updated) {
    const state = loadStore();
    const idx = state.parties.findIndex((p) => p.id === updated.id);
    if (idx !== -1) {
      state.parties[idx] = { ...state.parties[idx], ...updated };
      saveStore(state);
      return state.parties[idx];
    }
    return null;
  },
  deleteParty(id) {
    const state = loadStore();
    state.parties = state.parties.filter((p) => p.id !== id);
    saveStore(state);
  },

  // Products
  getProducts() {
    return loadStore().products.slice();
  },
  addProduct(product) {
    const state = loadStore();
    product.id = Date.now();
    product.stock = Number(product.stock) || 0;
    state.products.push(product);
    saveStore(state);
    return product;
  },
  updateProduct(updated) {
    const state = loadStore();
    const idx = state.products.findIndex((p) => p.id === updated.id);
    if (idx !== -1) {
      state.products[idx] = { ...state.products[idx], ...updated };
      saveStore(state);
      return state.products[idx];
    }
    return null;
  },
  deleteProduct(id) {
    const state = loadStore();
    state.products = state.products.filter((p) => p.id !== id);
    saveStore(state);
  },

  // Purchases
  getPurchases() {
    return loadStore().purchases.slice();
  },
  addPurchase(purchase) {
    const state = loadStore();
    purchase.id = Date.now();
    purchase.date = purchase.date || new Date().toISOString();
    state.purchases.push(purchase);
    // Update product stock
    const prod = state.products.find((p) => p.id === purchase.productId);
    if (prod) {
      prod.stock = (Number(prod.stock) || 0) + Number(purchase.quantity);
    }
    saveStore(state);
    return purchase;
  },

  // Sales
  getSales() {
    return loadStore().sales.slice();
  },
  addSale(sale) {
    const state = loadStore();
    sale.id = Date.now();
    sale.date = sale.date || new Date().toISOString();
    state.sales.push(sale);
    // Decrease product stock
    const prod = state.products.find((p) => p.id === sale.productId);
    if (prod) {
      prod.stock = (Number(prod.stock) || 0) - Number(sale.quantity);
    }
    saveStore(state);
    return sale;
  },

  // Expenses
  getExpenses() {
    return loadStore().expenses.slice();
  },
  addExpense(expense) {
    const state = loadStore();
    expense.id = Date.now();
    expense.date = expense.date || new Date().toISOString();
    state.expenses.push(expense);
    saveStore(state);
    return expense;
  },

  // Settings
  getSettings() {
    return loadStore().settings;
  },
  updateSettings(newSettings) {
    const state = loadStore();
    state.settings = { ...state.settings, ...newSettings };
    saveStore(state);
    return state.settings;
  },

  // Utility – clear everything (used for demo reset)
  clearAll() {
    localStorage.removeItem(STORAGE_KEY);
  },
};