// Sales & returns: sales history, invoice view with print, void with reason.
import { store } from "../store.js";
import { auth } from "../auth.js";
import { h, money, pageHead, table, pager, badge, fmtDate, fmtDateTime, openModal, toast, printHtml, downloadCSV, input, select, field, refreshIcons } from "../ui.js";

const PAGE = 12;

export function renderSales(root) {
  const user = auth.current();
  const db = store.get();
  const canVoid = ["Owner", "Manager"].includes(user.role);
  const state = { q: "", status: "", from: "", to: "", page: 1 };
  const listBox = h("div");

  const filtered = () => db.sales.filter((s) =>
    (!state.q || (s.invoiceNo.toLowerCase().includes(state.q.toLowerCase()) ||
      (db.customers.find((c) => c.id === s.customerId)?.name || "").toLowerCase().includes(state.q.toLowerCase()))) &&
    (!state.status || s.status === state.status) &&
    (!state.from || s.date.slice(0, 10) >= state.from) &&
    (!state.to || s.date.slice(0, 10) <= state.to));

  function paint() {
    const rows = filtered();
    const pageRows = rows.slice((state.page - 1) * PAGE, state.page * PAGE);
    listBox.innerHTML = "";
    listBox.appendChild(table([
      { label: "Invoice", render: (s) => h("button", { class: "btn btn-sm btn-ghost", onclick: () => invoice(s) }, s.invoiceNo) },
      { label: "Date", render: (s) => fmtDateTime(s.date) },
      { label: "Customer", render: (s) => db.customers.find((c) => c.id === s.customerId)?.name || "-" },
      { label: "Items", num: true, render: (s) => s.items.reduce((a, i) => a + i.qty, 0) },
      { label: "Total", num: true, render: (s) => money(s.grandTotal) },
      { label: "Paid", num: true, render: (s) => money(s.paid) },
      { label: "Udhaar", num: true, render: (s) => money(s.creditAmount) },
      { label: "Status", render: (s) => s.status === "void" ? badge("Void", "danger") : s.creditAmount > 0 ? badge("Due", "warning") : badge("Paid", "success") },
      { label: "By", render: (s) => s.by },
    ], pageRows, { empty: "No sales match these filters." }));
    listBox.appendChild(pager(rows.length, state.page, PAGE, (p) => { state.page = p; paint(); }));
    refreshIcons();
  }

  function invoice(sale) {
    const s = store.getSettings();
    const cust = db.customers.find((c) => c.id === sale.customerId);
    const node = h("div", { class: "receipt r80" },
      h("div", { class: "center" }, h("strong", {}, s.storeName)),
      h("div", { class: "center" }, s.address),
      h("hr"),
      h("div", {}, `Invoice: ${sale.invoiceNo}`), h("div", {}, `Date: ${fmtDateTime(sale.date)}`), h("div", {}, `Customer: ${cust?.name || "-"}`),
      h("hr"),
      h("table", {}, h("tbody", {}, sale.items.map((i) => h("tr", {},
        h("td", {}, `${i.name} x${i.qty} @ ${money(i.unitPrice)}`), h("td", { style: "text-align:right" }, money(i.lineTotal)))))),
      h("hr"),
      h("div", {}, `Subtotal: ${money(sale.subtotal)}`), h("div", {}, `Discount: ${money(sale.discount)}`),
      h("div", {}, `Tax: ${money(sale.tax)}`), h("strong", {}, `TOTAL: ${money(sale.grandTotal)}`),
      h("div", {}, `Paid: ${money(sale.paid)}`), h("div", {}, `Udhaar: ${money(sale.creditAmount)}`),
      sale.status === "void" ? h("p", { class: "center" }, `VOID — ${sale.voidReason}`) : null);
    const actions = [
      { label: "Close", onClick: (c) => c() },
      { label: "Print", primary: true, onClick: () => printHtml(node.cloneNode(true)) },
    ];
    if (canVoid && sale.status === "completed") {
      actions.splice(1, 0, { label: "Void sale", danger: true, onClick: (c) => voidSale(sale, c) });
    }
    openModal({ title: `Invoice ${sale.invoiceNo}`, body: h("div", { style: "max-width:320px;margin:0 auto" }, node), actions });
  }

  function voidSale(sale, closeInvoice) {
    const reason = input({ id: "void-reason", placeholder: "e.g. wrong customer selected" });
    const err = h("p", { class: "form-error", role: "alert" });
    openModal({ title: `Void ${sale.invoiceNo}?`, body: h("div", {},
      h("p", { class: "muted" }, "Stock and Udhaar will be reversed with new entries. The original record is kept."),
      field("Reason (required)", reason), err), actions: [
      { label: "Cancel", onClick: (c) => c() },
      { label: "Void sale", danger: true, onClick: (c) => {
        try {
          store.voidSale(sale.id, reason.value.trim(), user.name);
          c(); closeInvoice(); toast("Sale voided", "success"); paint();
        } catch (e) { err.textContent = e.message; }
      } },
    ]});
  }

  function exportCSV() {
    const rows = [["Invoice", "Date", "Customer", "Total (Rs.)", "Paid (Rs.)", "Udhaar (Rs.)", "Status", "By"]];
    filtered().forEach((s) => rows.push([s.invoiceNo, s.date, db.customers.find((c) => c.id === s.customerId)?.name || "", s.grandTotal / 100, s.paid / 100, s.creditAmount / 100, s.status, s.by]));
    downloadCSV("sales.csv", rows);
  }

  const bind = (fn) => (e) => { fn(e.target.value); state.page = 1; paint(); };
  root.appendChild(pageHead("Sales & Returns", "Every invoice, with filters and audit-friendly voids", []));
  root.appendChild(h("div", { class: "toolbar" },
    input({ class: "grow", type: "search", placeholder: "Search invoice or customer", "aria-label": "Search sales", oninput: bind((v) => (state.q = v)) }),
    select([{ value: "", label: "All statuses" }, { value: "completed", label: "Completed" }, { value: "void", label: "Void" }],
      { "aria-label": "Filter status", onchange: bind((v) => (state.status = v)) }),
    input({ type: "date", "aria-label": "From date", onchange: bind((v) => (state.from = v)) }),
    input({ type: "date", "aria-label": "To date", onchange: bind((v) => (state.to = v)) }),
    h("button", { class: "btn", onclick: exportCSV }, h("i", { "data-lucide": "download" }), "Export CSV")));
  root.appendChild(h("section", { class: "card" }, listBox));
  paint();
}