// Settings: store profile, tax and receipt options, localization, user management and audit log.
import { store } from "../store.js";
import { auth } from "../auth.js";
import { h, pageHead, table, badge, fmtDateTime, openModal, toast, field, input, select, refreshIcons, applyLocaleSettings } from "../ui.js";

export function renderSettings(root) {
  const user = auth.current();
  const isOwner = user.role === "Owner";
  const box = h("div");
  const tabs = h("div", { class: "tabs", role: "tablist" });
  const state = { tab: "store" };

  const tabDefs = [
    { id: "store", label: "Store profile" },
    { id: "receipt", label: "Receipt & tax" },
    { id: "locale", label: "Localization" },
    { id: "users", label: "Users" },
    { id: "audit", label: "Audit log" },
  ];

  function paint() {
    tabs.innerHTML = "";
    tabDefs.forEach((t) => tabs.appendChild(h("button", {
      class: "tab", role: "tab", "aria-selected": String(state.tab === t.id),
      onclick: () => { state.tab = t.id; paint(); },
    }, t.label)));
    box.innerHTML = "";
    if (state.tab === "store") box.appendChild(storeForm());
    if (state.tab === "receipt") box.appendChild(receiptForm());
    if (state.tab === "locale") box.appendChild(localeForm());
    if (state.tab === "users") box.appendChild(usersPanel());
    if (state.tab === "audit") box.appendChild(auditPanel());
    refreshIcons();
  }

  function saveSettingsFrom(fields, errBox) {
    try {
      store.saveSettings(fields);
      applyLocaleSettings(store.getSettings());
      document.getElementById("store-name").textContent = store.getSettings().storeName;
      toast("Settings saved", "success");
      errBox.textContent = "";
    } catch (e) { errBox.textContent = e.message; }
  }

  function storeForm() {
    const s = store.getSettings();
    const name = input({ id: "st-name", value: s.storeName });
    const address = input({ id: "st-address", value: s.address });
    const phone = input({ id: "st-phone", value: s.phone });
    const ntn = input({ id: "st-ntn", value: s.ntn || "", placeholder: "Optional" });
    const err = h("p", { class: "form-error", role: "alert" });
    return h("div", { class: "card" },
      h("h2", {}, "Store profile"),
      h("div", { class: "form-grid" }, field("Store name", name), field("Address", address), field("Phone", phone), field("NTN / Tax number (optional)", ntn)),
      err,
      h("div", { class: "form-actions" }, h("button", { class: "btn btn-primary", onclick: () => {
        if (!name.value.trim()) return (err.textContent = "Store name is required");
        saveSettingsFrom({ storeName: name.value.trim(), address: address.value.trim(), phone: phone.value.trim(), ntn: ntn.value.trim() }, err);
      } }, "Save profile")));
  }

  function receiptForm() {
    const s = store.getSettings();
    const tax = input({ id: "st-tax", type: "number", min: "0", max: "100", step: "0.1", value: s.taxRate || 0 });
    const size = select([{ value: "58mm", label: "58mm thermal" }, { value: "80mm", label: "80mm thermal" }], { id: "st-size" });
    size.value = s.receiptSize;
    const prefix = input({ id: "st-prefix", value: s.invoicePrefix, maxlength: "6" });
    const neg = input({ id: "st-neg", type: "checkbox" });
    neg.checked = !!s.allowNegativeStock;
    const err = h("p", { class: "form-error", role: "alert" });
    return h("div", { class: "card" },
      h("h2", {}, "Receipt & tax"),
      h("div", { class: "form-grid" },
        field("Tax rate (%)", tax), field("Receipt paper", size), field("Invoice prefix", prefix),
        h("div", { class: "field" }, h("label", {}, "Allow selling below zero stock"),
          h("label", { class: "small" }, neg, " Enable (not recommended)"))),
      err,
      h("div", { class: "form-actions" }, h("button", { class: "btn btn-primary", onclick: () => {
        const rate = Number(tax.value);
        if (rate < 0 || rate > 100) return (err.textContent = "Tax rate must be between 0 and 100");
        if (!/^[A-Z]{2,6}$/.test(prefix.value.trim())) return (err.textContent = "Prefix: 2-6 capital letters");
        saveSettingsFrom({ taxRate: rate, receiptSize: size.value, invoicePrefix: prefix.value.trim(), allowNegativeStock: neg.checked }, err);
      } }, "Save settings")));
  }

  // Localization: currency, country and date format. Applied everywhere money/dates are shown.
  function localeForm() {
    const s = store.getSettings();
    const CURRENCIES = [
      { code: "PKR", symbol: "Rs.", locale: "en-PK", country: "Pakistan" },
      { code: "USD", symbol: "$", locale: "en-US", country: "United States" },
      { code: "EUR", symbol: "€", locale: "de-DE", country: "Germany / Eurozone" },
      { code: "GBP", symbol: "£", locale: "en-GB", country: "United Kingdom" },
      { code: "AED", symbol: "AED ", locale: "ar-AE", country: "United Arab Emirates" },
      { code: "SAR", symbol: "SAR ", locale: "ar-SA", country: "Saudi Arabia" },
      { code: "INR", symbol: "₹", locale: "en-IN", country: "India" },
      { code: "BDT", symbol: "৳", locale: "bn-BD", country: "Bangladesh" },
    ];
    const currency = select(CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} (${c.symbol.trim()}) — ${c.country}` })), { id: "st-currency" });
    currency.value = s.currency || "PKR";
    const country = input({ id: "st-country", value: s.country || "Pakistan" });
    const format = select([
      { value: "dd/mm/yyyy", label: "DD/MM/YYYY" },
      { value: "mm/dd/yyyy", label: "MM/DD/YYYY" },
      { value: "yyyy-mm-dd", label: "YYYY-MM-DD" },
    ], { id: "st-datefmt" });
    format.value = s.dateFormat || "dd/mm/yyyy";
    const err = h("p", { class: "form-error", role: "alert" });
    return h("div", { class: "card" },
      h("h2", {}, "Localization"),
      h("p", { class: "muted small" }, "Currency and date format apply to every screen, receipt and export. English remains the interface language."),
      h("div", { class: "form-grid" },
        field("Currency", currency), field("Country", country), field("Date format", format)),
      err,
      h("div", { class: "form-actions" }, h("button", { class: "btn btn-primary", onclick: () => {
        const c = CURRENCIES.find((x) => x.code === currency.value);
        if (!country.value.trim()) return (err.textContent = "Country is required");
        saveSettingsFrom({
          currency: c.code, currencySymbol: c.symbol, currencyLocale: c.locale,
          country: country.value.trim(), dateFormat: format.value,
        }, err);
      } }, "Save localization")));
  }

  function usersPanel() {
    const db = store.get();
    const wrap = h("div", {},
      isOwner ? h("div", { class: "toolbar" }, h("button", { class: "btn btn-primary", onclick: () => userForm(null) }, h("i", { "data-lucide": "user-plus" }), "Add user")) : null,
      table([
        { label: "Name", render: (u) => u.name },
        { label: "Email", render: (u) => u.email },
        { label: "Role", render: (u) => badge(u.role) },
        { label: "Status", render: (u) => u.active ? badge("Active", "success") : badge("Disabled", "danger") },
        { label: "", render: (u) => isOwner ? h("button", { class: "btn btn-sm", onclick: () => userForm(u) }, "Edit") : null },
      ], db.users, { empty: "No users." }));
    return wrap;
  }

  function userForm(u) {
    const v = u || { name: "", email: "", role: "Cashier", active: true };
    const name = input({ id: "uf-name", value: v.name });
    const email = input({ id: "uf-email", type: "email", value: v.email });
    const role = select(["Owner", "Manager", "Cashier", "Accountant"].map((r) => ({ value: r, label: r })), { id: "uf-role" });
    role.value = v.role;
    const pass = input({ id: "uf-pass", type: "password", placeholder: u ? "Leave blank to keep" : "At least 6 characters", autocomplete: "new-password" });
    const active = input({ type: "checkbox", id: "uf-active" });
    active.checked = v.active;
    const err = h("p", { class: "form-error", role: "alert" });
    openModal({ title: u ? "Edit user" : "Add user", body: h("div", {},
      field("Full name", name), field("Email (login)", email), field("Role", role), field("Password", pass),
      u ? h("div", { class: "field" }, h("label", { for: "uf-active" }, "Account active"), active) : null, err), actions: [
      { label: "Cancel", onClick: (c) => c() },
      { label: "Save user", primary: true, onClick: (c) => {
        try {
          if (!name.value.trim()) throw new Error("Name is required");
          if (!/^\S+@\S+\.\S+$/.test(email.value.trim())) throw new Error("Enter a valid email");
          if (u && u.id === user.id && !active.checked) throw new Error("You cannot disable your own account");
          store.saveUser({ id: u?.id, name: name.value.trim(), email: email.value.trim(), role: role.value, password: pass.value || undefined, active: active.checked }, user.name);
          c(); toast("User saved", "success"); paint();
        } catch (e) { err.textContent = e.message; }
      } },
    ]});
  }

  function auditPanel() {
    const db = store.get();
    return table([
      { label: "When", render: (a) => fmtDateTime(a.at) },
      { label: "User", render: (a) => a.user },
      { label: "Action", render: (a) => a.action },
      { label: "Detail", render: (a) => a.detail },
    ], db.auditLog.slice(0, 200), { empty: "No activity logged yet." });
  }

  root.appendChild(pageHead("Settings & Users", "Store details, receipts, localization and access control", []));
  root.append(tabs, box);
  paint();
}