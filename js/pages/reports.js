// Reports: profit & loss for a period, stock valuation, and CSV exports.
import { store } from "../store.js";
import { auth } from "../auth.js";
import { h, money, pageHead, table, input, select, downloadCSV, todayISO, refreshIcons, kpi } from "../ui.js";

export function renderReports(root) {
  const user = auth.current();
  const canSeeCost = ["Owner", "Manager", "Accountant"].includes(user.role);
  const monthStart = todayISO().slice(0, 8) + "01";
  const state = { from: monthStart, to: todayISO(), type: "pl" };
  const box = h("div");

  function inRange(iso) {
    const d = (iso || "").slice(0, 10);
    return d >= state.from && d <= state.to;
  }

  // Sales keep referencing deleted products by ID, so names resolve against every product record.
  const productName = (id) => store.get().products.find((p) => p.id === id)?.name || "Deleted product";

  function profitLoss() {
    const db = store.get();
    const sales = db.sales.filter((s) => s.status === "completed" && inRange(s.date));
    const voided = db.sales.filter((s) => s.status === "void" && inRange(s.date));
    const revenue = sales.reduce((a, s) => a + s.subtotal - s.discount, 0);
    const tax = sales.reduce((a, s) => a + s.tax, 0);
    const cogs = sales.reduce((a, s) => a + s.items.reduce((x, i) => x + i.costAtSale * i.qty, 0), 0);
    const grossProfit = revenue - cogs;
    const expenses = db.expenses.filter((e) => inRange(e.date));
    const expTotal = expenses.reduce((a, e) => a + e.amount, 0);
    const net = grossProfit - expTotal;
    const cashIn = db.payments.filter((p) => p.kind !== "supplier" && inRange(p.date)).reduce((a, p) => a + p.amount, 0);

    const byCat = db.expenseCategories.map((c) => ({ category: c, amount: expenses.filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0) }))
      .filter((r) => r.amount > 0);

    const rows = [
      ["Sales (net of discounts)", revenue],
      ["Cost of goods sold", -cogs],
      ["Gross profit", grossProfit],
      ...byCat.map((r) => [`  Expense: ${r.category}`, -r.amount]),
      ["Total expenses", -expTotal],
      ["Net profit", net],
    ];

    if (!canSeeCost) return h("p", { class: "muted" }, "Your role cannot view profit and cost details.");
    return h("div", {},
      h("div", { class: "grid grid-kpi", style: "margin-bottom:1rem" },
        kpi("Net sales", money(revenue), `${sales.length} invoice(s)`),
        kpi("Gross profit", money(grossProfit), revenue ? `${Math.round((grossProfit / revenue) * 100)}% margin` : ""),
        kpi("Expenses", money(expTotal)),
        kpi("Net profit", money(net)),
        kpi("Cash collected", money(cashIn), "Includes Udhaar repayments"),
        kpi("Tax collected", money(tax), `${voided.length} voided sale(s) excluded`)),
      table([
        { label: "Line", render: (r) => r[0] },
        { label: "Amount", num: true, render: (r) => money(r[1]) },
      ], rows.map((r) => ({ 0: r[0], 1: r[1] })), { empty: "No data for this period." }));
  }

  function valuation() {
    const db = store.get();
    // Stock valuation covers current, non-deleted products only.
    const items = store.activeProducts().map((p) => ({ ...p, costValue: p.stock * p.purchasePrice, retailValue: p.stock * p.retailPrice }));
    const totalCost = items.reduce((a, r) => a + r.costValue, 0);
    const totalRetail = items.reduce((a, r) => a + r.retailValue, 0);
    return h("div", {},
      h("p", {}, "Stock at cost: ", h("strong", {}, money(totalCost)), " · at retail: ", h("strong", {}, money(totalRetail))),
      table([
        { label: "Code", render: (r) => r.code },
        { label: "Product", render: (r) => r.name },
        { label: "Stock", num: true, render: (r) => `${r.stock} ${r.unit}` },
        { label: "Cost value", num: true, render: (r) => money(r.costValue) },
        { label: "Retail value", num: true, render: (r) => money(r.retailValue) },
      ], items, { empty: "No products." }));
  }

  function salesReport() {
    const db = store.get();
    const rows = db.sales.filter((s) => inRange(s.date));
    return table([
      { label: "Invoice", render: (s) => s.invoiceNo },
      { label: "Date", render: (s) => (s.date || "").slice(0, 10) },
      { label: "Customer", render: (s) => db.customers.find((c) => c.id === s.customerId)?.name || "-" },
      { label: "Items", render: (s) => s.items.map((i) => `${productName(i.productId)} x${i.qty}`).join(", ") || "-" },
      { label: "Total", num: true, render: (s) => money(s.grandTotal) },
      { label: "Paid", num: true, render: (s) => money(s.paid) },
      { label: "Udhaar", num: true, render: (s) => money(s.creditAmount) },
      { label: "Status", render: (s) => s.status },
    ], rows, { empty: "No sales in this period." });
  }

  function exportCurrent() {
    const db = store.get();
    if (state.type === "sales") {
      const rows = [["Invoice", "Date", "Customer", "Items", "Total (Rs.)", "Paid (Rs.)", "Udhaar (Rs.)", "Status"]];
      db.sales.filter((s) => inRange(s.date)).forEach((s) => rows.push([
        s.invoiceNo, s.date, db.customers.find((c) => c.id === s.customerId)?.name || "",
        s.items.map((i) => `${productName(i.productId)} x${i.qty}`).join("; "),
        s.grandTotal / 100, s.paid / 100, s.creditAmount / 100, s.status]));
      return downloadCSV(`sales-${state.from}-to-${state.to}.csv`, rows);
    }
    if (state.type === "valuation") {
      const rows = [["Code", "Product", "Stock", "Cost (Rs.)", "Retail (Rs.)", "Cost value (Rs.)", "Retail value (Rs.)"]];
      store.activeProducts().forEach((p) => rows.push([p.code, p.name, p.stock, p.purchasePrice / 100, p.retailPrice / 100, (p.stock * p.purchasePrice) / 100, (p.stock * p.retailPrice) / 100]));
      return downloadCSV("stock-valuation.csv", rows);
    }
    const rows = [["Line", "Amount (Rs.)"]];
    const body = profitLoss();
    body.querySelectorAll("tbody tr").forEach((tr) => {
      const cells = tr.querySelectorAll("td");
      rows.push([cells[0].textContent, cells[1].textContent]);
    });
    downloadCSV(`profit-loss-${state.from}-to-${state.to}.csv`, rows);
  }

  function paint() {
    box.innerHTML = "";
    if (state.type === "pl") box.appendChild(profitLoss());
    if (state.type === "sales") box.appendChild(salesReport());
    if (state.type === "valuation") box.appendChild(valuation());
    refreshIcons();
  }

  const from = input({ type: "date", value: state.from, "aria-label": "From date" });
  const to = input({ type: "date", value: state.to, "aria-label": "To date" });
  from.addEventListener("change", () => { state.from = from.value; paint(); });
  to.addEventListener("change", () => { state.to = to.value; paint(); });
  const type = select([
    { value: "pl", label: "Profit & Loss" },
    { value: "sales", label: "Sales register" },
    { value: "valuation", label: "Stock valuation" },
  ], { "aria-label": "Report type" });
  type.addEventListener("change", () => { state.type = type.value; paint(); });

  root.appendChild(pageHead("Reports & P&L", "Profit, sales and stock valuation with CSV export", []));
  root.appendChild(h("div", { class: "toolbar" }, type, from, to,
    h("button", { class: "btn btn-primary", onclick: exportCurrent }, h("i", { "data-lucide": "download" }), "Export CSV")));
  root.appendChild(h("section", { class: "card" }, box));
  paint();
}