/* -------------------------------------------------------------
   Central store – persists data in localStorage (acts as the DB)
   ------------------------------------------------------------- */
const Store = (() => {
  const STORAGE_KEY = 'udhaar_store';
  const INIT_FLAG = 'udhaar_initialized';

  // Load existing store or create a new one
  let data = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {
    users: [],
    products: [],
    customers: [],
    transactions: [],
  };

  /** Insert demo products only on first ever run */
  const seedDemoProducts = () => {
    // If the app has been initialized before, skip seeding
    if (localStorage.getItem(INIT_FLAG) === 'true') return;

    const demoProducts = [
      { id: crypto.randomUUID(), name: 'Demo Product A', price: 100, stock: 50 },
      { id: crypto.randomUUID(), name: 'Demo Product B', price: 200, stock: 30 },
      { id: crypto.randomUUID(), name: 'Demo Product C', price: 150, stock: 20 },
      { id: crypto.randomUUID(), name: 'Demo Product D', price: 250, stock: 10 },
      { id: crypto.randomUUID(), name: 'Demo Product E', price: 300, stock: 5 },
    ];
    data.products.push(...demoProducts);
    // Mark that we have seeded once
    localStorage.setItem(INIT_FLAG, 'true');
    _save();
  };

  /** Persist the whole store back to localStorage */
  const _save = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  };

  /** Public API */
  return {
    /** Initialize store – called on app start */
    init() {
      seedDemoProducts();
    },

    /** Products ------------------------------------------------ */
    getProducts() {
      return data.products.slice(); // return a copy
    },
    addProduct(product) {
      product.id = crypto.randomUUID();
      data.products.push(product);
      _save();
      return product;
    },
    /** Delete a product permanently */
    deleteProduct(id) {
      const idx = data.products.findIndex(p => p.id === id);
      if (idx === -1) throw new Error('Product not found');
      data.products.splice(idx, 1);
      _save();
    },
    /** Update a product */
    updateProduct(updated) {
      const idx = data.products.findIndex(p => p.id === updated.id);
      if (idx === -1) throw new Error('Product not found');
      data.products[idx] = { ...data.products[idx], ...updated };
      _save();
    },

    /** Other entities – left unchanged (customers, users, …) */
    // ... getCustomers, addCustomer, etc.
  };
})();

/* Initialise store as soon as the script loads */
Store.init();

/* Export for other modules */
export default Store;