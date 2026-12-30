/**
 * Central store for the client‑side application.
 * Data is persisted in `localStorage` so it survives page reloads,
 * logout/login and even browser restarts.
 *
 * The store is initialized once on first load.  If no data exists,
 * a small demo catalogue of products is inserted **only once**.
 * An `appInitialized` flag is saved in localStorage to prevent the
 * demo data from being re‑added on every login.
 *
 * All CRUD operations should go through the server API so that the
 * backend (Node/Express) stays the single source of truth.  The
 * store only mirrors what the backend returns.
 */
const Store = (() => {
  const STORAGE_KEY = 'rsms_store';
  const INIT_FLAG_KEY = 'rsms_app_initialized';

  // Load the whole store object from localStorage, or create a fresh one.
  function load() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch (e) {
        console.error('Failed to parse store JSON, resetting.', e);
        localStorage.removeItem(STORAGE_KEY);
      }
    }
    return { users: [], products: [], customers: [], transactions: [] };
  }

  // Persist the current store back to localStorage.
  function save(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  // Insert demo products only once – on the very first run of the app.
  function maybeInsertDemoProducts(state) {
    const alreadyInit = localStorage.getItem(INIT_FLAG_KEY);
    if (alreadyInit) return; // demo data already added earlier

    // ---- DEMO PRODUCTS (the 5 that were re‑appearing) ----
    const demoProducts = [
      {
        id: crypto.randomUUID(),
        name: 'Demo Product 1',
        sku: 'DP-001',
        price: 10.0,
        stock: 100,
        category: 'Demo',
        description: 'First demo product',
      },
      {
        id: crypto.randomUUID(),
        name: 'Demo Product 2',
        sku: 'DP-002',
        price: 15.5,
        stock: 80,
        category: 'Demo',
        description: 'Second demo product',
      },
      {
        id: crypto.randomUUID(),
        name: 'Demo Product 3',
        sku: 'DP-003',
        price: 7.25,
        stock: 150,
        category: 'Demo',
        description: 'Third demo product',
      },
      {
        id: crypto.randomUUID(),
        name: 'Demo Product 4',
        sku: 'DP-004',
        price: 12.0,
        stock: 60,
        category: 'Demo',
        description: 'Fourth demo product',
      },
      {
        id: crypto.randomUUID(),
        name: 'Demo Product 5',
        sku: 'DP-005',
        price: 20.0,
        stock: 30,
        category: 'Demo',
        description: 'Fifth demo product',
      },
    ];
    // Append to any existing products
    state.products = state.products.concat(demoProducts);
    // Mark that the demo data has been seeded.
    localStorage.setItem(INIT_FLAG_KEY, 'true');
  }

  // Public API ----------------------------------------------------
  const state = load();
  maybeInsertDemoProducts(state); // ensure demo data only once
  save(state); // make sure the store is written back after possible seeding

  return {
    /** Get a shallow copy of the entire store (read‑only). */
    getAll() {
      return JSON.parse(JSON.stringify(state));
    },

    /** Get only the products array. */
    getProducts() {
      return state.products.map(p => ({ ...p }));
    },

    /** Replace the whole products array (used after a fetch from server). */
    setProducts(products) {
      state.products = products.map(p => ({ ...p }));
      save(state);
    },

    /** Add a new product (called after a successful POST to the server). */
    addProduct(product) {
      state.products.push({ ...product });
      save(state);
    },

    /** Update an existing product by id. */
    updateProduct(updated) {
      const idx = state.products.findIndex(p => p.id === updated.id);
      if (idx !== -1) {
        state.products[idx] = { ...updated };
        save(state);
      }
    },

    /** Permanently delete a product by id. */
    deleteProduct(id) {
      const before = state.products.length;
      state.products = state.products.filter(p => p.id !== id);
      if (state.products.length !== before) {
        save(state);
        return true;
      }
      return false;
    },

    /** Utility to clear everything – used only in dev / test environments. */
    clearAll() {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(INIT_FLAG_KEY);
    },
  };
})();

export default Store;