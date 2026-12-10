// Expenses: record and review shop expenses by category and date.
import { store } from "../store.js";
import { auth } from "../auth.js";
import { h, money, toPaisa, pageHead, table, pager, openModal, toast, confirmDialog, field, input, select, todayISO, fmtDate, downloadCSV, refreshIcons } from "../ui.js";

const PAGE = 12;

export function renderExpenses(root) {
  const user = auth.current();
  const canDelete = ["Owner", "Manager"].includes(user.role);
  const state = { cat: "", from: "", to: "", page: 1 };
  const box = h("div");

  function filtered() {
    const db = store.get();
    return db.expenses.filter((e) =>
      (!state.cat || e.category === state.cat) &&
      (!state.from || e.date >= state.from) &&
      (!state.to || e.date <= state.to));
  }

  function paint() {
    const db = store.get();
    const rows = filtered();
    const pageRows = rows.slice((state.page - 1) * PAGE, state.page * PAGE);
    const total = rows.reduce((a, e) => a + e.amount, 0);
    const byCat = db.expenseCategories.map((c) => ({ name: c, amount: rows.filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0) }))
      .filter((c) => c.amount > 0);

    box.innerHTML = "";
    box.appendChild(h("div", { class: "grid grid-kpi", style: "margin-bottom:1rem" },
      h("div", { class: "card kpi" }, h("div", { class: "label" }, "Total in view"), h("div", { class: "value" }, money(total)), h("div", { class: "hint" }, `${rows.length} expense(s)`)),
      ...byCat.slice(0, 3).map((c) => h("div", { class: "card kpi" }, h("div", { class: "label" }, c.name), h("div", { class: "value" }, money(c.amount))))
    ));
    box.appendChild(table([
      { label: "Date", render: (e) => fmtDate(e.date) },
      { label: "Category", render: (e) => e.category },
      { label: "Description", render: (e) => e.description || "-" },
      { label: "Paid via", render: (e) => e.method || "Cash" },
      { label: "Amount", num: true, render: (e) => money(e.amount) },
      { label: "By", render: (e) => e.by },
      { label: "", render: (e) => canDelete ? h("button", { class: "btn btn-sm btn-ghost", onclick: () => remove(e) }, "Delete") : null },
    ], pageRows, { empty: "No expenses recorded for this view." }));
    box.appendChild(pager(rows.length, state.page, PAGE, (p) => { state.page = p; paint(); }));
    refreshIcons();
  }

  function addDialog() {
    const db = store.get();
    const category = select(db.expenseCategories.map((c) => ({ value: c, label: c })), { id: "ex-cat" });
    const date = input({ id: "ex-date", type: "date", value: todayISO() });
    const amount = input({ id: "ex-amount", type: "number", min: "0", step: "0.01", placeholder: "0.00" });
    const method = select(["Cash", "Bank Transfer", "JazzCash", "EasyPaisa"].map((m) => ({ value: m, label: m })), { id: "ex-method" });
    const desc = input({ id: "ex-desc", placeholder: "e.g. March shop rent" });
    const err = h("p", { class: "form-error", role: "alert" });
    openModal({
      title: "Add expense",
      body: h("div", { class: "form-grid" },
        field("Category", category), field("Date", date), field("Amount (Rs.)", amount),
        field("Paid via", method), field("Description", desc), err),
      actions: [
        { label: "Cancel", onClick: (c) => c() },
        { label: "Save expense", primary: true, onClick: (c) => {
          try {
            const value = toPaisa(amount.value);
            if (value <= 0) throw new Error("Enter an amount greater than zero");
            if (!date.value) throw new Error("Choose a date");
            store.addExpense({ category: category.value, date: date.value, amount: value, method: method.value, description: desc.value.trim() }, user.name);
            c(); toast("Expense saved", "success"); paint();
          } catch (e) { err.textContent = e.message; }
        } },
      ],
    });
  }

  async function remove(e) {
    const ok = await confirmDialog({ title: "Delete expense?", message: `${e.category}: ${money(e.amount)}`, confirmText: "Delete", danger: true });
    if (!ok) return;
    store.deleteExpense(e.id, user.name);
    toast("Expense deleted", "success");
    paint();
  }

  function exportCSV() {
    const rows = [["Date", "Category", "Description", "Method", "Amount (Rs.)", "By"]];
    filtered().forEach((e) => rows.push([e.date, e.category, e.description, e.method, e.amount / 100, e.by]));
    downloadCSV("expenses.csv", rows);
  }

  const bind = (key) => (e) => { state[key] = e.target.value; state.page = 1; paint(); };
  const db = store.get();
  root.appendChild(pageHead("Expenses", "Rent, bills, salaries and other running costs", [
    h("button", { class: "btn btn-primary", onclick: addDialog }, h("i", { "data-lucide": "plus" }), "Add expense"),
  ]));
  root.appendChild(h("div", { class: "toolbar" },
    select([{ value: "", label: "All categories" }, ...db.expenseCategories.map((c) => ({ value: c, label: c }))],
      { "aria-label": "Filter by category", onchange: bind("cat") }),
    input({ type: "date", "aria-label": "From date", onchange: bind("from") }),
    input({ type: "date", "aria-label": "To date", onchange: bind("to") }),
    h("button", { class: "btn", onclick: exportCSV }, h("i", { "data-lucide": "download" }), "Export CSV")));
  root.appendChild(h("section", { class: "card" }, box));
  paint();
}