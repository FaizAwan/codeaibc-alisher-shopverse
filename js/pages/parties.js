// Customers and suppliers: contact records, balances, and customer ledger statements.
import { store } from "../store.js";
import { auth } from "../auth.js";
import { h, money, toPaisa, pageHead, table, badge, openModal, toast, confirmDialog, field, input, select, fmtDateTime, downloadCSV, refreshIcons } from "../ui.js";

const PH_RE = /^(03\d{2}-?\d{7}|\+92\d{10}|0\d{2,3}-?\d{6,7})$/;

export function renderCustomers(root) {
  const user = auth.current();
  const canEdit = ["Owner", "Manager", "Cashier", "Accountant"].includes(user.role);
  const box = h("div");
  const q = { v: "" };

  function paint() {
    const db = store.get();
    const rows = db.customers.filter((c) => c.name.toLowerCase().includes(q.v.toLowerCase()) || (c.phone || "").includes(q.v));
    box.innerHTML = "";
    box.appendChild(table([
      { label: "Name", render: (c) => h("div", {}, h("strong", {}, c.name), h("div", { class: "muted small" }, c.phone || "No phone")) },
      { label: "Type", render: (c) => c.type },
      { label: "Credit limit", num: true, render: (c) => c.creditLimit ? money(c.creditLimit) : "—" },
      { label: "Udhaar balance", num: true, render: (c) => { const b = store.customerBalance(c.id); return b > 0 ? badge(money(b), "warning") : money(b); } },
      { label: "", render: (c) => h("div", { class: "toolbar", style: "margin:0" },
        h("button", { class: "btn btn-sm", onclick: () => ledgerDialog(c) }, "Ledger"),
        canEdit ? h("button", { class: "btn btn-sm", onclick: () => customerForm(c) }, "Edit") : null,
        canEdit ? h("button", { class: "btn btn-sm btn-ghost", onclick: () => removeCustomer(c) }, "Remove") : null) },
    ], rows, { empty: "No customers match." }));
    refreshIcons();
  }

  function customerForm(c) {
    const v = c || { name: "", phone: "", type: "Retail", creditLimit: 0, openingBalance: 0 };
    const name = input({ id: "cf-name", value: v.name, required: true });
    const phone = input({ id: "cf-phone", value: v.phone || "", placeholder: "03XX-XXXXXXX" });
    const type = select(["Retail", "Wholesale", "Regular"].map((t) => ({ value: t, label: t })), { id: "cf-type" });
    type.value = v.type;
    const limit = input({ id: "cf-limit", type: "number", min: "0", step: "1", value: v.creditLimit / 100 });
    const err = h("p", { class: "form-error", role: "alert" });
    openModal({ title: c ? "Edit customer" : "Add customer", body: h("div", {},
      field("Full name", name), field("Phone", phone), field("Type", type), field("Credit limit (Rs., 0 = none)", limit), err), actions: [
      { label: "Cancel", onClick: (cl) => cl() },
      { label: "Save", primary: true, onClick: (cl) => {
        try {
          if (!name.value.trim()) throw new Error("Name is required");
          if (phone.value.trim() && !PH_RE.test(phone.value.trim())) throw new Error("Enter a valid Pakistani phone, e.g. 0321-5550001");
          store.saveCustomer({ id: c?.id, name: name.value.trim(), phone: phone.value.trim(), type: type.value, creditLimit: toPaisa(limit.value) }, user.name);
          cl(); toast("Customer saved", "success"); paint();
        } catch (e) { err.textContent = e.message; }
      } },
    ]});
  }

  async function removeCustomer(c) {
    const ok = await confirmDialog({ title: "Remove customer?", message: "Customers with history are deactivated instead of deleted.", confirmText: "Remove", danger: true });
    if (!ok) return;
    const res = store.deleteCustomer(c.id, user.name);
    toast(res === "deactivated" ? "Customer deactivated (has history)" : "Customer removed", "success");
    paint();
  }

  function ledgerDialog(c) {
    const rows = store.ledgerFor("customer", c.id).slice().reverse();
    const body = h("div", {},
      table([
        { label: "Date", render: (e) => fmtDateTime(e.date) },
        { label: "Invoice", render: (e) => e.invoiceNo || "-" },
        { label: "Description", render: (e) => e.description },
        { label: "Udhaar (Dr)", num: true, render: (e) => e.debit ? money(e.debit) : "" },
        { label: "Payment (Cr)", num: true, render: (e) => e.credit ? money(e.credit) : "" },
        { label: "Balance", num: true, render: (e) => money(e.running) },
        { label: "By", render: (e) => e.by },
      ], rows, { empty: "No transactions yet." }));
    openModal({ title: `Ledger: ${c.name}`, body, actions: [
      { label: "Export CSV", onClick: () => {
        const out = [["Date", "Invoice", "Description", "Debit", "Credit", "Balance", "By"]];
        store.ledgerFor("customer", c.id).forEach((e) => out.push([e.date, e.invoiceNo, e.description, e.debit / 100, e.credit / 100, e.running / 100, e.by]));
        downloadCSV(`ledger-${c.name}.csv`, out);
      } },
      { label: "Close", onClick: (cl) => cl() },
    ]});
  }

  root.appendChild(pageHead("Customers", "Contacts, credit limits and Udhaar statements", canEdit ? [
    h("button", { class: "btn btn-primary", onclick: () => customerForm(null) }, h("i", { "data-lucide": "user-plus" }), "Add customer")] : []));
  root.appendChild(h("div", { class: "toolbar" }, input({ class: "grow", type: "search", placeholder: "Search name or phone", "aria-label": "Search customers",
    oninput: (e) => { q.v = e.target.value; paint(); } })));
  root.appendChild(h("section", { class: "card" }, box));
  paint();
}

export function renderSuppliers(root) {
  const user = auth.current();
  const box = h("div");

  function paint() {
    const db = store.get();
    box.innerHTML = "";
    box.appendChild(table([
      { label: "Supplier", render: (s) => s.name },
      { label: "Phone", render: (s) => s.phone || "-" },
      { label: "Payables (Khata)", num: true, render: (s) => { const b = store.supplierBalance(s.id); return b > 0 ? badge(money(b), "warning") : money(b); } },
      { label: "Purchases", num: true, render: (s) => db.purchases.filter((p) => p.supplierId === s.id).length },
      { label: "", render: (s) => h("button", { class: "btn btn-sm", onclick: () => form(s) }, "Edit") },
    ], db.suppliers, { empty: "No suppliers yet." }));
    refreshIcons();
  }

  function form(s) {
    const v = s || { name: "", phone: "" };
    const name = input({ id: "sup-name", value: v.name, required: true });
    const phone = input({ id: "sup-phone", value: v.phone || "" });
    const err = h("p", { class: "form-error", role: "alert" });
    openModal({ title: s ? "Edit supplier" : "Add supplier", body: h("div", {},
      field("Supplier name", name), field("Phone", phone), err), actions: [
      { label: "Cancel", onClick: (c) => c() },
      { label: "Save", primary: true, onClick: (c) => {
        try {
          if (!name.value.trim()) throw new Error("Name is required");
          store.saveSupplier({ id: s?.id, name: name.value.trim(), phone: phone.value.trim() }, user.name);
          c(); toast("Supplier saved", "success"); paint();
        } catch (e) { err.textContent = e.message; }
      } },
    ]});
  }

  root.appendChild(pageHead("Suppliers", "Vendors you buy from and what you owe them", [
    h("button", { class: "btn btn-primary", onclick: () => form(null) }, h("i", { "data-lucide": "plus" }), "Add supplier")]));
  root.appendChild(h("section", { class: "card" }, box));
  paint();
}