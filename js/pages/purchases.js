// Purchases: record stock received from suppliers, paid vs credit, and supplier payments.
import { store } from "../store.js";
import { auth } from "../auth.js";
import { h, money, toPaisa, pageHead, table, badge, fmtDateTime, openModal, toast, field, input, select, refreshIcons } from "../ui.js";

export function renderPurchases(root) {
  const user = auth.current();
  const db = store.get();
  const lines = []; // {productId, name, qty, cost}

  // Only active, non-deleted products can be purchased.
  const buyable = store.activeProducts();
  const supplierSel = select(db.suppliers.map((s) => ({ value: s.id, label: s.name })), { id: "pu-supplier" });
  const productSel = select(buyable.map((p) => ({ value: p.id, label: `${p.name} (stock ${p.stock})` })), { id: "pu-product" });
  const qtyInput = input({ id: "pu-qty", type: "number", min: "1", step: "1", value: "1" });
  const costInput = input({ id: "pu-cost", type: "number", min: "0", step: "0.01", placeholder: "Cost per unit (Rs.)" });
  const discInput = input({ id: "pu-disc", type: "number", min: "0", step: "0.01", value: "0" });
  const shipInput = input({ id: "pu-ship", type: "number", min: "0", step: "0.01", value: "0" });
  const paidInput = input({ id: "pu-paid", type: "number", min: "0", step: "0.01", value: "0" });
  const err = h("p", { class: "form-error", role: "alert" });
  const linesBox = h("div");
  const totalBox = h("div", { class: "totals" });

  function calc() {
    const gross = lines.reduce((s, l) => s + l.cost * l.qty, 0);
    const total = gross - toPaisa(discInput.value) + toPaisa(shipInput.value);
    return { gross, total, paid: toPaisa(paidInput.value), credit: total - toPaisa(paidInput.value) };
  }

  function paintTotals() {
    const t = calc();
    totalBox.innerHTML = "";
    totalBox.append(
      h("div", {}, h("span", {}, "Items total"), h("span", {}, money(t.gross))),
      h("div", { class: "grand" }, h("span", {}, "Invoice total"), h("span", {}, money(t.total))),
      h("div", {}, h("span", {}, "Remaining (Khata)"), h("span", {}, money(t.credit))));
  }

  function paintLines() {
    linesBox.innerHTML = "";
    linesBox.appendChild(table([
      { label: "Product", render: (l) => l.name },
      { label: "Qty", num: true, render: (l) => l.qty },
      { label: "Cost", num: true, render: (l) => money(l.cost) },
      { label: "Amount", num: true, render: (l) => money(l.cost * l.qty) },
      { label: "", render: (l) => h("button", { class: "btn btn-sm", onclick: () => { lines.splice(lines.indexOf(l), 1); paintLines(); paintTotals(); } }, "Remove") },
    ], lines, { empty: "No items added yet." }));
    paintTotals();
  }

  function addLine() {
    err.textContent = "";
    const p = store.activeProducts().find((x) => x.id === productSel.value);
    const qty = Number(qtyInput.value);
    const cost = toPaisa(costInput.value) || (p && p.purchasePrice);
    if (!p || !(qty > 0)) return (err.textContent = "Enter a valid quantity");
    lines.push({ productId: p.id, name: p.name, qty, cost });
    qtyInput.value = "1"; costInput.value = "";
    paintLines();
  }

  function save() {
    err.textContent = "";
    try {
      const t = calc();
      const invoiceNo = store.createPurchase({
        supplierId: supplierSel.value,
        items: lines.map((l) => ({ productId: l.productId, qty: l.qty, cost: l.cost })),
        discount: toPaisa(discInput.value),
        shipping: toPaisa(shipInput.value),
        paid: t.paid,
        user: user.name,
      });
      toast(`Purchase ${invoiceNo} recorded, stock updated`, "success");
      lines.length = 0;
      paidInput.value = "0"; discInput.value = "0"; shipInput.value = "0";
      paintLines();
      listBox.innerHTML = ""; listBox.appendChild(history());
      suppliersBox.innerHTML = ""; suppliersBox.appendChild(suppliers());
    } catch (e) { err.textContent = e.message; }
  }

  function paySupplierDialog(supplier) {
    const amt = input({ id: "sp-amt", type: "number", min: "0", step: "0.01", value: store.supplierBalance(supplier.id) / 100 });
    const method = select(["Cash", "Bank Transfer", "JazzCash", "EasyPaisa"].map((m) => ({ value: m, label: m })), { id: "sp-method" });
    const e2 = h("p", { class: "form-error", role: "alert" });
    openModal({ title: `Pay ${supplier.name}`, body: h("div", {},
      h("p", { class: "muted" }, `Owed: ${money(store.supplierBalance(supplier.id))}`),
      field("Amount (Rs.)", amt), field("Method", method), e2), actions: [
      { label: "Cancel", onClick: (c) => c() },
      { label: "Record payment", primary: true, onClick: (c) => {
        try {
          store.paySupplier({ supplierId: supplier.id, amount: toPaisa(amt.value), method: method.value, user: user.name });
          c(); toast("Supplier paid", "success"); suppliersBox.innerHTML = ""; suppliersBox.appendChild(suppliers());
        } catch (x) { e2.textContent = x.message; }
      } },
    ]});
  }

  function history() {
    return table([
      { label: "Invoice", render: (p) => p.invoiceNo },
      { label: "Date", render: (p) => fmtDateTime(p.date) },
      { label: "Supplier", render: (p) => store.get().suppliers.find((s) => s.id === p.supplierId)?.name || "-" },
      { label: "Items", num: true, render: (p) => p.items.length },
      { label: "Total", num: true, render: (p) => money(p.total) },
      { label: "Paid", num: true, render: (p) => money(p.paid) },
      { label: "Credit", num: true, render: (p) => p.credit > 0 ? badge(money(p.credit), "warning") : money(0) },
    ], store.get().purchases.slice(0, 30), { empty: "No purchases yet." });
  }

  function suppliers() {
    return table([
      { label: "Supplier", render: (s) => s.name },
      { label: "Phone", render: (s) => s.phone || "-" },
      { label: "Owed (Khata)", num: true, render: (s) => money(store.supplierBalance(s.id)) },
      { label: "", render: (s) => h("button", { class: "btn btn-sm", disabled: store.supplierBalance(s.id) <= 0, onclick: () => paySupplierDialog(s) }, "Pay") },
    ], store.get().suppliers, { empty: "No suppliers." });
  }

  const suppliersBox = h("div");
  const listBox = h("div");
  const entry = h("section", { class: "card", "aria-labelledby": "pu-new" },
    h("h2", { id: "pu-new" }, "New purchase"),
    h("div", { class: "form-grid" },
      field("Supplier", supplierSel), field("Product", productSel),
      field("Quantity", qtyInput), field("Cost per unit (Rs., blank = current)", costInput),
      field("Discount (Rs.)", discInput), field("Shipping (Rs.)", shipInput),
      field("Amount paid now (Rs.)", paidInput)),
    h("div", { class: "toolbar" }, h("button", { class: "btn", onclick: addLine }, h("i", { "data-lucide": "plus" }), "Add item")),
    linesBox,
    h("div", { style: "margin-top:.8rem" }, totalBox),
    err,
    h("div", { class: "form-actions" }, h("button", { class: "btn btn-primary", onclick: save }, "Save purchase")));

  root.appendChild(pageHead("Purchases", "Stock in from suppliers. Credit becomes Supplier Khata.", []));
  root.appendChild(h("div", { class: "grid grid-2" },
    entry,
    h("section", { class: "card" }, h("h2", {}, "Suppliers & payables"), suppliersBox)));
  root.appendChild(h("section", { class: "card", style: "margin-top:1rem" }, h("h2", {}, "Purchase history"), listBox));
  paintLines();
  suppliersBox.appendChild(suppliers());
  listBox.appendChild(history());
  refreshIcons();
}