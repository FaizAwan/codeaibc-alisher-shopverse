// Data layer: localStorage-backed "database" with transactional commits.
// All money is integer paisa. Every money or stock change goes through commit().
import { uid, todayISO } from "./ui.js";

const KEY = "rsms.v1";

const defaults = () => ({
  settings: {
    storeName: "Al-Noor General Store",
    address: "Main Bazaar, Lahore",
    phone: "0300-1234567",
    taxRate: 0,
    invoicePrefix: "INV",
    receiptSize: "80mm",
    theme: "light",
    allowNegativeStock: false,
  },
  users: [
    { id: "u1", name: "Owner Account", email: "owner@rsms.pk", password: "Owner@123", role: "Owner", active: true },
    { id: "u2", name: "Ali Cashier", email: "cashier@rsms.pk", password: "Cashier@123", role: "Cashier", active: true },
  ],
  categories: [
    { id: "c1", name: "Grocery" },
    { id: "c2", name: "Beverages" },
    { id: "c3", name: "Personal Care" },
  ],
  products: [
    { id: "p1", code: "GR-001", name: "Basmati Rice 5kg", categoryId: "c1", unit: "bag", purchasePrice: 152000, retailPrice: 178000, stock: 40, minStock: 10, active: true },
    { id: "p2", code: "GR-002", name: "Sunflower Oil 1L", categoryId: "c1", unit: "btl", purchasePrice: 52000, retailPrice: 61000, stock: 6, minStock: 12, active: true },
    { id: "p3", code: "BV-001", name: "Nestle Milk 1L", categoryId: "c2", unit: "pcs", purchasePrice: 24000, retailPrice: 27000, stock: 30, minStock: 10, active: true },
    { id: "p4", code: "PC-001", name: "Lifebuoy Soap", categoryId: "c3", unit: "pcs", purchasePrice: 9000, retailPrice: 12000, stock: 0, minStock: 8, active: true },
  ],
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
  movements: [],
  ledger: [],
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

// Runs fn against a working copy; saves only if fn does not throw.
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

// Ledger: immutable, running balance per party.
function ledgerBalance(partyType, partyId) {
  return db.ledger
    .filter((e) => e.partyType === partyType && e.partyId === partyId)
    .reduce((sum, e) => sum + e.debit - e.credit, 0);
}

function addLedger(entry) {
  db.ledger.push({ id: uid("l"), date: new Date().toISOString(), ...entry });
}

function recordMovement(productId, qty, type, reference, user) {
  const p = db.products.find((x) => x.id === productId);
  if (!p) throw new Error("Product not found");
  const after = p.stock + qty;
  if (after < 0 && !db.settings.allowNegativeStock) {
    throw new Error(`Not enough stock for ${p.name} (available ${p.stock})`);
  }
  p.stock = after;
  db.movements.unshift({ id: uid("m"), productId, qty, type, reference, balanceAfter: after, by: user, at: new Date().toISOString() });
}

export const store = {
  init() {
    db = load();
    if (!db.settings) db = defaults();
    persist();
  },
  get() { return db; },
  getSettings() { return db.settings; },
  saveSettings(s) { transaction((d) => { d.settings = { ...d.settings, ...s }; }); },

  // ---------- Products & catalog ----------
  saveProduct(data, user) {
    return transaction((d) => {
      if (data.id) {
        const p = d.products.find((x) => x.id === data.id);
        if (!p) throw new Error("Product not found");
        const before = JSON.stringify(p);
        Object.assign(p, data);
        audit("product.update", `${p.name}: ${before} -> ${JSON.stringify(p)}`, user);
        return p;
      }
      if (d.products.some((x) => x.code === data.code)) throw new Error("Product code already exists");
      const p = { ...data, id: uid("p"), stock: 0, active: true };
      d.products.push(p);
      audit("product.create", p.name, user);
      return p;
    });
  },

  // Opening / manual stock adjustment
  adjustStock(productId, qty, reason, user) {
    return transaction((d) => {
      recordMovement(productId, qty, qty >= 0 ? "adjustment_in" : "adjustment_out", reason, user);
      audit("stock.adjust", `${productId} ${qty} (${reason})`, user);
    });
  },

  // ---------- Customers & suppliers ----------
  saveCustomer(data, user) {
    return transaction((d) => {
      if (data.id) {
        Object.assign(d.customers.find((c) => c.id === data.id), data);
      } else {
        d.customers.push({ ...data, id: uid("cu"), active: true });
      }
      audit("customer.save", data.name, user);
    });
  },

  saveSupplier(data, user) {
    return transaction((d) => {
      if (data.id) Object.assign(d.suppliers.find((s) => s.id === data.id), data);
      else d.suppliers.push({ ...data, id: uid("s") });
      audit("supplier.save", data.name, user);
    });
  },

  // ---------- POS: complete a sale ----------
  // items: [{productId, qty, unitPrice (paisa)}]
  // payments: [{method, amount (paisa)}]; creditAmount = grandTotal - paid (Udhaar)
  completeSale({ customerId, items, discount = 0, payments = [], user }) {
    return transaction((d) => {
      if (!items.length) throw new Error("Cart is empty");
      const subtotal = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
      const grandTotal = Math.max(0, subtotal - discount);
      const paid = payments.reduce((s, p) => s + p.amount, 0);
      if (paid > grandTotal) throw new Error("Payment exceeds invoice total");
      const creditAmount = grandTotal - paid;
      const customer = d.customers.find((c) => c.id === customerId);
      if (!customer) throw new Error("Customer required");
      if (creditAmount > 0 && customer.id === "cu1") throw new Error("Walk-in customers must pay in full. Select a registered customer for credit.");
      if (creditAmount > 0 && customer.creditLimit > 0) {
        const outstanding = ledgerBalance("customer", customer.id);
        if (outstanding + creditAmount > customer.creditLimit) {
          throw new Error(`Credit limit exceeded for ${customer.name}. Manager approval required.`);
        }
      }

      const invoiceNo = nextNumber(d.settings.invoicePrefix);
      const sale = {
        id: uid("s_"),
        invoiceNo,
        date: new Date().toISOString(),
        customerId,
        items: items.map((i) => {
          const p = d.products.find((x) => x.id === i.productId);
          return { productId: i.productId, name: p.name, qty: i.qty, unitPrice: i.unitPrice, costAtSale: p.purchasePrice, lineTotal: i.unitPrice * i.qty };
        }),
        subtotal,
        discount,
        grandTotal,
        paid,
        creditAmount,
        status: "completed",
        by: user,
      };

      // Stock decrease
      sale.items.forEach((i) => recordMovement(i.productId, -i.qty, "sale", invoiceNo, user));
      // Payments collected
      payments.filter((p) => p.amount > 0).forEach((p) => {
        d.payments.push({ id: uid("pay"), receiptNo: nextNumber("RCP"), date: sale.date, partyType: "customer", partyId: customerId, invoiceNo, method: p.method, amount: p.amount, by: user, kind: "sale" });
      });
      // Credit portion (Udhaar): debit customer receivables
      if (creditAmount > 0) {
        addLedger({ partyType: "customer", partyId: customerId, invoiceNo, description: "Credit sale", debit: creditAmount, credit: 0, source: "sale", by: user });
      }
      d.sales.unshift(sale);
      audit("sale.create", `${invoiceNo} total ${grandTotal}`, user);
      return sale;
    });
  },

  // Customer payment: reduces receivable, never revenue.
  receiveCustomerPayment({ customerId, amount, method, notes, user }) {
    return transaction((d) => {
      const outstanding = ledgerBalance("customer", customerId);
      if (amount <= 0) throw new Error("Amount must be greater than zero");
      if (amount > outstanding) throw new Error("Amount is more than the outstanding balance");
      const receiptNo = nextNumber("RCP");
      d.payments.push({ id: uid("pay"), receiptNo, date: new Date().toISOString(), partyType: "customer", partyId: customerId, method, amount, notes, by: user, kind: "receipt" });
      addLedger({ partyType: "customer", partyId: customerId, invoiceNo: receiptNo, description: `Payment received (${method})`, debit: 0, credit: amount, source: "payment", by: user });
      audit("payment.customer", `${receiptNo} ${amount}`, user);
      return receiptNo;
    });
  },

  // Credit purchase: increases payables, inventory at cost.
  createPurchase({ supplierId, items, paid = 0, user }) {
    return transaction((d) => {
      if (!items.length) throw new Error("Add at least one item");
      const total = items.reduce((s, i) => s + i.cost * i.qty, 0);
      if (paid > total) throw new Error("Paid amount exceeds total");
      const credit = total - paid;
      const invoiceNo = nextNumber("PUR");
      items.forEach((i) => {
        const p = d.products.find((x) => x.id === i.productId);
        p.purchasePrice = i.cost; // latest cost
        recordMovement(i.productId, i.qty, "purchase", invoiceNo, user);
      });
      if (paid > 0) {
        d.payments.push({ id: uid("pay"), receiptNo: nextNumber("RCP"), date: new Date().toISOString(), partyType: "supplier", partyId: supplierId, invoiceNo, method: "Cash", amount: paid, by: user, kind: "supplier" });
      }
      if (credit > 0) {
        addLedger({ partyType: "supplier", partyId: supplierId, invoiceNo, description: "Credit purchase", debit: 0, credit, source: "purchase", by: user });
      }
      d.purchases.unshift({ id: uid("pu"), invoiceNo, date: new Date().toISOString(), supplierId, total, paid, credit, items, by: user });
      audit("purchase.create", `${invoiceNo} total ${total}`, user);
      return invoiceNo;
    });
  },

  paySupplier({ supplierId, amount, method, user }) {
    return transaction((d) => {
      const outstanding = -ledgerBalance("supplier", supplierId);
      if (amount <= 0 || amount > outstanding) throw new Error("Invalid supplier payment amount");
      d.payments.push({ id: uid("pay"), receiptNo: nextNumber("RCP"), date: new Date().toISOString(), partyType: "supplier", partyId: supplierId, method, amount, by: user, kind: "supplier" });
      addLedger({ partyType: "supplier", partyId: supplierId, invoiceNo: "", description: `Paid supplier (${method})`, debit: amount, credit: 0, source: "payment", by: user });
    });
  },

  addExpense(data, user) {
    return transaction((d) => {
      d.expenses.unshift({ id: uid("e"), ...data, by: user });
      audit("expense.create", `${data.category} ${data.amount}`, user);
    });
  },

  // Reversal: never edit history, add the opposite entries.
  voidSale(saleId, reason, user) {
    return transaction((d) => {
      const sale = d.sales.find((s) => s.id === saleId);
      if (!sale || sale.status !== "completed") throw new Error("Sale cannot be voided");
      sale.items.forEach((i) => recordMovement(i.productId, i.qty, "sale_void", sale.invoiceNo, user));
      if (sale.creditAmount > 0) {
        addLedger({ partyType: "customer", partyId: sale.customerId, invoiceNo: sale.invoiceNo, description: `Void: ${reason}`, debit: 0, credit: sale.creditAmount, source: "void", by: user });
      }
      sale.status = "void";
      audit("sale.void", `${sale.invoiceNo}: ${reason}`, user);
    });
  },

  // Derived helpers for pages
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