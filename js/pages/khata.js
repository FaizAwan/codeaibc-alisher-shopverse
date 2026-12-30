// Udhaar & Khata: customer receivables, receive payments, manual adjustments and statements.
// Full customer management: Add, Edit, Delete (with confirmation) and search by name or mobile.
import { store } from "../store.js";
import { auth } from "../auth.js";
import { h, money, toPaisa, pageHead, table, badge, fmtDateTime, openModal, toast, confirmDialog, field, input, select, downloadCSV, refreshIcons } from "../ui.js";

const PH_RE = /^(03\d{2}-?\d{7}|\+92\d{10}|0\d{2,3}-?\d{6,7})$/;

export function renderKhata(root) {
  const user = auth.current();
  const canRecord = ["Owner", "Manager", "Cashier", "Accountant"].includes(user.role);
  const canManage = ["Owner", "Manager", "Accountant"].includes(user.role);
  const canDelete = ["Owner", "Manager"].includes(user.role);
  const box = h("div");
  const state = { filter: "all", q: "" };

  function balances() {
    const db = store.get();
    const q = state.q.trim().toLowerCase();
    return db.customers
      .map((c) => ({ ...c, balance: store.customerBalance(c.id) }))
      .filter((c) => (state.filter === "due" ? c.balance > 0 : true))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone || "").replace(/[\s-]/g, "").includes(q.replace(/[\s-]/g, "")));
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
      { label: "Customer", render: (c) => h("div", {},
        h("strong", {}, c.name),
        h("div", { class: "muted small" }, c.phone || "No phone"),
        c.address ? h("div", { class: "muted small" }, c.address) : null,
        c.notes ? h("div", { class: "muted small", title: c.notes }, `Note: ${c.notes}`) : null) },
      { label: "Type", render: (c) => c.type || "Retail" },
      { label: "Credit limit", num: true, render: (c) => c.creditLimit ? money(c.creditLimit) : "No limit" },
      { label: "Balance", num: true, render: (c) => c.balance > 0 ? badge(money(c.balance), "warning") : money(c.balance) },
      { label: "Actions", render: (c) => h("div", { class: "toolbar", style: "margin:0" },
        canRecord ? h("button", { class: "btn btn-sm btn-primary", disabled: c.balance <= 0, onclick: () => receivePayment(c) }, "Receive payment") : null,
        canManage ? h("button", { class: "btn btn-sm", "aria-label": `Edit ${c.name}`, onclick: () => customerForm(c) }, "Edit") : null,
        canDelete ? h("button", { class: "btn btn-sm btn-ghost", "aria-label": `Delete ${c.name}`, onclick: () => removeCustomer(c) }, "Delete") : null,
        h("button", { class: "btn btn-sm btn-ghost", onclick: () => statement(c) }, "Statement")) },
    ], rows, { empty: state.q ? "No customers match your search." : "No customers yet. Use Add customer to create one." }));
    refreshIcons();
  }

  // Add (c = null) or Edit (c = existing customer). Opening balance only applies to new customers.
  function customerForm(c) {
    const isNew = !c;
    const v = c || { name: "", phone: "", address: "", notes: "", type: "Retail", creditLimit: 0, openingBalance: 0 };
    const name = input({ id: "kf-name", value: v.name, required: true });
    const phone = input({ id: "kf-phone", value: v.phone || "", placeholder: "03XX-XXXXXXX", inputmode: "tel" });
    const address = input({ id: "kf-address", value: v.address || "", placeholder: "Optional" });
    const notes = h("textarea", { id: "kf-notes", rows: "2", placeholder: "Optional" }, v.notes || "");
    const type = select(["Retail", "Wholesale", "Regular"].map((t) => ({ value: t, label: t })), { id: "kf-type" });
    type.value = v.type;
    const limit = input({ id: "kf-limit", type: "number", min: "0", step: "1", value: v.creditLimit / 100 });
    const opening = isNew
      ? input({ id: "kf-opening", type: "number", min: "0", step: "0.01", value: "0", placeholder: "0.00" })
      : null;
    const err = h("p", { class: "form-error", role: "alert" });
    openModal({
      title: isNew ? "Add customer" : `Edit customer: ${c.name}`,
      body: h("div", { class: "form-grid" },
        field("Customer name", name),
        field("Mobile number", phone),
        field("Address (optional)", address),
        field("Customer notes (optional)", notes),
        field("Type", type),
        field("Credit limit (Rs., 0 = none)", limit),
        isNew ? field("Opening balance / old Udhaar (Rs.)", opening) : null,
        err),
      actions: [
        { label: "Cancel", onClick: (cl) => cl() },
        { label: isNew ? "Save customer" : "Save changes", primary: true, onClick: (cl) => {
          try {
            if (!name.value.trim()) throw new Error("Customer name is required");
            if (phone.value.trim() && !PH_RE.test(phone.value.trim())) throw new Error("Enter a valid Pakistani phone, e.g. 0321-5550001");
            store.saveCustomer({
              id: c?.id,
              name: name.value.trim(),
              phone: phone.value.trim(),
              address: address.value.trim(),
              notes: notes.value.trim(),
              type: type.value,
              creditLimit: toPaisa(limit.value),
              openingBalance: isNew ? toPaisa(opening.value) : 0,
            }, user.name);
            cl();
            toast(isNew ? "Customer saved permanently" : "Customer updated", "success");
            paint();
          } catch (e) { err.textContent = e.message; }
        } },
      ],
    });
  }

  async function removeCustomer(c) {
    const ok = await confirmDialog({
      title: "Delete customer?",
      message: `${c.name}${c.phone ? ` (${c.phone})` : ""} will be permanently removed from your records. Customers with transaction history are deactivated instead, so reports stay correct. This cannot be undone.`,
      confirmText: "Delete customer",
      danger: true,
    });
    if (!ok) return;
    const res = store.deleteCustomer(c.id, user.name);
    toast(res === "deactivated" ? "Customer deactivated (has transaction history)" : "Customer permanently deleted", "success");
    paint();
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

  const searchInput = input({
    class: "grow", type: "search", placeholder: "Search customer by name or mobile number",
    "aria-label": "Search customers by name or mobile number",
    oninput: (e) => { state.q = e.target.value; paint(); },
  });

  root.appendChild(pageHead("Udhaar & Khata", "Customer dues, payments received and statements", canManage ? [
    h("button", { class: "btn btn-primary", onclick: () => customerForm(null) }, h("i", { "data-lucide": "user-plus" }), "Add customer"),
  ] : []));
  root.appendChild(h("div", { class: "toolbar" }, searchInput));
  root.appendChild(h("section", { class: "card" }, box));
  paint();
}