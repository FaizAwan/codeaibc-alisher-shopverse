// Udhaar & Khata: customer receivables, receive payments, manual adjustments and statements.
import { store } from "../store.js";
import { auth } from "../auth.js";
import { h, money, toPaisa, pageHead, table, badge, fmtDateTime, openModal, toast, field, input, select, downloadCSV, refreshIcons } from "../ui.js";

export function renderKhata(root) {
  const user = auth.current();
  const canRecord = ["Owner", "Manager", "Cashier", "Accountant"].includes(user.role);
  const canAdjust = ["Owner", "Manager", "Accountant"].includes(user.role);
  const box = h("div");
  const state = { filter: "all" };

  function balances() {
    const db = store.get();
    return db.customers
      .map((c) => ({ ...c, balance: store.customerBalance(c.id) }))
      .filter((c) => (state.filter === "due" ? c.balance > 0 : true));
  }

  function paint() {
    const db = store.get();
    const rows = balances();
    const totalDue = db.customers.reduce((a, c) => a + Math.max(0, store.customerBalance(c.id)), 0);
    const overLimit = db.customers.filter((c) => c.creditLimit > 0 && store.customerBalance(c.id) > c.creditLimit).length;

    box.innerHTML = "";
    box.appendChild(h("div", { class: "grid grid-kpi", style: "margin-bottom:1rem" },
      h("div", { class: "card kpi" }, h("div", { class: "label" }, "Total Udhaar outstanding"), h("div", { class: "value" }, money(totalDue))),
      h("div", { class: "card kpi" }, h("div", { class: "label" }, "Customers with dues"),
        h("div", { class: "value" }, db.customers.filter((c) => store.customerBalance(c.id) > 0).length)),
      h("div", { class: "card kpi" }, h("div", { class: "label" }, "Over credit limit"), h("div", { class: "value" }, overLimit))
    ));

    box.appendChild(h("div", { class: "tabs", role: "tablist" },
      ["all", "due"].map((f) => h("button", {
        class: "tab", role: "tab", "aria-selected": String(state.filter === f),
        onclick: () => { state.filter = f; paint(); },
      }, f === "all" ? "All customers" : "With dues only"))));

    box.appendChild(table([
      { label: "Customer", render: (c) => h("div", {}, h("strong", {}, c.name), h("div", { class: "muted small" }, c.phone || "No phone")) },
      { label: "Credit limit", num: true, render: (c) => c.creditLimit ? money(c.creditLimit) : "No limit" },
      { label: "Balance", num: true, render: (c) => c.balance > 0 ? badge(money(c.balance), "warning") : money(c.balance) },
      { label: "Actions", render: (c) => h("div", { class: "toolbar", style: "margin:0" },
        canRecord ? h("button", { class: "btn btn-sm btn-primary", disabled: c.balance <= 0, onclick: () => receivePayment(c) }, "Receive payment") : null,
        canAdjust ? h("button", { class: "btn btn-sm", onclick: () => adjustDialog(c) }, "Adjust") : null,
        h("button", { class: "btn btn-sm btn-ghost", onclick: () => statement(c) }, "Statement")) },
    ], rows, { empty: "No customers to show." }));
    refreshIcons();
  }

  function receivePayment(c) {
    const amount = input({ id: "kp-amount", type: "number", min: "0", step: "0.01", value: (store.customerBalance(c.id) / 100).toFixed(2) });
    const method = select(["Cash", "Bank Transfer", "Card", "JazzCash", "EasyPaisa"].map((m) => ({ value: m, label: m })), { id: "kp-method" });
    const notes = input({ id: "kp-notes", placeholder: "Optional note" });
    const err = h("p", { class: "form-error", role: "alert" });
    openModal({
      title: `Receive payment: ${c.name}`,
      body: h("div", {},
        h("p", { class: "muted" }, `Outstanding: ${money(store.customerBalance(c.id))}`),
        field("Amount received (Rs.)", amount), field("Payment method", method), field("Notes", notes), err),
      actions: [
        { label: "Cancel", onClick: (cl) => cl() },
        { label: "Record payment", primary: true, onClick: (cl) => {
          try {
            const receipt = store.receiveCustomerPayment({ customerId: c.id, amount: toPaisa(amount.value), method: method.value, notes: notes.value.trim(), user: user.name });
            cl(); toast(`Payment recorded (${receipt})`, "success"); paint();
          } catch (e) { err.textContent = e.message; }
        } },
      ],
    });
  }

  function adjustDialog(c) {
    const amount = input({ id: "ka-amount", type: "number", min: "0", step: "0.01" });
    const direction = select([{ value: "debit", label: "Add to Udhaar (customer owes more)" }, { value: "credit", label: "Reduce Udhaar (goodwill / correction)" }], { id: "ka-dir" });
    const reason = input({ id: "ka-reason", placeholder: "Required, e.g. price correction" });
    const err = h("p", { class: "form-error", role: "alert" });
    openModal({
      title: `Adjust balance: ${c.name}`,
      body: h("div", {}, field("Direction", direction), field("Amount (Rs.)", amount), field("Reason (required)", reason), err),
      actions: [
        { label: "Cancel", onClick: (cl) => cl() },
        { label: "Save adjustment", primary: true, onClick: (cl) => {
          try {
            store.adjustCustomerBalance({ customerId: c.id, amount: toPaisa(amount.value), direction: direction.value, reason: reason.value.trim(), user: user.name });
            cl(); toast("Balance adjusted", "success"); paint();
          } catch (e) { err.textContent = e.message; }
        } },
      ],
    });
  }

  function statement(c) {
    const rows = store.ledgerFor("customer", c.id).slice().reverse();
    const body = table([
      { label: "Date", render: (e) => fmtDateTime(e.date) },
      { label: "Reference", render: (e) => e.invoiceNo || "-" },
      { label: "Description", render: (e) => e.description },
      { label: "Udhaar (Dr)", num: true, render: (e) => e.debit ? money(e.debit) : "" },
      { label: "Paid (Cr)", num: true, render: (e) => e.credit ? money(e.credit) : "" },
      { label: "Balance", num: true, render: (e) => money(e.running) },
    ], rows, { empty: "No transactions yet." });
    openModal({
      title: `Statement: ${c.name}`,
      body,
      actions: [
        { label: "Export CSV", onClick: () => {
          const out = [["Date", "Reference", "Description", "Debit (Rs.)", "Credit (Rs.)", "Balance (Rs.)"]];
          store.ledgerFor("customer", c.id).forEach((e) => out.push([e.date, e.invoiceNo, e.description, e.debit / 100, e.credit / 100, e.running / 100]));
          downloadCSV(`statement-${c.name.replace(/\s+/g, "-")}.csv`, out);
        } },
        { label: "Close", onClick: (cl) => cl() },
      ],
    });
  }

  root.appendChild(pageHead("Udhaar & Khata", "Customer dues, payments received and statements", []));
  root.appendChild(h("section", { class: "card" }, box));
  paint();
}