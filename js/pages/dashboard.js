// Dashboard: live KPIs computed from the store, plus a 7-day sales chart.
import { store } from "../store.js";
import { h, kpi, money, pageHead, table, badge, fmtDateTime, todayISO, refreshIcons } from "../ui.js";

export function renderDashboard(root) {
  const db = store.get();
  const today = todayISO();
  const monthPrefix = today.slice(0, 7);
  // Soft-deleted products are excluded from stock KPIs and alerts.
  const products = store.activeProducts();

  const salesToday = db.sales.filter((s) => s.status === "completed" && s.date.slice(0, 10) === today);
  const salesMonth = db.sales.filter((s) => s.status === "completed" && s.date.startsWith(monthPrefix));
  const cashToday = db.payments.filter((p) => p.kind !== "supplier" && p.date.slice(0, 10) === today).reduce((a, p) => a + p.amount, 0);
  const creditToday = salesToday.reduce((a, s) => a + s.creditAmount, 0);
  const expensesToday = db.expenses.filter((e) => (e.date || "").slice(0, 10) === today).reduce((a, e) => a + e.amount, 0);
  const salesTotal = db.sales.filter((s) => s.status === "completed").reduce((a, s) => a + s.grandTotal, 0);
  const cogs = db.sales.filter((s) => s.status === "completed").reduce((a, s) => a + s.items.reduce((x, i) => x + i.costAtSale * i.qty, 0), 0);
  const expensesTotal = db.expenses.reduce((a, e) => a + e.amount, 0);
  const netProfit = salesTotal - cogs - expensesTotal;
  const stockValue = products.reduce((a, p) => a + p.stock * p.purchasePrice, 0);
  const lowStock = products.filter((p) => p.stock > 0 && p.stock <= p.minStock).length;
  const outStock = products.filter((p) => p.stock <= 0).length;
  const receivables = db.customers.reduce((a, c) => a + store.customerBalance(c.id), 0);
  const payables = db.suppliers.reduce((a, s) => a + store.supplierBalance(s.id), 0);

  const grid = h("div", { class: "grid grid-kpi" },
    kpi("Sales today", money(salesToday.reduce((a, s) => a + s.grandTotal, 0))),
    kpi("Sales this month", money(salesMonth.reduce((a, s) => a + s.grandTotal, 0))),
    kpi("Cash received today", money(cashToday)),
    kpi("Credit sales today", money(creditToday)),
    kpi("Expenses today", money(expensesToday)),
    kpi("Net profit (all time)", money(netProfit), "Revenue − COGS − expenses"),
    kpi("Stock value (cost)", money(stockValue)),
    kpi("Low / out of stock", `${lowStock} / ${outStock}`),
    kpi("Customer Udhaar", money(receivables), "Money customers owe you"),
    kpi("Supplier Khata", money(payables), "Money you owe suppliers")
  );

  const chartCanvas = h("canvas", { "aria-label": "Sales for the last 7 days", role: "img" });
  const chartBox = h("div", { class: "chart-box" }, chartCanvas);

  const recent = db.sales.slice(0, 6);
  const salesTable = table(
    [
      { label: "Invoice", render: (s) => s.invoiceNo },
      { label: "Date", render: (s) => fmtDateTime(s.date) },
      { label: "Total", num: true, render: (s) => money(s.grandTotal) },
      { label: "Status", render: (s) => badge(s.creditAmount > 0 ? "Udhaar" : "Paid", s.creditAmount > 0 ? "warning" : "success") },
    ],
    recent,
    { empty: "No sales yet. Open POS to make your first sale." }
  );

  const lows = products.filter((p) => p.stock <= p.minStock);
  const lowList = h("ul", { class: "stack", style: "list-style:none;padding:0;margin:0" },
    lows.length
      ? lows.map((p) => h("li", {}, `${p.name}: ${p.stock} left`, " ", badge(p.stock <= 0 ? "Out" : "Low", p.stock <= 0 ? "danger" : "warning")))
      : h("li", { class: "muted" }, "All products are well stocked.")
  );

  root.appendChild(pageHead("Dashboard", `Overview for ${today}`));
  root.appendChild(grid);
  root.appendChild(h("div", { class: "grid grid-2", style: "margin-top:1rem" },
    h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, "Sales — last 7 days")), chartBox),
    h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, "Low stock alerts")), lowList)
  ));
  root.appendChild(h("section", { class: "card", style: "margin-top:1rem" },
    h("div", { class: "card-head" }, h("h2", {}, "Recent sales")), salesTable));

  // Chart.js loads with defer; draw once it is available.
  const draw = () => {
    if (!window.Chart) return setTimeout(draw, 150);
    const labels = [];
    const values = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      labels.push(d.toLocaleDateString("en-PK", { day: "2-digit", month: "short" }));
      values.push(db.sales.filter((s) => s.status === "completed" && s.date.slice(0, 10) === key)
        .reduce((a, s) => a + s.grandTotal, 0) / 100);
    }
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    new window.Chart(chartCanvas, {
      type: "bar",
      data: { labels, datasets: [{ label: "Sales (Rs.)", data: values, backgroundColor: "#0f766e", borderRadius: 6 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
        scales: { y: { ticks: { color: dark ? "#9aa4b2" : "#5b6478" }, grid: { color: dark ? "#2a3342" : "#e2e6ef" } },
          x: { ticks: { color: dark ? "#9aa4b2" : "#5b6478" }, grid: { display: false } } } },
    });
  };
  draw();
  refreshIcons();
}