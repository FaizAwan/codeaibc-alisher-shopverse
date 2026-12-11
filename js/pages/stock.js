// Stock Management: dedicated page for quantities, status, quick +/- and exact stock updates.
import { store, stockStatus, LOW_STOCK_THRESHOLD } from "../store.js";
import { auth } from "../auth.js";
import { h, pageHead, table, pager, badge, openModal, toast, field, input, select, fmtDateTime, kpi, refreshIcons } from "../ui.js";

const PAGE = 12;
const STATUS_BADGE = {
  in: ["In Stock", "success"],
  low: ["Low Stock", "warning"],
  out: ["Out of Stock", "danger"],
};

export function renderStock(root) {
  const user = auth.current();
  const canEdit = ["Owner", "Manager", "Accountant", "Cashier"].includes(user.role);
  const state = { q: "", cat: "", status: "", page: 1 };
  const db = store.get();
  const kpiBox = h("div", { class: "grid grid-kpi", style: "margin-bottom:1rem" });
  const listBox = h("div");

  function filtered() {
    return store.activeProducts().filter((p) =>
      (!state.q || (p.name + p.code + (p.barcode || "")).toLowerCase().includes(state.q.toLowerCase())) &&
      (!state.cat || p.categoryId === state.cat) &&
      (!state.status || stockStatus(p) === state.status));
  }

  function paintKpis() {
    const all = store.activeProducts();
    const low = all.filter((p) => stockStatus(p) === "low").length;
    const out = all.filter((p) => stockStatus(p) === "out").length;
    kpiBox.innerHTML = "";
    kpiBox.append(
      kpi("Products tracked", String(all.length)),
      kpi("Low stock", String(low), `${LOW_STOCK_THRESHOLD} PCS or less`),
      kpi("Out of stock", String(out)),
      kpi("Units on hand", String(all.reduce((a, p) => a + Math.max(0, p.stock), 0)))
    );
  }

  // Quick adjust: +1 / -1 with a reason. Uses the same validated store path as the modal.
  function quick(p, delta) {
    try {
      if (delta > 0) store.adjustStock(p.id, 1, "adjustment_in", "Quick add (+1)", user.name);
      else store.adjustStock(p.id, -1, "adjustment_out", "Quick remove (-1)", user.name);
      toast(`${p.name}: stock is now ${store.get().products.find((x) => x.id === p.id).stock}`, "success");
      paint();
    } catch (e) { toast(e.message, "error"); }
  }

  // Manage modal: Add, Remove or Set exact, with a live Current -> Updated preview.
  function manageDialog(p) {
    const mode = select([
      { value: "add", label: "Add stock (+)" },
      { value: "remove", label: "Remove stock (−)" },
      { value: "set", label: "Set exact quantity" },
    ], { id: "stk-mode", "aria-label": "Adjustment type" });
    const qty = input({ id: "stk-qty", type: "number", min: "0", step: "1", placeholder: "Number of PCS" });
    const reason = input({ id: "stk-reason", placeholder: "Reason, e.g. received delivery" });
    const preview = h("p", { class: "stock-preview", "aria-live": "polite", style: "font-weight:700" });
    const err = h("p", { class: "form-error", role: "alert" });

    const updated = () => {
      const q = Math.round(Number(qty.value) || 0);
      if (mode.value === "add") return p.stock + q;
      if (mode.value === "remove") return p.stock - q;
      return q;
    };
    const refreshPreview = () => {
      const next = updated();
      preview.textContent = `Current: ${p.stock} PCS  →  Updated: ${Number.isFinite(next) ? next : p.stock} PCS`;
      preview.style.color = next < 0 ? "var(--danger)" : "";
    };
    mode.addEventListener("change", () => {
      qty.placeholder = mode.value === "set" ? "Exact PCS (0 or more)" : "Number of PCS";
      refreshPreview();
    });
    qty.addEventListener("input", refreshPreview);
    refreshPreview();

    openModal({
      title: `Manage stock: ${p.name}`,
      body: h("div", {},
        h("p", { class: "muted" }, `SKU ${p.code} · ${p.unit}`),
        field("Adjustment", mode),
        field("Quantity (PCS)", qty),
        field("Reason (required)", reason),
        preview,
        err),
      actions: [
        { label: "Cancel", onClick: (c) => c() },
        { label: "Save stock", primary: true, onClick: (c) => {
          try {
            const q = Math.round(Number(qty.value));
            if (qty.value === "" || !Number.isFinite(q) || q < 0) throw new Error("Enter a valid quantity (0 or more)");
            if (mode.value === "set") {
              store.setStockExact(p.id, q, reason.value.trim() || "Exact count", user.name);
            } else if (mode.value === "add") {
              if (!q) throw new Error("Enter a quantity to add");
              store.adjustStock(p.id, q, "adjustment_in", reason.value.trim(), user.name);
            } else {
              if (!q) throw new Error("Enter a quantity to remove");
              if (q > p.stock && !store.getSettings().allowNegativeStock) throw new Error(`Cannot remove more than ${p.stock} PCS in stock`);
              store.adjustStock(p.id, -q, "adjustment_out", reason.value.trim(), user.name);
            }
            c();
            toast("Stock updated", "success");
            paint();
          } catch (e) { err.textContent = e.message; }
        } },
      ],
    });
  }

  function historyDialog(p) {
    const rows = store.get().movements.filter((m) => m.productId === p.id).slice(0, 50);
    openModal({
      title: `Stock history: ${p.name}`,
      body: table([
        { label: "Date & time", render: (m) => fmtDateTime(m.at) },
        { label: "Previous", num: true, render: (m) => m.previousStock },
        { label: "Change", num: true, render: (m) => (m.qty > 0 ? "+" : "") + m.qty },
        { label: "New", num: true, render: (m) => m.balanceAfter },
        { label: "Reason", render: (m) => m.reason || m.reference },
        { label: "By", render: (m) => m.by },
      ], rows, { empty: "No stock movements yet." }),
      actions: [{ label: "Close", onClick: (c) => c() }],
    });
  }

  function paintList() {
    const rows = filtered();
    const pageRows = rows.slice((state.page - 1) * PAGE, state.page * PAGE);
    listBox.innerHTML = "";
    listBox.appendChild(table([
      { label: "Product", render: (p) => h("strong", {}, p.name) },
      { label: "SKU", render: (p) => p.code },
      { label: "Category", render: (p) => db.categories.find((c) => c.id === p.categoryId)?.name || "-" },
      { label: "Quantity", num: true, render: (p) => `${p.stock} ${p.unit}` },
      { label: "Status", render: (p) => badge(...STATUS_BADGE[stockStatus(p)]) },
      { label: "Actions", render: (p) => h("div", { class: "toolbar", style: "margin:0;gap:.35rem" },
        canEdit ? h("button", { class: "btn btn-sm", "aria-label": `Remove one PCS of ${p.name}`, title: "Remove 1 PCS", disabled: p.stock <= 0 && !store.getSettings().allowNegativeStock, onclick: () => quick(p, -1) }, "−") : null,
        canEdit ? h("button", { class: "btn btn-sm", "aria-label": `Add one PCS of ${p.name}`, title: "Add 1 PCS", onclick: () => quick(p, 1) }, "+") : null,
        canEdit ? h("button", { class: "btn btn-sm btn-primary", onclick: () => manageDialog(p) }, "Manage stock") : null,
        h("button", { class: "btn btn-sm btn-ghost", onclick: () => historyDialog(p) }, "History")) },
    ], pageRows, { empty: "No products match these filters." }));
    listBox.appendChild(pager(rows.length, state.page, PAGE, (pg) => { state.page = pg; paintList(); }));
    refreshIcons();
  }

  function paint() {
    paintKpis();
    paintList();
  }

  const bind = (fn) => (e) => { fn(e.target.value); state.page = 1; paint(); };
  root.appendChild(pageHead("Stock Management", "Quantities, low-stock alerts and every stock movement", []));
  root.appendChild(kpiBox);
  root.appendChild(h("div", { class: "toolbar" },
    input({ class: "grow", type: "search", placeholder: "Search name, SKU or barcode", "aria-label": "Search stock", oninput: bind((v) => (state.q = v)) }),
    select([{ value: "", label: "All categories" }, ...db.categories.map((c) => ({ value: c.id, label: c.name }))],
      { "aria-label": "Filter by category", onchange: bind((v) => (state.cat = v)) }),
    select([{ value: "", label: "All statuses" }, { value: "in", label: "In Stock" }, { value: "low", label: "Low Stock" }, { value: "out", label: "Out of Stock" }],
      { "aria-label": "Filter by status", onchange: bind((v) => (state.status = v)) })));
  root.appendChild(h("section", { class: "card" }, listBox));
  paint();
}