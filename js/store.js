/* Store module – central point for all data operations.
   All product actions are now persisted to the backend API.
   The store keeps an in‑memory cache that mirrors the server state.
*/

import { api } from "./api.js";
import { showToast } from "./ui.js";

let currentUser = null; // { id, email, role, token? }
let productsCache = [];

// ---------- AUTH ----------
export function setUser(user) {
  currentUser = user;
  // Persist user in localStorage so the session survives refresh
  localStorage.setItem("rsms_user", JSON.stringify(user));
}

export function getUser() {
  if (!currentUser) {
    const stored = localStorage.getItem("rsms_user");
    if (stored) currentUser = JSON.parse(stored);
  }
  return currentUser;
}

export function clearUser() {
  currentUser = null;
  localStorage.removeItem("rsms_user");
}

// ---------- PRODUCT CACHE ----------
export function setProducts(products) {
  productsCache = products;
  // Keep a shallow copy in localStorage for quick offline reads
  localStorage.setItem("rsms_products", JSON.stringify(products));
}

export function getProducts() {
  if (productsCache.length) return productsCache;
  const stored = localStorage.getItem("rsms_products");
  if (stored) {
    productsCache = JSON.parse(stored);
    return productsCache;
  }
  return [];
}

// ---------- API CALLS ----------
export async function loadProducts() {
  if (!currentUser) {
    setProducts([]);
    return [];
  }
  try {
    const data = await api.get(`/products?ownerId=${currentUser.id}`);
    setProducts(data);
    return data;
  } catch (err) {
    showToast("Failed to load products.", "error");
    throw err;
  }
}

export async function addProduct(product) {
  if (!currentUser) throw new Error("Not authenticated");
  const payload = { ...product, ownerId: currentUser.id };
  const created = await api.post("/products", payload);
  // Refresh cache from server to ensure IDs are correct
  await loadProducts();
  return created;
}

export async function editProduct(productId, updates) {
  if (!currentUser) throw new Error("Not authenticated");
  const updated = await api.put(`/products/${productId}`, {
    ...updates,
    ownerId: currentUser.id,
  });
  await loadProducts();
  return updated;
}

export async function deleteProduct(productId) {
  if (!currentUser) throw new Error("Not authenticated");
  await api.delete(`/products/${productId}?ownerId=${currentUser.id}`);
  await loadProducts();
}

export async function toggleProduct(productId) {
  if (!currentUser) throw new Error("Not authenticated");
  await api.patch(`/products/${productId}/toggle`, {
    ownerId: currentUser.id,
  });
  await loadProducts();
}