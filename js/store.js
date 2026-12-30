// RSMS store: the single source of truth for shop data.
// All data is persisted in localStorage so the app works by simply opening index.html.
// Every write validates its input and appends an audit entry.
import { uid, toast } from "./ui.js";

const DB_KEY = "rsms.db.v1";
export const LOW_STOCK_THRESHOLD = 5;

const DEFAULT_SETTINGS = {
  storeName: "Al-Madina General Store",
  address: "Shop 12, Main Bazaar, Lahore",
  phone: "042-111-222333",
  ntn: "",
  taxRate: 0,
  receiptSize: "80mm",
  invoicePrefix: "INV",
  allowNegativeStock: false,
  theme: "light",
  // International support (SaaS): currency, country and date format.
  currency: "PKR",
  currencySymbol: "Rs.",
  currencyLocale: "en-PK",
  country: "Pakistan",
  dateFormat: "dd/mm/yyyy",
};

function seed() {
  const now = new Date().toISOString();
  const p = (code, name, cat, brand, cost, retail, stock, unit, min) => ({
    id: uid("p_"), code, barcode: "", name, categoryId: cat, brandId: brand,
    unit, purchasePrice: cost, retailPrice: retail, wholesalePrice: Math.round(retail * 0.92),
    stock, minStock: min, expiry: "", description: "", imageUrl: "",
    active: true, deleted: false, createdBy: "System", createdAt: now, updatedAt: now,
  });
  const c1 = uid("c_"), c2 = uid("c_"), b1 = uid("b_"), b2 = uid("b_");
  return {
    // No passwords here: authentication is handled entirely by the server (bcrypt-hashed).
    users: [],
    categories: [
      { id: c1, name: "Groceries", shopId: "shop1" },
      { id: c2, name: "Beverages", shopId: "shop1" },
    ],
    brands: [
      { id: b1, name: "National", shopId: "shop1" },
      { id: b2, name: "Tapal", shopId: "shop1" },
    ],
    products: [
      p("P001", "Sugar 5kg Bag", c1, b1, 90000, 105000, 20, "bag", 5),
      p("P002", "Tea Pack 950g", c1, b2, 150000, 175000, 12, "pack", 4),
      p("P003", "Cooking Oil 5L", c1, b1, 280000, 320000, 8, "bottle", 3),
      p("P004", "Soft Drink 1.5L", c2, b2, 18000, 25000, 48, "bottle", 12),
      p("P005", "Biscuits Family Pack", c1, b1, 14000, 20000, 60, "pack", 10),
      p("P006", "Milk Powder 1kg", c1, b1, 220000, 260000, 2, "tin", 5),
    ],
    customers: [
      { id: "cu1", name: "Walk-in Customer", phone: "", type: "Retail", creditLimit: 0, active: true },
      { id: "cu2", name: "Imran Store", phone: "0321-5550001", type: "Wholesale", creditLimit: 5000000, active: true },
      { id: "cu3", name: "Fatima Bibi", phone: "0300-1234567", type: "Regular", creditLimit: 200000, active: true },
    ],
    suppliers: [
      { id: "s1", name: "Lahore Wholesale Depot", phone: "042-35551111" },
      { id: "s2", name: "Faisalabad Distributors", phone: "041-25552222" },
    ],
    sales: [], purchases: [], payments: [], expenses: [], holds: [],
    expenseCategories: ["Rent", "Utilities", "Salaries", "Transport", "Maintenance", "Other"],
    ledger: [], movements: [], auditLog: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const db = JSON.parse(raw);
      return { ...seed(), ...db, settings: { ...DEFAULT_SETTINGS, ...(db.settings || {}) } };
    }
  } catch { /* corrupted cache: fall through to fresh seed */ }
  const db = seed();
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  return db;
}

export const store = {
  db: null,

  init() { this.db = load(); },
  get() { return this.db; },
  persist() { localStorage.setItem(DB_KEY, JSON.stringify(this.db)); },
  getSettings() { return this.db.settings; },

  saveSettings(patch) {
    Object.assign(this.db.settings, patch);
    this.audit(`Updated settings: ${Object.keys(patch).join(", ")}`, "System");
    this.persist();
  },

  audit(action, detail, user = "System") {
    this.db.auditLog.unshift({ id: uid("a_"), at: new Date().toISOString(), user, action, detail: detail || "" });
    this.db.auditLog = this.db.auditLog.slice(0, 500);
  },

  activeProducts() { return this.db.products.filter((p) => !p.deleted); },

  // Kept for compatibility: local store loads synchronously in init().
  async loadProducts() { return; },

  findProduct(id) { return this.db.products.find((p) => p.id === id); },

  // ---------- Products ----------
  saveProduct(data, user = "System") {
    if (!data.name?.trim()) throw new Error("Product name cannot be empty");
    if (!data.code?.trim()) throw new Error("Product code / SKU is required");
    if (this.activeProducts().some((p) => p.code.toLowerCase() === data.code.trim().toLowerCase()))
      throw new Error("This SKU is already used by another product");
    const now = new Date().toISOString();
    const product = {
      id: uid("p_"), code: data.code.trim(), barcode: data.barcode || "", name: data.name.trim(),
      categoryId: data.categoryId || "", brandId: data.brandId || "", unit: data.unit || "pcs",
      purchasePrice: Number(data.purchasePrice) || 0, retailPrice: Number(data.retailPrice) || 0,
      wholesalePrice: Number(data.wholesalePrice) || 0, stock: Number(data.stock) || 0,
      minStock: Number(data.minStock) || 0, expiry: data.expiry || "", description: data.description || "",
      imageUrl: data.imageUrl || "", active: true, deleted: false, createdBy: user, createdAt: now, updatedAt: now,
    };
    this.db.products.push(product);
    if (product.stock) this.addMovement(product.id, product.stock, "opening", "Opening stock", product.stock, user);
    this.audit("Added product", `${product.code} ${product.name}`, user);
    this.persist();
    return product;
  },

  updateProduct(data, user = "System") {
    const p = this.findProduct(data.id);
    if (!p || p.deleted) throw new Error("Product not found");
    const code = (data.code || p.code).trim();
    if (this.activeProducts().some((x) => x.id !== p.id && x.code.toLowerCase() === code.toLowerCase()))
      throw new Error("This SKU is already used by another product");
    Object.assign(p, {
      code, barcode: data.barcode ?? p.barcode, name: (data.name || p.name).trim(),
      categoryId: data.categoryId ?? p.categoryId, brandId: data.brandId ?? p.brandId,
      unit: data.unit ?? p.unit,
      purchasePrice: Number(data.purchasePrice ?? p.purchasePrice),
      retailPrice: Number(data.retailPrice ?? p.retailPrice),
      wholesalePrice: Number(data.wholesalePrice ?? p.wholesalePrice),
      minStock: Number(data.minStock ?? p.minStock),
      expiry: data.expiry ?? p.expiry, description: data.description ?? p.description,
      imageUrl: data.imageUrl ?? p.imageUrl, updatedAt: new Date().toISOString(),
    });
    this.audit("Edited product", `${p.code} ${p.name}`, user);
    this.persist();
    return p;
  },

  async deleteProduct(id, user = "System") {
    const p = this.findProduct(id);
    if (!p || p.deleted) throw new Error("Product not found");
    p.deleted = true; p.active = false; p.deletedAt = new Date().toISOString();
    this.audit("Deleted product", `${p.code} ${p.name}`, user);
    this.persist();
  },

  async toggleProduct(id, user = "System") {
    const p = this.findProduct(id);
    if (!p || p.deleted) throw new Error("Product not found");
    p.active = !p.active; p.updatedAt = new Date().toISOString();
    this.audit(p.active ? "Activated product" : "Deactivated product", p.name, user);
    this.persist();
    return p;
  },

  // ---------- Stock ----------
  addMovement(productId, qty, type, reason, balanceAfter, by, previousStock) {
    this.db.movements.unshift({
      id: uid("m_"), at: new Date().toISOString(), productId, qty, type,
      reason, reference: reason, balanceAfter, previousStock, by,
    });
  },

  adjustStock(id, qty, type, reason, by = "System") {
    const p = this.findProduct(id);
    if (!p || p.deleted) throw new Error("Product not found");
    if (!Number.isInteger(qty) || qty === 0) throw new Error("Enter a non-zero whole number");
    const prev = p.stock;
    p.stock = p.stock + qty;
    if (p.stock < 0 && !this.db.settings.allowNegativeStock) { p.stock = prev; throw new Error(`Cannot go below zero (in stock: ${prev})`); }
    this.addMovement(id, qty, type, reason, p.stock, by, prev);
    this.audit("Stock adjusted", `${p.name}: ${prev} → ${p.stock} (${reason})`, by);
    this.persist();
    return p;
  },

  setStockExact(id, target, reason, by = "System") {
    const p = this.findProduct(id);
    if (!p || p.deleted) throw new Error("Product not found");
    const q = Number(target);
    if (!Number.isInteger(q) || q < 0) throw new Error("Enter a whole number, 0 or more");
    const prev = p.stock;
    const diff = q - prev;
    p.stock = q;
    if (diff !== 0) this.addMovement(id, diff, "count", reason, p.stock, by, prev);
    this.audit("Stock counted", `${p.name}: ${prev} → ${q}`, by);
    this.persist();
    return p;
  },

  // ---------- Categories & brands ----------
  saveCategory(data, user) {
    if (!data.name?.trim()) throw new Error("Name is required");
    const c = { id: uid("c_"), name: data.name.trim(), shopId: "shop1" };
    this.db.categories.push(c);
    this.audit("Added category", c.name, user); this.persist(); return c;
  },
  deleteCategory(id, user) {
    const inUse = this.activeProducts().some((p) => p.categoryId === id);
    if (inUse) throw new Error("Category is used by products and cannot be deleted");
    this.db.categories = this.db.categories.filter((c) => c.id !== id);
    this.audit("Deleted category", id, user); this.persist();
  },
  saveBrand(data, user) {
    if (!data.name?.trim()) throw new Error("Name is required");
    const b = { id: uid("b_"), name: data.name.trim(), shopId: "shop1" };
    this.db.brands.push(b);
    this.audit("Added brand", b.name, user); this.persist(); return b;
  },
  deleteBrand(id, user) {
    const inUse = this.activeProducts().some((p) => p.brandId === id);
    if (inUse) throw new Error("Brand is used by products and cannot be deleted");
    this.db.brands = this.db.brands.filter((b) => b.id !== id);
    this.audit("Deleted brand", id, user); this.persist();
  },

  // ---------- Ledger (customers & suppliers) ----------
  ledgerFor(kind, partyId) {
    let running = 0;
    return this.db.ledger
      .filter((e) => e.kind === kind && e.partyId === partyId)
      .map((e) => {
        running += (e.debit || 0) - (e.credit || 0);
        return { ...e, running };
      });
  },
  balanceFor(kind, partyId) {
    const rows = this.ledgerFor(kind, partyId);
    return rows.length ? rows[rows.length - 1].running : 0;
  },
  customerBalance(id) { return this.balanceFor("customer", id); },
  supplierBalance(id) { return this.balanceFor("supplier", id); },
  pushLedger(kind, partyId, entry) {
    this.db.ledger.push({ id: uid("l_"), kind, partyId, date: new Date().toISOString(), ...entry });
  },

  // ---------- Customers (full CRUD, persisted) ----------
  saveCustomer(data, user = "System") {
    if (!data.name?.trim()) throw new Error("Customer name is required");
    const name = data.name.trim();
    const phone = (data.phone || "").trim();
    const address = (data.address || "").trim();
    const notes = (data.notes || "").trim();
    const creditLimit = Number(data.creditLimit) || 0;
    if (data.id) {
      const c = this.db.customers.find((x) => x.id === data.id);
      if (!c) throw new Error("Customer not found");
      Object.assign(c, { name, phone, address, notes, creditLimit, type: data.type || c.type });
      this.audit("Edited customer", c.name, user);
      this.persist();
      return c;
    }
    const c = {
      id: uid("cu_"), name, phone, address, notes, type: data.type || "Retail",
      creditLimit, active: true, createdAt: new Date().toISOString(),
    };
    this.db.customers.push(c);
    // Opening balance becomes the first Udhaar (debit) entry on the customer's ledger,
    // so the outstanding balance and statement are correct from day one.
    const opening = Number(data.openingBalance) || 0;
    if (opening > 0) {
      this.pushLedger("customer", c.id, {
        description: "Opening balance", debit: opening, invoiceNo: "", by: user,
      });
    }
    this.audit("Added customer", `${name}${opening ? ` (opening ${Math.round(opening / 100)} Rs.)` : ""}`, user);
    this.persist();
    return c;
  },
  deleteCustomer(id, user = "System") {
    const hasHistory = this.db.sales.some((s) => s.customerId === id) || this.ledgerFor("customer", id).length > 0;
    if (hasHistory) {
      const c = this.db.customers.find((x) => x.id === id);
      if (c) c.active = false;
      this.audit("Deactivated customer", id, user);
    } else {
      // No history: the customer is fully removed, together with any stray ledger rows,
      // so it can never reappear after refresh or logout/login.
      this.db.customers = this.db.customers.filter((c) => c.id !== id);
      this.db.ledger = this.db.ledger.filter((e) => !(e.kind === "customer" && e.partyId === id));
      this.audit("Removed customer", id, user);
    }
    this.persist();
    return hasHistory ? "deactivated" : "removed";
  },
  saveSupplier(data, user = "System") {
    if (data.id) {
      const s = this.db.suppliers.find((x) => x.id === data.id);
      if (!s) throw new Error("Supplier not found");
      Object.assign(s, { name: data.name, phone: data.phone || "" });
      this.audit("Edited supplier", s.name, user);
    } else {
      this.db.suppliers.push({ id: uid("s_"), name: data.name, phone: data.phone || "" });
      this.audit("Added supplier", data.name, user);
    }
    this.persist();
  },
  saveUser(data, byUser = "System") {
    if (data.id) {
      const u = this.db.users.find((x) => x.id === data.id);
      if (!u) throw new Error("User not found");
      Object.assign(u, { name: data.name, email: data.email, role: data.role, active: data.active });
      this.audit("Edited user", u.email, byUser);
    } else {
      if (!data.password || data.password.length < 6) throw new Error("Password must be at least 6 characters");
      if (this.db.users.some((u) => u.email.toLowerCase() === data.email.toLowerCase())) throw new Error("Email already in use");
      this.db.users.push({ id: uid("u_"), name: data.name, email: data.email, role: data.role, active: true });
      this.audit("Added user", data.email, byUser);
    }
    this.persist();
  },

  receiveCustomerPayment({ customerId, amount, method, notes, user }) {
    const c = this.db.customers.find((x) => x.id === customerId);
    if (!c) throw new Error("Customer not found");
    if (!Number.isInteger(amount) || amount <= 0) throw new Error("Enter an amount greater than zero");
    const due = this.customerBalance(customerId);
    if (amount > due) throw new Error(`Amount exceeds outstanding Udhaar (${Math.round(due / 100)} Rs.)`);
    const receipt = "RCP-" + uid().slice(-6).toUpperCase();
    this.pushLedger("customer", customerId, { description: `Payment received (${method})${notes ? ": " + notes : ""}`, credit: amount, invoiceNo: receipt, by: user });
    this.db.payments.push({ id: uid("pay_"), kind: "customer", date: new Date().toISOString(), amount, method, reference: receipt, by: user });
    this.audit("Customer payment", `${c.name}: ${receipt}`, user);
    this.persist();
    return receipt;
  },

  adjustCustomerBalance({ customerId, amount, direction, reason, user }) {
    const c = this.db.customers.find((x) => x.id === customerId);
    if (!c) throw new Error("Customer not found");
    if (!Number.isInteger(amount) || amount <= 0) throw new Error("Enter an amount greater than zero");
    if (!reason) throw new Error("A reason is required for adjustments");
    this.pushLedger("customer", customerId, {
      description: `Adjustment: ${reason}`, debit: direction === "debit" ? amount : 0, credit: direction === "credit" ? amount : 0, by: user,
    });
    this.audit("Balance adjusted", `${c.name} (${reason})`, user);
    this.persist();
  },

  paySupplier({ supplierId, amount, method, user }) {
    const s = this.db.suppliers.find((x) => x.id === supplierId);
    if (!s) throw new Error("Supplier not found");
    if (!Number.isInteger(amount) || amount <= 0) throw new Error("Enter an amount greater than zero");
    const due = this.supplierBalance(supplierId);
    if (amount > due) throw new Error(`Amount exceeds payable (${Math.round(due / 100)} Rs.)`);
    this.pushLedger("supplier", supplierId, { description: `Payment made (${method})`, credit: amount, by: user });
    this.db.payments.push({ id: uid("pay_"), kind: "supplier", date: new Date().toISOString(), amount, method, reference: s.name, by: user });
    this.audit("Supplier payment", s.name, user);
    this.persist();
  },

  // ---------- Sales / POS ----------
  completeSale({ customerId, items, discount = 0, payments = [], user, approvedOverLimit }) {
    if (!items.length) throw new Error("Cart is empty");
    const settings = this.db.settings;
    let subtotal = 0;
    const lines = items.map((i) => {
      const p = this.findProduct(i.productId);
      if (!p || p.deleted) throw new Error("A product in the cart no longer exists");
      if (i.qty > p.stock && !settings.allowNegativeStock) throw new Error(`Not enough stock for ${p.name} (in stock: ${p.stock})`);
      const lineTotal = i.unitPrice * i.qty;
      subtotal += lineTotal;
      return { productId: p.id, name: p.name, unitPrice: i.unitPrice, qty: i.qty, lineTotal, costAtSale: p.purchasePrice };
    });
    const disc = Math.min(discount, subtotal);
    const tax = Math.round(((subtotal - disc) * (settings.taxRate || 0)) / 100);
    const grand = subtotal - disc + tax;
    const paid = payments.reduce((a, p) => a + p.amount, 0);
    const creditAmount = grand - paid;
    const cust = this.db.customers.find((c) => c.id === customerId) || this.db.customers[0];
    if (creditAmount > 0 && cust.id === "cu1") throw new Error("Select a registered customer for credit (Udhaar)");
    if (creditAmount > 0 && cust.creditLimit > 0 && !approvedOverLimit &&
      this.customerBalance(cust.id) + creditAmount > cust.creditLimit)
      throw new Error("Credit limit exceeded. Ask a Manager or Owner to approve.");

    const saleNo = `${settings.invoicePrefix}-${String(this.db.sales.length + 1).padStart(4, "0")}`;
    const sale = {
      id: uid("s_"), invoiceNo: saleNo, date: new Date().toISOString(), customerId: cust.id,
      items: lines, subtotal, discount: disc, tax, grandTotal: grand, paid, creditAmount,
      status: "completed", by: user,
    };
    this.db.sales.unshift(sale);
    lines.forEach((l) => {
      const p = this.findProduct(l.productId);
      const prev = p.stock;
      p.stock -= l.qty;
      this.addMovement(l.productId, -l.qty, "sale", saleNo, p.stock, user, prev);
    });
    payments.forEach((pm) => this.db.payments.push({
      id: uid("pay_"), kind: "customer", date: sale.date, amount: pm.amount, method: pm.method, reference: saleNo, by: user,
    }));
    if (creditAmount > 0) this.pushLedger("customer", cust.id, { description: `Credit sale (${lines.length} item(s))`, debit: creditAmount, invoiceNo: saleNo, by: user });
    this.audit("Sale completed", `${saleNo}: ${Math.round(grand / 100)} Rs.`, user);
    this.persist();
    return sale;
  },

  voidSale(id, reason, user) {
    const sale = this.db.sales.find((s) => s.id === id);
    if (!sale) throw new Error("Sale not found");
    if (sale.status === "void") throw new Error("Sale is already void");
    if (!reason) throw new Error("A reason is required to void a sale");
    sale.status = "void"; sale.voidReason = reason; sale.voidedBy = user; sale.voidedAt = new Date().toISOString();
    sale.items.forEach((l) => {
      const p = this.findProduct(l.productId);
      if (p) {
        const prev = p.stock;
        p.stock += l.qty;
        this.addMovement(p.id, l.qty, "return", `Void ${sale.invoiceNo}: ${reason}`, p.stock, user, prev);
      }
    });
    if (sale.creditAmount > 0) {
      const cust = this.db.customers.find((c) => c.id === sale.customerId);
      if (cust) this.pushLedger("customer", cust.id, { description: `Void reversal ${sale.invoiceNo}: ${reason}`, credit: sale.creditAmount, invoiceNo: sale.invoiceNo, by: user });
    }
    this.audit("Sale voided", `${sale.invoiceNo}: ${reason}`, user);
    this.persist();
  },

  holdSale(cart, customerId, user) {
    this.db.holds.unshift({ id: uid("h_"), at: new Date().toISOString(), cart, customerId, by: user });
    this.persist();
  },
  deleteHold(id) {
    this.db.holds = this.db.holds.filter((h) => h.id !== id);
    this.persist();
  },

  // ---------- Purchases & expenses ----------
  createPurchase({ supplierId, items, discount = 0, shipping = 0, paid = 0, user }) {
    if (!items.length) throw new Error("Add at least one item");
    const supplier = this.db.suppliers.find((s) => s.id === supplierId);
    if (!supplier) throw new Error("Select a supplier");
    const gross = items.reduce((a, i) => a + i.cost * i.qty, 0);
    const total = gross - discount + shipping;
    if (paid > total) throw new Error("Paid amount is more than the invoice total");
    const invoiceNo = "PUR-" + String(this.db.purchases.length + 1).padStart(4, "0");
    const purchase = {
      id: uid("pu_"), invoiceNo, date: new Date().toISOString(), supplierId, items,
      discount, shipping, total, paid, credit: total - paid, by: user,
    };
    this.db.purchases.unshift(purchase);
    items.forEach((i) => {
      const p = this.findProduct(i.productId);
      if (!p) return;
      const prev = p.stock;
      p.stock += i.qty;
      p.purchasePrice = i.cost; // latest cost
      this.addMovement(i.productId, i.qty, "purchase", `${invoiceNo} from ${supplier.name}`, p.stock, user, prev);
    });
    if (paid > 0) this.db.payments.push({ id: uid("pay_"), kind: "supplier", date: purchase.date, amount: paid, method: "Cash", reference: invoiceNo, by: user });
    if (purchase.credit > 0) this.pushLedger("supplier", supplierId, { description: `Credit purchase ${invoiceNo}`, debit: purchase.credit, invoiceNo, by: user });
    this.audit("Purchase recorded", `${invoiceNo} from ${supplier.name}`, user);
    this.persist();
    return invoiceNo;
  },

  addExpense(data, user) {
    if (!Number.isInteger(data.amount) || data.amount <= 0) throw new Error("Enter an amount greater than zero");
    if (!data.date) throw new Error("Choose a date");
    this.db.expenses.unshift({
      id: uid("e_"), date: data.date, category: data.category, amount: data.amount,
      method: data.method || "Cash", description: data.description || "", by: user,
    });
    this.audit("Expense added", `${data.category}: ${Math.round(data.amount / 100)} Rs.`, user);
    this.persist();
  },
  deleteExpense(id, user) {
    const e = this.db.expenses.find((x) => x.id === id);
    this.db.expenses = this.db.expenses.filter((x) => x.id !== id);
    this.audit("Expense deleted", e ? `${e.category}: ${Math.round(e.amount / 100)} Rs.` : id, user);
    this.persist();
  },
};

export function stockStatus(p) {
  if (p.stock <= 0) return "out";
  if (p.stock <= Math.min(p.minStock || LOW_STOCK_THRESHOLD, LOW_STOCK_THRESHOLD) || p.stock <= p.minStock) return "low";
  return "in";
}

window.addEventListener("error", (e) => {
  if (e.message) toast(`Unexpected error: ${e.message}`, "error");
});