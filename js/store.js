/**
 * Store module – a simple wrapper around localStorage that mimics a tiny DB.
 * It loads data from localStorage (or initializes it on first run) and
 * provides getters/setters for the main collections used by the app.
 *
 * Collections:
 * - users
 * - products
 * - parties
 * - sales
 * - purchases
 * - expenses
 * - khata (customer ledger)
 *
 * The store is persisted on every write, so data survives page refresh,
 * logout/login and browser restarts.
 *
 * NOTE: This store is the only persistence layer in the live preview.
 * In a real deployment you would replace it with proper API calls to a
 * backend database (PostgreSQL, MySQL, etc.).
 */

const Store = (() => {
  const STORAGE_KEY = "rsms_store";

  // Default demo data – ONLY inserted on first run.
  const DEFAULT_DATA = {
    users: [
      {
        id: 1,
        username: "admin",
        passwordHash: "admin", // In real app use proper hashing
        role: "admin",
      },
    ],
    products: [
      // NOTE: These demo products are inserted ONLY once.
      // If you need initial products, add them here.
      // Example:
      // { id: 1, name: "Demo Product", price: 10, stock: 100 }
    ],
    parties: [],
    sales: [],
    purchases: [],
    expenses: [],
    khata: [], // customer ledger entries
    settings: {
      appInitialized: false, // flag to avoid re‑inserting demo data
    },
  };

  // Load existing data or initialise with defaults
  function loadStore() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        // Ensure the flag exists
        if (!parsed.settings) parsed.settings = { appInitialized: false };
        return parsed;
      } catch (e) {
        console.error("Failed to parse store, resetting:", e);
        localStorage.removeItem(STORAGE_KEY);
      }
    }
    // First time – store defaults
    const initStore = { ...DEFAULT_DATA };
    saveStore(initStore);
    return initStore;
  }

  // Persist the whole store object
  function saveStore(data) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  // Internal mutable state
  const state = loadStore();

  // Insert demo data only once (first login after fresh install)
  function ensureDemoData() {
    if (!state.settings.appInitialized) {
      // Insert any required demo products here if needed in the future
      // Example:
      // state.products.push({ id: 1, name: "Sample Item", price: 5, stock: 50 });
      state.settings.appInitialized = true;
      saveStore(state);
    }
  }

  // Public API
  return {
    // Call once after login to guarantee demo data is present only once
    init: () => {
      ensureDemoData();
    },

    // Generic getters
    getUsers: () => state.users,
    getProducts: () => state.products,
    getParties: () => state.parties,
    getSales: () => state.sales,
    getPurchases: () => state.purchases,
    getExpenses: () => state.expenses,
    getKhata: () => state.khata,

    // CRUD for products
    addProduct: (product) => {
      product.id = Date.now(); // simple unique id
      state.products.push(product);
      saveStore(state);
      return product;
    },

    updateProduct: (updated) => {
      const idx = state.products.findIndex((p) => p.id === updated.id);
      if (idx >= 0) {
        state.products[idx] = { ...state.products[idx], ...updated };
        saveStore(state);
        return true;
      }
      return false;
    },

    deleteProduct: (productId) => {
      const initialLen = state.products.length;
      state.products = state.products.filter((p) => p.id !== productId);
      // Also remove any related ledger entries to keep data consistent
      state.sales = state.sales.filter((s) => s.productId !== productId);
      state.purchases = state.purchases.filter((p) => p.productId !== productId);
      saveStore(state);
      return state.products.length < initialLen;
    },

    // CRUD for parties (customers/suppliers)
    addParty: (party) => {
      party.id = Date.now();
      state.parties.push(party);
      saveStore(state);
      return party;
    },

    updateParty: (updated) => {
      const idx = state.parties.findIndex((p) => p.id === updated.id);
      if (idx >= 0) {
        state.parties[idx] = { ...state.parties[idx], ...updated };
        saveStore(state);
        return true;
      }
      return false;
    },

    deleteParty: (partyId) => {
      const initialLen = state.parties.length;
      state.parties = state.parties.filter((p) => p.id !== partyId);
      // Remove associated khata entries
      state.khata = state.khata.filter((k) => k.partyId !== partyId);
      saveStore(state);
      return state.parties.length < initialLen;
    },

    // Generic save for other collections (used by sales, purchases, etc.)
    save: () => {
      saveStore(state);
    },

    // Direct access for advanced usage (read‑only)
    _raw: () => JSON.parse(JSON.stringify(state)),
  };
})();

// Initialise store when the script loads (so demo data is only added once)
Store.init();

export default Store;