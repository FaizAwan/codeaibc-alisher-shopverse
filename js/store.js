/**
 * Simple in‑memory store with Pub/Sub for the RSMS front‑end.
 * It keeps a shallow copy of the whole state object and notifies
 * subscribers whenever a part of the state changes.
 *
 * Usage:
 *   import { store } from "./store.js";
 *   const unsub = store.subscribe((newState) => { … });
 *   store.set({ products, parties });
 *   unsub(); // stop listening
 */

class Store {
  constructor(initialState = {}) {
    this.state = { ...initialState };
    this.listeners = new Set();
  }

  /**
   * Get a shallow copy of the current state.
   * @returns {object}
   */
  get() {
    return { ...this.state };
  }

  /**
   * Merge the provided partial state into the existing one
   * and notify all subscribers.
   * @param {object} partial
   */
  set(partial) {
    this.state = { ...this.state, ...partial };
    this.notify();
  }

  /**
   * Replace the whole state (useful on logout or reset).
   * @param {object} newState
   */
  replace(newState) {
    this.state = { ...newState };
    this.notify();
  }

  /**
   * Subscribe to state changes.
   * @param {(state: object) => void} listener
   * @returns {() => void} Unsubscribe function
   */
  subscribe(listener) {
    this.listeners.add(listener);
    // call immediately with current state
    listener(this.get());
    return () => this.listeners.delete(listener);
  }

  /**
   * Notify all listeners with a fresh copy of the state.
   * @private
   */
  notify() {
    const snapshot = this.get();
    this.listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch (e) {
        console.error("Store listener error:", e);
      }
    });
  }
}

// Export a singleton store instance used across the app
export const store = new Store({
  // initial shape – can be extended by pages
  user: null,
  products: [],
  parties: [],
  sales: [],
  purchases: [],
  expenses: [],
  settings: {},
});