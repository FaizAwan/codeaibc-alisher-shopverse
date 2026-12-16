import { API_BASE } from "./api.js";
import { toastSuccess, toastError } from "./ui.js";

const store = {
  user: null,
  products: [],
  parties: [],
  settings: {},
  isLoading: false,
  error: null,
};

async function fetchProducts() {
  if (!store.user) return;
  store.isLoading = true;
  try {
    const res = await fetch(`${API_BASE}/products?shopId=${store.user.id}`);
    if (!res.ok) throw new Error(`Failed to load products: ${res.status}`);
    const data = await res.json();
    store.products = data;
    localStorage.setItem("products", JSON.stringify(data));
  } catch (e) {
    store.error = e.message;
    toastError(e.message);
  } finally {
    store.isLoading = false;
  }
}

async function addProduct(product) {
  if (!store.user) throw new Error("No user logged in");
  const payload = { ...product, shopId: store.user.id };
  const res = await fetch(`${API_BASE}/products`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Add failed: ${res.status}`);
  const newProd = await res.json();
  store.products.push(newProd);
  localStorage.setItem("products", JSON.stringify(store.products));
  toastSuccess("Product added");
  return newProd;
}

async function editProduct(id, updates) {
  if (!store.user) throw new Error("No user logged in");
  const res = await fetch(`${API_BASE}/products/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...updates, shopId: store.user.id }),
  });
  if (!res.ok) throw new Error(`Edit failed: ${res.status}`);
  const updated = await res.json();
  const idx = store.products.findIndex((p) => p.id === id);
  if (idx !== -1) store.products[idx] = updated;
  localStorage.setItem("products", JSON.stringify(store.products));
  toastSuccess("Product updated");
  return updated;
}

async function deleteProduct(id) {
  if (!store.user) throw new Error("No user logged in");
  const res = await fetch(`${API_BASE}/products/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
  store.products = store.products.filter((p) => p.id !== id);
  localStorage.setItem("products", JSON.stringify(store.products));
  toastSuccess("Product deleted");
}

async function toggleProduct(id, active) {
  if (!store.user) throw new Error("No user logged in");
  const res = await fetch(`${API_BASE}/products/${id}/toggle`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ active }),
  });
  if (!res.ok) throw new Error(`Toggle failed: ${res.status}`);
  const updated = await res.json();
  const idx = store.products.findIndex((p) => p.id === id);
  if (idx !== -1) store.products[idx] = updated;
  localStorage.setItem("products", JSON.stringify(store.products));
  toastSuccess(active ? "Activated" : "Deactivated");
}

function loadLocalCache() {
  const prod = localStorage.getItem("products");
  if (prod) store.products = JSON.parse(prod);
}

export default store;
export { fetchProducts, addProduct, editProduct, deleteProduct, toggleProduct, loadLocalCache };