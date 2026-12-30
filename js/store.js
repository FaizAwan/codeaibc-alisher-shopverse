/**
 * Simple client‑side store using localStorage.
 * Stores data for the demo app (products, parties, sales, etc.).
 * All data is kept as JSON strings under a single key "rsms_store".
 */

const STORE_KEY = "rsms_store";

/**
 * Get the whole store object, creating an empty one if none exists.
 * @returns {object}
 */
function getStore() {
  const raw = localStorage.getItem(STORE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {
      // Corrupt data – reset
      localStorage.removeItem(STORE_KEY);
    }
  }
  const empty = {
    products: [],
    parties: [],
    sales: [],
    purchases: [],
    expenses: [],
    settings: {
      theme: "light",
    },
  };
  localStorage.setItem(STORE_KEY, JSON.stringify(empty));
  return empty;
}

/**
 * Save the whole store object back to localStorage.
 * @param {object} store
 */
function setStore(store) {
  localStorage.setItem(STORE_KEY, JSON.stringify(store));
}

/**
 * Generic CRUD helpers.
 */
export const store = {
  // Products
  getProducts() {
    return getStore().products.slice();
  },
  addProduct(product) {
    const storeData = getStore();
    product.id = Date.now();
    storeData.products.push(product);
    setStore(storeData);
    return product;
  },
  updateProduct(id, updates) {
    const storeData = getStore();
    const prod = storeData.products.find((p) => p.id === id);
    if (!prod) throw new Error("Product not found");
    Object.assign(prod, updates);
    setStore(storeData);
    return prod;
  },
  deleteProduct(id) {
    const storeData = getStore();
    storeData.products = storeData.products.filter((p) => p.id !== id);
    setStore(storeData);
  },

  // Parties (customers / suppliers)
  getParties() {
    return getStore().parties.slice();
  },
  addParty(party) {
    const storeData = getStore();
    party.id = Date.now();
    storeData.parties.push(party);
    setStore(storeData);
    return party;
  },
  updateParty(id, updates) {
    const storeData = getStore();
    const p = storeData.parties.find((pt) => pt.id === id);
    if (!p) throw new Error("Party not found");
    Object.assign(p, updates);
    setStore(storeData);
    return p;
  },
  deleteParty(id) {
    const storeData = getStore();
    storeData.parties = storeData.parties.filter((pt) => pt.id !== id);
    setStore(storeData);
  },

  // Sales
  getSales() {
    return getStore().sales.slice();
  },
  addSale(sale) {
    const storeData = getStore();
    sale.id = Date.now();
    sale.date = new Date().toISOString();
    storeData.sales.push(sale);
    setStore(storeData);
    return sale;
  },

  // Purchases
  getPurchases() {
    return getStore().purchases.slice();
  },
  addPurchase(purchase) {
    const storeData = getStore();
    purchase.id = Date.now();
    purchase.date = new Date().toISOString();
    storeData.purchases.push(purchase);
    setStore(storeData);
    return purchase;
  },

  // Expenses
  getExpenses() {
    return getStore().expenses.slice();
  },
  addExpense(expense) {
    const storeData = getStore();
    expense.id = Date.now();
    expense.date = new Date().toISOString();
    storeData.expenses.push(expense);
    setStore(storeData);
    return expense;
  },

  // Settings
  getSettings() {
    return getStore().settings;
  },
  updateSettings(updates) {
    const storeData = getStore();
    Object.assign(storeData.settings, updates);
    setStore(storeData);
    return storeData.settings;
  },

  // Utility – clear all data (used in dev)
  clearAll() {
    localStorage.removeItem(STORE_KEY);
  },
};