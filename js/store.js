// Data layer. Products are stored on the server database; this module keeps a read cache for the UI.
// Other modules (POS, sales, khata, purchases) still use the local cache. All money in the local
// store is integer paisa. Product prices from the API are rupees and are converted here.
import { uid, todayISO } from "./ui.js";
import { api } from "./api.js";

const KEY = "rsms.v1";
export const LOW_STOCK_THRESHOLD = 5;

const defaults = () => ({
  settings: {
    storeName: "Al-Noor General Store",
    address: "Main Bazaar, Lahore",
    phone: "0300-1234567",
    ntn: "",
    taxRate: 0,
    invoicePrefix: "INV",
    receiptSize: "80mm",
    theme: "light",
    allowNegativeStock: false,
    voidWindowHours: 24,
  },
  users: [
    { id: "u1", name: "Owner Account", email: "owner@rsms.pk", password: "Owner@123", role: "Owner", active: true },
    { id: "u2", name: "Ali Cashier", email: "cashier@rsms.pk", password: "Cashier@123", role: "Cashier", active: true },
    { id: "u3", name: "Usman Manager", email: "manager@rsms.pk", password: "Manager@123", role: "Manager", active: true },
    { id: "u4", name: "Sara Accountant", email: "accounts@rsms.pk", password: "Accounts@123", role: "Accountant", active: true },
  ],
  categories: [
    { id: "c1", name: "Grocery" },
    { id: "c2", name: "Beverages" },
    { id: "c3", name: "Personal Care" },
  ],
  brands: [
    { id: "b1", name: "Generic" },
    { id: "b2", name: "Nestle" },
    { id: "b3", name: "Unilever" },
  ],
  products: [],
  customers: [
    { id: "cu1", name: "Walk-in Customer", phone: "", type: "Retail", openingBalance: 0, creditLimit: 0, active: true },
    { id: "cu2", name: "Ahmed Raza", phone: "0321-5550001", type: "Regular", openingBalance: 0, creditLimit: 500000, active: true },
    { id: "cu3", name: "Fatima Bibi", phone: "0333-7770002", type: "Wholesale", openingBalance: 0, creditLimit: 300000, active: true },
  ],
  suppliers: [
    { id: "s1", name: "Metro Wholesale", phone: "042-111222", openingBalance: 0 },
    { id: "s2", name: "Haji Traders", phone: "042-333444", openingBalance: 0 },
  ],
  sales: [],
  purchases: [],
  payments: [],
  expenses: [],
  expenseCategories: ["Rent", "Electricity", "Salaries", "Transport", "Water & Gas", "Misc"],
  movements: [],
  ledger: [],
  holds: [],
  auditLog: [],
  counters: { INV: 0, PUR: 0, RCP: 0 },
});

let db = null;

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : defaults();
  } catch {
    return defaults();
  }
}

function persist() {
  localStorage.setItem(KEY, JSON.stringify(db));
}

function transaction(fn) {
  const snapshot = JSON.parse(JSON.stringify(db));
  try {
    const result = fn(db);
    persist();
    return result;
  } catch (err) {
    db = snapshot;
    throw err;
  }
}

function nextNumber(prefix) {
  db.counters[prefix] = (db.counters[prefix] || 0) + 1;
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(db.counters[prefix]).padStart(6, "0")}`;
}

function audit(action, detail, user) {
  db.auditLog.unshift({ id: uid("a"), at: new Date().toISOString(), user: user || "system", action, detail });
  if (db.auditLog.length > 500) db.auditLog.length = 500;
}

function ledgerBalance(partyType, partyId) {
  return db.ledger
    .filter((e) => e.partyType === partyType && e.partyId === partyId)
    .reduce((sum, e) => sum + e.debit - e.credit, 0);
}

function addLedger(entry) {
  db.ledger.push({ id: uid("l"), date: new Date().toISOString(), ...entry });
}

function recordMovement(productId, qty, type, reference, user, reason = "") {
  const p = db.products.find((x) => x.id === productId && !x.deleted);
  if (!p) throw new Error("Product not found");
  const previous = p.stock;
  const after = previous + qty;
  if (after < 0 && !db.settings.allowNegativeStock) {
    throw new Error(`Not enough stock for ${p.name} (available ${previous} ${p.unit || "pcs"})`);
  }
  p.stock = after;
  db.movements.unshift({
    id: uid("m"), productId, qty, type, reference, reason: reason || reference,
    previousStock: previous, balanceAfter: after, by: user, at: new Date().toISOString(),
  });
}

// Server product (rupees, sku/sellingPrice) -> UI shape (paisa, code/retailPrice).
function fromServer(p) {
  return {
    id: p.id,
    code: p.sku,
    sku: p.sku,
    barcode: p.barcode || "",
    name: p.name,
    categoryId: p.categoryId || "",
    brandId: p.brandId || "",
    unit: p.unit || "pcs",
    purchasePrice: Math.round(p.purchasePrice * 100),
    retailPrice: Math.round(p.sellingPrice * 100),
    wholesalePrice: Math.round((p.wholesalePrice ?? p.sellingPrice) * 100),
    stock: p.stock,
    minStock: p.minStock ?? 5,
    description: p.description || "",
    imageUrl: p.imageUrl || "",
    expiry: p.expiry || "",
    active: p.active !== false,
    deleted: !!p.deleted,
  };
}

// UI product (paisa) -> server payload (rupees).
function toServer(data) {
  return {
    name: data.name,
    sku: data.code,
    categoryId: data.categoryId,
    description: data.description || "",
    imageUrl: data.imageUrl || "",
    purchasePrice: data.purchasePrice / 100,
    sellingPrice: data.retailPrice / 100,
    stock: data.stock,
  };
}

export function stockStatus(p) {
  if (p.stock <= 0) return "out";
  if (p.stock <= Math.max(LOW_STOCK_THRESHOLD, p.minStock || 0)) return "low";
  return "in";
}

export const store = {
  init() {
    db = load();
    if (!db.settings) db = defaults();
    const d = defaults();
    Object.keys(d).forEach((k) => { if (db[k] === undefined) db[k] = d[k]; });
    persist();
  },

  // Fetches every product and category of the signed-in shop from the database.
  async loadProducts() {
    const { products } = await api("/products");
    db.products = products.map(fromServer);
    const { categories } = await api("/categories");
    db.categories = categories.map((c) => ({ id: c.id, name: c.name }));
    persist();
    return db.products;
  },

  get() { return db; },
  reset() { db = defaults(); persist(); },
  getSettings() { return db.settings; },
  saveSettings(s) { transaction((d) => { d.settings = { ...d.settings, ...s }; }); },

  // ---------- Categories & brands (local) ----------
  saveCategory(data, user) {
    return transaction((d) => {
      if (data.id) Object.assign(d.categories.find((c) => c.id === data.id), data);
      else d.categories.push({ ...data, id: uid("c") });
      audit("category.save", data.name, user);
    });
  },
  deleteCategory(id, user) {
    return transaction((d) => {
      if (d.products.some((p) => p.categoryId === id && !p.deleted)) throw new Error("Category is in use by products");
      d.categories = d.categories.filter((c) => c.id !== id);
      audit("category.delete", id, user);
    });
  },
  saveBrand(data, user) {
    return transaction((d) => {
      if (data.id) Object.assign(d.brands.find((b) => b.id === data.id), data);
      else d.brands.push({ ...data, id: uid("b") });
      audit("brand.save", data.name, user);
    });
  },
  deleteBrand(id, user) {
    return transaction((d) => {
      if (d.products.some((p) => p.brandId === id && !p.deleted)) throw new Error("Brand is in use by products");
      d.brands = d.brands.filter((b) => b.id !== id);
      audit("brand.delete", id, user);
    });
  },

  // ---------- Products (server-backed) ----------
  // Create: cache is updated only after the server confirms the insert.
  async saveProduct(data) {
    if (data.id) return this.updateProduct(data);
    const { product, message } = await api("/products", { method: "POST", body: toServer(data) });
    db.products.push(fromServer(product));
    persist();
    return { product: fromServer(product), message: message || "Product added successfully." };
  },

  // Edit by unique ID. Updates the existing record and never creates a duplicate.
  async updateProduct(data) {
    const { product, message } = await api(`/products/${encodeURIComponent(data.id)}`, { method: "PUT", body: toServer(data) });
    const ui = fromServer(product);
    db.products = db.products.map((p) => (p.id === ui.id ? ui : p));
    persist();
    return { product: ui, message: message || "Product updated successfully." };
  },

  // Soft delete on the server, then removed from the cache.
  async deleteProduct(id) {
    await api(`/products/${encodeURIComponent(id)}`, { method: "DELETE" });
    db.products = db.products.filter((p) => p.id !== id);
    persist();
    return { mode: "soft" };
  },

  // Activate / deactivate by ID (page passes the ID only). Saved to the server first.
  async toggleProduct(id) {
    const current = db.products.find((x) => x.id === id && !x.deleted);
    if (!current) throw new Error("Product not found");
    const { product, message } = await api(`/products/${encodeURIComponent(id)}/active`, {
      method: "PATCH",
      body: { active: !current.active },
    });
    const ui = fromServer(product);
    db.products = db.products.map((p) => (p.id === ui.id ? ui : p));
    persist();
    return { product: ui, message };
  },

  // Relative stock change for local sales and adjustments.
  adjustStock(productId, qty, type, reason, user) {
    return transaction((d) => {
      if (!qty) throw new Error("Quantity cannot be zero");
      if (!reason) throw new Error("A reason is required");
      recordMovement(productId, qty, type, reason, user, reason);
      const p = d.products.find((x) => x.id === productId);
      audit("stock.adjust", `${p.name}: ${qty > 0 ? "+" : ""}${qty} (${type}) - ${reason}`, user);
      return p.stock;
    });
  },

  setStockExact(productId, newQty, reason, user) {
    return transaction((d) => {
      const target = Math.round(Number(newQty));
      if (!Number.isFinite(target) || target < 0) throw new Error("Stock cannot be negative");
      if (!reason) throw new Error("A reason is required");
      const p = d.products.find((x) => x.id === productId && !x.deleted);
      if (!p) throw new Error("Product not found");
      const diff = target - p.stock;
      if (diff === 0) return p.stock;
      recordMovement(productId, diff, "set_exact", reason, user, reason);
      audit("stock.set", `${p.name}: set to ${target} (was ${target - diff}) - ${reason}`, user);
      return p.stock;
    });
  },

  returnStock(productId, qty, reason, user, invoiceNo = "") {
    return transaction((d) => {
      if (qty <= 0) throw new Error("Return quantity must be greater than zero");
      if (!reason) throw new Error("A reason is required");
      recordMovement(productId, qty, "return", invoiceNo ? `Return against ${invoiceNo}` : "Customer return", user, reason);
      const p = d.products.find((x) => x.id === productId);
      audit("stock.return", `${p.name}: +${qty} returned - ${reason}`, user);
      return p.stock;
    });
  },

  // ---------- Customers & suppliers ----------
  saveCustomer(data, user) {
    return transaction((d) => {
      if (data.phone && d.customers.some((c) => c.phone === data.phone && c.id !== data.id)) throw new Error("Another customer already uses this phone number");
      if (data.id) Object.assign(d.customers.find((c) => c.id === data.id), data);
      else d.customers.push({ ...data, id: uid("cu"), active: true });
      audit("customer.save", data.name, user);
    });
  },
  deleteCustomer(id, user) {
    return transaction((d) => {
      if (d.sales.some((s) => s.customerId === id) || d.ledger.some((l) => l.partyId === id)) {
        d.customers.find((c) => c.id === id).active = false;
        audit("customer.deactivate", id, user);
        return "deactivated";
      }
      d.customers = d.customers.filter((c) => c.id !== id);
      audit("customer.delete", id, user);
      return "deleted";
    });
  },
  saveSupplier(data, user) {
    return transaction((d) => {
      if (data.id) Object.assign(d.suppliers.find((s) => s.id === data.id), data);
      else d.suppliers.push({ ...data, id: uid("s") });
      audit("supplier.save", data.name, user);
    });
  },

  saveUser(data, user) {
    return transaction((d) => {
      if (d.users.some((u) => u.email.toLowerCase() === data.email.toLowerCase() && u.id !== data.id)) throw new Error("Email already in use");
      if (data.id) {
        const u = d.users.find((x) => x.id === data.id);
        const pwd = data.password ? data.password : u.password;
        Object.assign(u, data, { password: pwd });
      } else {
        if (!data.password || data.password.length < 6) throw new Error("Password must be at least 6 characters");
        d.users.push({ ...data, id: uid("u"), active: true });
      }
      audit("user.save", `${data.email} ${data.role}`, user);
    });
  },

  holdSale(cart, customerId, user) {
    return transaction((d) => {
      const id = uid("h");
      d.holds.unshift({ id, at: new Date().toISOString(), customerId, cart, by: user });
      audit("sale.hold", id, user);
      return id;
    });
  },
  deleteHold(id) {
    return transaction((d) => { d.holds = d.holds.filter((h) => h.id !== id); });
  },

  completeSale({ customerId, items, discount = 0, payments = [], user, approvedOverLimit = false }) {
    return transaction((d) => {
      if (!items.length) throw new Error("Cart is empty");
      const customer = d.customers.find((c) => c.id === customerId);
      if (!customer) throw new Error("Select a customer");
      const subtotal = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
      if (discount < 0 || discount > subtotal) throw new Error("Invalid discount");
      const tax = Math.round(((subtotal - discount) * (d.settings.taxRate || 0)) / 100);
      const grandTotal = subtotal - discount + tax;
      const paid = payments.reduce((s, p) => s + p.amount, 0);
      if (paid < 0 || paid > grandTotal) throw new Error("Payment exceeds invoice total");
      const creditAmount = grandTotal - paid;
      if (creditAmount > 0 && customer.id === "cu1") throw new Error("Walk-in customers must pay in full. Select a registered customer for credit.");
      if (creditAmount > 0 && customer.creditLimit > 0) {
        const outstanding = ledgerBalance("customer", customer.id);
        if (outstanding + creditAmount > customer.creditLimit && !approvedOverLimit) {
          throw new Error(`Credit limit exceeded for ${customer.name}. Manager approval required.`);
        }
      }

      const needed = {};
      items.forEach((i) => { needed[i.productId] = (needed[i.productId] || 0) + i.qty; });
      Object.entries(needed).forEach(([pid, qty]) => {
        const p = d.products.find((x) => x.id === pid && !x.deleted);
        if (!p) throw new Error("Product not found or deleted");
        if (!p.active) throw new Error(`${p.name} is inactive`);
        if (qty > p.stock && !d.settings.allowNegativeStock) {
          throw new Error(`Only ${p.stock} ${p.unit} of ${p.name} in stock`);
        }
      });

      const invoiceNo = nextNumber(d.settings.invoicePrefix);
      const date = new Date().toISOString();
      const saleItems = items.map((i) => {
        const p = d.products.find((x) => x.id === i.productId);
        return { productId: i.productId, name: p.name, qty: i.qty, unitPrice: i.unitPrice, costAtSale: p.purchasePrice, lineTotal: i.unitPrice * i.qty };
      });
      const sale = {
        id: uid("s_"), invoiceNo, date, customerId, items: saleItems,
        subtotal, discount, tax, grandTotal, paid, creditAmount,
        status: "completed", by: user, approvedOverLimit,
      };

      saleItems.forEach((i) => recordMovement(i.productId, -i.qty, "sale", invoiceNo, user, `Sold on ${invoiceNo}`));
      payments.filter((p) => p.amount > 0).forEach((p) => {
        d.payments.push({ id: uid("pay"), receiptNo: nextNumber("RCP"), date, partyType: "customer", partyId: customerId, invoiceNo, method: p.method, amount: p.amount, by: user, kind: "sale" });
      });
      if (creditAmount > 0) {
        addLedger({ partyType: "customer", partyId: customerId, invoiceNo, description: "Credit sale (Udhaar)", debit: creditAmount, credit: 0, source: "sale", by: user });
      }
      d.sales.unshift(sale);
      audit("sale.create", `${invoiceNo} total ${grandTotal}`, user);
      return sale;
    });
  },

  receiveCustomerPayment({ customerId, amount, method, notes = "", user }) {
    return transaction((d) => {
      const outstanding = ledgerBalance("customer", customerId);
      if (amount <= 0) throw new Error("Amount must be greater than zero");
      if (amount > outstanding) throw new Error("Amount is more than the outstanding balance");
      const receiptNo = nextNumber("RCP");
      d.payments.push({ id: uid("pay"), receiptNo, date: new Date().toISOString(), partyType: "customer", partyId: customerId, method, amount, notes, by: user, kind: "receipt" });
      addLedger({ partyType: "customer", partyId: customerId, invoiceNo: receiptNo, description: `Payment received${notes ? " - " + notes : ""}`, debit: 0, credit: amount, source: "payment", by: user, method });
      audit("payment.customer", `${receiptNo} ${amount}`, user);
      return receiptNo;
    });
  },

  adjustCustomerBalance({ customerId, amount, direction, reason, user }) {
    return transaction((d) => {
      if (!reason) throw new Error("Reason is required");
      if (amount <= 0) throw new Error("Amount must be greater than zero");
      addLedger({ partyType: "customer", partyId: customerId, invoiceNo: "", description: `Manual ${direction === "debit" ? "Udhaar" : "credit"}: ${reason}`, debit: direction === "debit" ? amount : 0, credit: direction === "credit" ? amount : 0, source: "adjustment", by: user });
      audit("customer.adjust", `${customerId} ${direction} ${amount}`, user);
    });
  },

  createPurchase({ supplierId, items, paid = 0, discount = 0, shipping = 0, user }) {
    return transaction((d) => {
      if (!items.length) throw new Error("Add at least one item");
      const gross = items.reduce((s, i) => s + i.cost * i.qty, 0);
      const total = gross - discount + shipping;
      if (total < 0) throw new Error("Invalid total");
      if (paid < 0 || paid > total) throw new Error("Paid amount is invalid");
      const credit = total - paid;
      const invoiceNo = nextNumber("PUR");
      const date = new Date().toISOString();
      items.forEach((i) => {
        const p = d.products.find((x) => x.id === i.productId && !x.deleted);
        if (!p) throw new Error("Product not found or deleted");
        p.purchasePrice = i.cost;
        recordMovement(i.productId, i.qty, "purchase", invoiceNo, user, `Purchased on ${invoiceNo}`);
      });
      if (paid > 0) {
        d.payments.push({ id: uid("pay"), receiptNo: nextNumber("RCP"), date, partyType: "supplier", partyId: supplierId, invoiceNo, method: "Cash", amount: paid, by: user, kind: "supplier" });
      }
      if (credit > 0) {
        addLedger({ partyType: "supplier", partyId: supplierId, invoiceNo, description: "Credit purchase", debit: 0, credit, source: "purchase", by: user });
      }
      d.purchases.unshift({ id: uid("pu"), invoiceNo, date, supplierId, items, gross, discount, shipping, total, paid, credit, by: user });
      audit("purchase.create", `${invoiceNo} total ${total}`, user);
      return invoiceNo;
    });
  },

  paySupplier({ supplierId, amount, method, user }) {
    return transaction((d) => {
      const outstanding = -ledgerBalance("supplier", supplierId);
      if (amount <= 0 || amount > outstanding) throw new Error("Invalid supplier payment amount");
      const receiptNo = nextNumber("RCP");
      d.payments.push({ id: uid("pay"), receiptNo, date: new Date().toISOString(), partyType: "supplier", partyId: supplierId, method, amount, by: user, kind: "supplier" });
      addLedger({ partyType: "supplier", partyId: supplierId, invoiceNo: receiptNo, description: `Paid supplier (${method})`, debit: amount, credit: 0, source: "payment", by: user });
      audit("payment.supplier", `${receiptNo} ${amount}`, user);
      return receiptNo;
    });
  },

  addExpense(data, user) {
    return transaction((d) => {
      d.expenses.unshift({ id: uid("e"), ...data, by: user });
      audit("expense.create", `${data.category} ${data.amount}`, user);
    });
  },
  deleteExpense(id, user) {
    return transaction((d) => {
      d.expenses = d.expenses.filter((e) => e.id !== id);
      audit("expense.delete", id, user);
    });
  },

  voidSale(saleId, reason, user) {
    return transaction((d) => {
      if (!reason) throw new Error("A reason is required to void a sale");
      const sale = d.sales.find((s) => s.id === saleId);
      if (!sale || sale.status !== "completed") throw new Error("Sale cannot be voided");
      sale.items.forEach((i) => recordMovement(i.productId, i.qty, "sale_void", sale.invoiceNo, user, `Void of ${sale.invoiceNo}: ${reason}`));
      if (sale.creditAmount > 0) {
        addLedger({ partyType: "customer", partyId: sale.customerId, invoiceNo: sale.invoiceNo, description: `Void: ${reason}`, debit: 0, credit: sale.creditAmount, source: "void", by: user });
      }
      sale.status = "void";
      sale.voidReason = reason;
      audit("sale.void", `${sale.invoiceNo}: ${reason}`, user);
    });
  },

  activeProducts() { return db.products.filter((p) => !p.deleted); },
  productHasHistory() { return false; },
  customerBalance(id) { return ledgerBalance("customer", id); },
  supplierBalance(id) { return -ledgerBalance("supplier", id); },
  ledgerFor(partyType, partyId) {
    let running = 0;
    return db.ledger
      .filter((e) => e.partyType === partyType && e.partyId === partyId)
      .map((e) => { running += e.debit - e.credit; return { ...e, running }; });
  },
  today() { return todayISO(); },
};