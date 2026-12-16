import api from "../js/api.js";
import ui from "../js/ui.js";

const STORE_KEY = "rsms_store";

/**
 * Central store handling products and user session.
 * All product data is the authoritative source from the backend.
 * The store mirrors the data in localStorage only for quick UI access;
 * it never overwrites the backend data.
 */
class Store {
  constructor() {
    this.state = {
      user: null, // { id, email, name, token }
      products: [], // products belonging to the logged‑in user
    };
    this._loadFromLocalStorage();
  }

  /* ------------------------------------------------------------------ *
   *  Session handling
   * ------------------------------------------------------------------ */
  setUser(user) {
    this.state.user = user;
    this._saveToLocalStorage();
  }

  clearUser() {
    this.state.user = null;
    this.state.products = [];
    this._saveToLocalStorage();
  }

  isLoggedIn() {
    return !!this.state.user;
  }

  getUserId() {
    return this.state.user?.id;
  }

  /* ------------------------------------------------------------------ *
   *  Product CRUD – always talk to the server first
   * ------------------------------------------------------------------ */
  async loadProducts() {
    if (!this.isLoggedIn()) {
      this.state.products = [];
      this._saveToLocalStorage();
      return;
    }

    try {
      const products = await api.get("/products", {
        params: { userId: this.getUserId() },
      });
      // Server returns only this user's products – no need to filter further
      this.state.products = products;
      this._saveToLocalStorage();
    } catch (err) {
      ui.toast("Unable to load products. Check the server.", "error");
      console.error(err);
    }
  }

  async addProduct(product) {
    if (!this.isLoggedIn()) throw new Error("Not authenticated");
    try {
      const saved = await api.post("/products", {
        ...product,
        userId: this.getUserId(),
      });
      this.state.products.push(saved);
      this._saveToLocalStorage();
      return saved;
    } catch (err) {
      ui.toast("Failed to add product.", "error");
      console.error(err);
      throw err;
    }
  }

  async editProduct(id, updates) {
    if (!this.isLoggedIn()) throw new Error("Not authenticated");
    try {
      const updated = await api.put(`/products/${id}`, {
        ...updates,
        userId: this.getUserId(),
      });
      const idx = this.state.products.findIndex((p) => p.id === id);
      if (idx !== -1) this.state.products[idx] = updated;
      this._saveToLocalStorage();
      return updated;
    } catch (err) {
      ui.toast("Failed to update product.", "error");
      console.error(err);
      throw err;
    }
  }

  async deleteProduct(id) {
    if (!this.isLoggedIn()) throw new Error("Not authenticated");
    try {
      await api.delete(`/products/${id}`, {
        params: { userId: this.getUserId() },
      });
      this.state.products = this.state.products.filter((p) => p.id !== id);
      this._saveToLocalStorage();
    } catch (err) {
      ui.toast("Failed to delete product.", "error");
      console.error(err);
      throw err;
    }
  }

  async toggleProduct(id, active) {
    if (!this.isLoggedIn()) throw new Error("Not authenticated");
    try {
      const updated = await api.patch(`/products/${id}`, {
        active,
        userId: this.getUserId(),
      });
      const idx = this.state.products.findIndex((p) => p.id === id);
      if (idx !== -1) this.state.products[idx] = updated;
      this._saveToLocalStorage();
      return updated;
    } catch (err) {
      ui.toast("Failed to change product status.", "error");
      console.error(err);
      throw err;
    }
  }

  /* ------------------------------------------------------------------ *
   *  Local storage mirroring (read‑only for UI speed)
   * ------------------------------------------------------------------ */
  _saveToLocalStorage() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(this.state));
    } catch (e) {
      console.warn("Unable to write store to localStorage", e);
    }
  }

  _loadFromLocalStorage() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.state = {
          user: parsed.user || null,
          products: parsed.products || [],
        };
      }
    } catch (e) {
      console.warn("Unable to read store from localStorage", e);
    }
  }

  /* ------------------------------------------------------------------ *
   *  Helpers used by UI
   * ------------------------------------------------------------------ */
  getProducts() {
    return this.state.products.slice(); // return a copy
  }
}

/* Export a singleton */
const store = new Store();
export default store;