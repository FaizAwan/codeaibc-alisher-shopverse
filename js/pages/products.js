// Products & stock: catalogue with Add, Edit (pencil), Stock, Deactivate/Activate and Delete.
// Every save, edit, delete and status change waits for the server. Success is shown only after the database confirms.
import { store } from "../store.js";
import { h, money, toPaisa, pageHead, table, pager, badge, openModal, toast, confirmDialog, field, input, select, fmtDateTime, downloadCSV, refreshIcons } from "../ui.js";
import { auth } from "../auth.js";

const PAGE = 10;
// Product IDs with a request in flight. Prevents double submits on the same product.
const busy = new Set();

export function renderProducts(root) {
  const user = auth.current();
  const db = store.get();
  const canEdit = ["Owner", "Manager", "Accountant"].includes(user.role);
  const canDelete = ["Owner", "Manager"].includes(user.role);
  const state = { tab: "list", q: "", cat: "", stock: "", page: 1 };

  const tabs = h("div", { class: "tabs", role: "tablist" });
  const body = h("div");

  const tabDefs = [
    { id: "list", label: "Products" },
    { id: "categories", label: "Categories & Brands" },
    { id: "movements", label: "Stock History" },
    { id: "valuation", label: "Valuation" },
  ];

  function paint() {
    tabs.innerHTML = "";
    tabDefs.forEach((t) => tabs.appendChild(h("button", {
      class: "tab", role: "tab", "aria-selected": String(state.tab === t.id),
      onclick: () => { state.tab = t.id; paint(); },
    }, t.label)));
    body.innerHTML = "";
    if (state.tab === "list") body.appendChild(productList());
    if (state.tab === "categories") body.appendChild(catBrands());
    if (state.tab === "movements") body.appendChild(movements());
    if (state.tab === "valuation") body.appendChild(valuation());
    refreshIcons();
  }

  function productList() {
    const wrap = h("div");
    const rows = () => {
      // Soft-deleted products are hidden from the working list.
      const filtered = store.activeProducts().filter((p) =>
        (!state.q || (p.name + p.code + (p.barcode || "")).toLowerCase().includes(state.q.toLowerCase())) &&
        (!state.cat || p.categoryId === state.cat) &&
        (!state.stock || (state.stock === "out" ? p.stock <= 0 : state.stock === "low" ? p.stock > 0 && p.stock <= p.minStock : p.stock > p.minStock))
      );
      const pageRows = filtered.slice((state.page - 1) * PAGE, state.page * PAGE);
      const cols = [
        { label: "Code", render: (p) => p.code },
        { label: "Product", render: (p) => h("div", {}, h("strong", {}, p.name), h("div", { class: "muted small" }, `${db.categories.find((c) => c.id === p.categoryId)?.name || "-"} · ${db.brands.find((b) => b.id === p.brandId)?.name || "-"}`)) },
        { label: "Cost", num: true, render: (p) => money(p.purchasePrice) },
        { label: "Retail", num: true, render: (p) => money(p.retailPrice) },
        { label: "Stock", num: true, render: (p) => `${p.stock} ${p.unit}` },
        { label: "Status", render: (p) => p.stock <= 0 ? badge("Out", "danger") : p.stock <= p.minStock ? badge("Low", "warning") : badge("OK", "success") },
        { label: "Actions", render: (p) => h("div", { class: "toolbar", style: "margin:0" },
          canEdit ? h("button", { class: "btn btn-sm", "aria-label": `Edit ${p.name}`, title: "Edit product", onclick: () => productForm(p) },
            h("i", { "data-lucide": "pencil" }), " Edit") : null,
          canEdit ? h("button", { class: "btn btn-sm", onclick: () => stockForm(p) }, "Stock") : null,
          canEdit ? statusButton(p) : null,
          canDelete ? deleteButton(p) : null) },
      ];
      return { filtered, pageRows, cols };
    };

    const toolbar = h("div", { class: "toolbar" },
      input({ class: "grow", type: "search", placeholder: "Search name, code or barcode", "aria-label": "Search products", value: state.q,
        oninput: (e) => { state.q = e.target.value; state.page = 1; redraw(); } }),
      select([{ value: "", label: "All categories" }, ...db.categories.map((c) => ({ value: c.id, label: c.name }))],
        { "aria-label": "Filter by category", onchange: (e) => { state.cat = e.target.value; state.page = 1; redraw(); } }),
      select([{ value: "", label: "All stock" }, { value: "low", label: "Low stock" }, { value: "out", label: "Out of stock" }, { value: "ok", label: "In stock" }],
        { "aria-label": "Filter by stock", onchange: (e) => { state.stock = e.target.value; state.page = 1; redraw(); } }),
      canEdit ? h("button", { class: "btn btn-primary", onclick: () => productForm(null) }, h("i", { "data-lucide": "plus" }), "Add product") : null,
      h("button", { class: "btn", onclick: exportCSV }, h("i", { "data-lucide": "download" }), "Export CSV")
    );
    const tableHolder = h("div");
    const pagerHolder = h("div");
    function redraw() {
      const { filtered, pageRows, cols } = rows();
      tableHolder.innerHTML = "";
      tableHolder.appendChild(table(cols, pageRows, { empty: "No products match your filters." }));
      pagerHolder.innerHTML = "";
      pagerHolder.appendChild(pager(filtered.length, state.page, PAGE, (p) => { state.page = p; redraw(); }));
      refreshIcons();
    }
    redraw();
    wrap.append(toolbar, tableHolder, pagerHolder);
    return wrap;
  }

  // Activate / Deactivate. Waits for the server, then refreshes the list. Shows a loading state while saving.
  function statusButton(p) {
    const btn = h("button", { class: "btn btn-sm", "aria-label": `${p.active ? "Deactivate" : "Activate"} ${p.name}` }, p.active ? "Deactivate" : "Activate");
    btn.addEventListener("click", async () => {
      if (busy.has(p.id)) return;
      const ok = await confirmDialog({
        title: p.active ? "Deactivate product?" : "Activate product?",
        message: p.name,
        confirmText: "Confirm",
        danger: p.active,
      });
      if (!ok) return;
      busy.add(p.id);
      btn.disabled = true;
      btn.classList.add("is-loading");
      try {
        await store.toggleProduct(p.id);
        toast(p.active ? "Product deactivated." : "Product activated.", "success");
        paint();
      } catch (err) {
        toast(`Could not update status: ${err.message}`, "error");
        btn.disabled = false;
        btn.classList.remove("is-loading");
      } finally {
        busy.delete(p.id);
      }
    });
    return btn;
  }

  // Delete with confirmation. Only reports success after the server confirms the delete.
  function deleteButton(p) {
    const btn = h("button", {
      class: "btn btn-sm btn-danger",
      "aria-label": `Delete ${p.name}`,
      title: "Delete product",
      onclick: () => confirmDelete(p, btn),
    }, h("i", { "data-lucide": "trash-2" }), " Delete");
    return btn;
  }

  async function confirmDelete(p, btn) {
    if (busy.has(p.id)) return;
    const ok = await confirmDialog({
      title: "Delete product?",
      message: "Are you sure you want to delete this product? This action cannot be undone.",
      confirmText: "Confirm Delete",
      danger: true,
    });
    if (!ok) return;
    busy.add(p.id);
    btn.disabled = true;
    btn.classList.add("is-loading");
    btn.textContent = "Deleting…";
    try {
      await store.deleteProduct(p.id);
      toast("Product deleted successfully.", "success");
      paint();
    } catch (err) {
      toast(`Could not delete product: ${err.message}`, "error");
      btn.disabled = false;
      btn.classList.remove("is-loading");
      btn.innerHTML = "";
      btn.append(h("i", { "data-lucide": "trash-2" }), " Delete");
      refreshIcons();
    } finally {
      busy.delete(p.id);
    }
  }

  // Add (p = null) or Edit (p = existing product). Edit always uses p.id, so it updates the same record.
  function productForm(p) {
    const isNew = !p;
    const v = p || { code: "", barcode: "", name: "", categoryId: db.categories[0]?.id, brandId: db.brands[0]?.id, unit: "pcs", purchasePrice: 0, retailPrice: 0, wholesalePrice: 0, stock: 0, minStock: 5, expiry: "", description: "", imageUrl: "" };
    const f = {
      code: input({ id: "pf-code", value: v.code, required: true }),
      barcode: input({ id: "pf-barcode", value: v.barcode || "", placeholder: "Scan or type barcode", autocomplete: "off" }),
      name: input({ id: "pf-name", value: v.name, required: true }),
      categoryId: select(db.categories.map((c) => ({ value: c.id, label: c.name })), { id: "pf-cat" }),
      brandId: select(db.brands.map((b) => ({ value: b.id, label: b.name })), { id: "pf-brand" }),
      unit: input({ id: "pf-unit", value: v.unit }),
      purchasePrice: input({ id: "pf-cost", type: "number", step: "0.01", min: "0", value: v.purchasePrice / 100 }),
      retailPrice: input({ id: "pf-retail", type: "number", step: "0.01", min: "0", value: v.retailPrice / 100 }),
      wholesalePrice: input({ id: "pf-wholesale", type: "number", step: "0.01", min: "0", value: v.wholesalePrice / 100 }),
      stock: input({ id: "pf-stock", type: "number", min: "0", step: "1", value: v.stock }),
      minStock: input({ id: "pf-min", type: "number", min: "0", value: v.minStock }),
      expiry: input({ id: "pf-expiry", type: "date", value: v.expiry || "" }),
      description: h("textarea", { id: "pf-desc", rows: "2" }, v.description || ""),
      imageUrl: input({ id: "pf-image", type: "url", placeholder: "https://…/photo.jpg", value: v.imageUrl || "" }),
    };
    f.categoryId.value = v.categoryId;
    f.brandId.value = v.brandId;
    const err = h("p", { class: "form-error", role: "alert" });
    const body = h("div", { class: "form-grid" },
      field("Product code / SKU", f.code), field("Barcode", f.barcode), field("Name", f.name),
      field("Category", f.categoryId), field("Brand", f.brandId), field("Unit", f.unit),
      field("Purchase price (Rs.)", f.purchasePrice), field("Selling price (Rs.)", f.retailPrice),
      field("Wholesale price (Rs.)", f.wholesalePrice), field(isNew ? "Opening stock" : "Stock quantity", f.stock),
      field("Minimum stock", f.minStock), field("Expiry date", f.expiry),
      field("Description", f.description), field("Product image URL", f.imageUrl), err);

    openModal({
      title: isNew ? "Add product" : `Edit product: ${p.name}`,
      body,
      actions: [
        { label: "Cancel", onClick: (close) => close() },
        { label: isNew ? "Save product" : "Save changes", primary: true, onClick: async (close) => {
          err.textContent = "";
          const data = {
            id: p?.id,
            code: f.code.value.trim(),
            barcode: f.barcode.value.trim(),
            name: f.name.value.trim(),
            categoryId: f.categoryId.value,
            brandId: f.brandId.value,
            unit: f.unit.value.trim() || "pcs",
            purchasePrice: toPaisa(f.purchasePrice.value),
            retailPrice: toPaisa(f.retailPrice.value),
            wholesalePrice: toPaisa(f.wholesalePrice.value),
            stock: Number(f.stock.value),
            minStock: Number(f.minStock.value) || 0,
            expiry: f.expiry.value,
            description: f.description.value.trim(),
            imageUrl: f.imageUrl.value.trim(),
          };
          // Client-side validation first; the server validates again.
          if (!data.name) return (err.textContent = "Product name cannot be empty");
          if (!data.code) return (err.textContent = "Product code / SKU is required");
          if (!Number.isFinite(Number(f.purchasePrice.value)) || Number(f.purchasePrice.value) < 0) return (err.textContent = "Purchase price must be a valid number");
          if (!Number.isFinite(Number(f.retailPrice.value)) || Number(f.retailPrice.value) < 0) return (err.textContent = "Selling price must be a valid number");
          if (!Number.isInteger(data.stock) || data.stock < 0) return (err.textContent = "Stock quantity must be a whole number, 0 or more");
          if (data.id && busy.has(data.id)) return;
          if (data.id) busy.add(data.id);
          try {
            if (isNew) {
              await store.saveProduct(data);
              toast("Product added successfully.", "success");
            } else {
              await store.updateProduct(data);
              toast("Product updated successfully.", "success");
            }
            close();
            paint();
          } catch (e) {
            // Keep the modal open so the user can fix the value or retry. Nothing is shown as saved.
            err.textContent = e.errors?.sku || e.message;
            toast("Save failed. Your changes were not stored.", "error");
          } finally {
            if (data.id) busy.delete(data.id);
          }
        } },
      ],
    });
  }

  function stockForm(p) {
    const qty = input({ type: "number", id: "sf-qty", placeholder: "Quantity", step: "1" });
    const type = select([
      { value: "adjustment_in", label: "Stock in (receive)" },
      { value: "adjustment_out", label: "Stock out (correction)" },
      { value: "damaged", label: "Damaged" },
      { value: "expired", label: "Expired" },
      { value: "return", label: "Customer return" },
    ], { id: "sf-type" });
    const reason = input({ id: "sf-reason", placeholder: "Reason, e.g. broken jar" });
    const err = h("p", { class: "form-error", role: "alert" });
    openModal({ title: `Adjust stock: ${p.name}`, body: h("div", {},
      h("p", { class: "muted" }, `Current stock: ${p.stock} ${p.unit}`),
      field("Movement type", type), field("Quantity", qty), field("Reason (required)", reason), err), actions: [
      { label: "Cancel", onClick: (c) => c() },
      { label: "Save", primary: true, onClick: (close) => {
        try {
          const q0 = Number(qty.value);
          if (!q0) throw new Error("Enter a quantity");
          const t = type.value;
          const q = ["adjustment_out", "damaged", "expired"].includes(t) ? -Math.abs(q0) : Math.abs(q0);
          store.adjustStock(p.id, q, t, reason.value.trim() || t, user.name);
          close(); toast("Stock updated", "success"); paint();
        } catch (e) { err.textContent = e.message; }
      } },
    ]});
  }

  function catBrands() {
    const wrap = h("div", { class: "grid grid-2" });
    const listBox = (title, items, saveFn, delFn, key) => {
      const nameInput = input({ placeholder: `New ${title.toLowerCase()} name`, "aria-label": `New ${title.toLowerCase()} name` });
      return h("section", { class: "card" },
        h("div", { class: "card-head" }, h("h2", {}, title)),
        h("div", { class: "toolbar" }, nameInput, h("button", { class: "btn btn-primary", onclick: () => {
          if (!nameInput.value.trim()) return toast("Enter a name", "error");
          try { saveFn({ name: nameInput.value.trim() }, user.name); toast("Saved", "success"); paint(); }
          catch (e) { toast(e.message, "error"); }
        } }, "Add")),
        table([
          { label: "Name", render: (x) => x.name },
          { label: "Products", num: true, render: (x) => store.activeProducts().filter((p) => p[key] === x.id).length },
          { label: "", render: (x) => h("button", { class: "btn btn-sm", onclick: async () => {
            const ok = await confirmDialog({ title: `Delete ${title.slice(0, -1).toLowerCase()}?`, message: x.name, confirmText: "Delete", danger: true });
            if (!ok) return;
            try { delFn(x.id, user.name); toast("Deleted", "success"); paint(); } catch (e) { toast(e.message, "error"); }
          } }, "Delete") },
        ], items, { empty: "None yet" })
      );
    };
    wrap.appendChild(listBox("Categories", db.categories, store.saveCategory, store.deleteCategory, "categoryId"));
    wrap.appendChild(listBox("Brands", db.brands, store.saveBrand, store.deleteBrand, "brandId"));
    return wrap;
  }

  function movements() {
    const rows = db.movements.slice(0, 100);
    return table([
      { label: "When", render: (m) => fmtDateTime(m.at) },
      { label: "Product", render: (m) => db.products.find((p) => p.id === m.productId)?.name || "-" },
      { label: "Type", render: (m) => badge(m.type.replace(/_/g, " ")) },
      { label: "Qty", num: true, render: (m) => (m.qty > 0 ? "+" : "") + m.qty },
      { label: "Balance", num: true, render: (m) => m.balanceAfter },
      { label: "Reference", render: (m) => m.reference },
      { label: "By", render: (m) => m.by },
    ], rows, { empty: "No stock movements yet." });
  }

  function valuation() {
    const rows = store.activeProducts().map((p) => ({ ...p, value: p.stock * p.purchasePrice, retailValue: p.stock * p.retailPrice }));
    const total = rows.reduce((a, r) => a + r.value, 0);
    const retail = rows.reduce((a, r) => a + r.retailValue, 0);
    return h("div", {},
      h("p", {}, `Stock value at cost: `, h("strong", {}, money(total)), " · at retail: ", h("strong", {}, money(retail))),
      table([
        { label: "Product", render: (r) => r.name },
        { label: "Stock", num: true, render: (r) => r.stock },
        { label: "Cost value", num: true, render: (r) => money(r.value) },
        { label: "Retail value", num: true, render: (r) => money(r.retailValue) },
      ], rows, { empty: "No products." }));
  }

  function exportCSV() {
    const rows = [["Code", "Barcode", "Name", "Unit", "Cost (Rs.)", "Retail (Rs.)", "Stock", "Min"]];
    store.activeProducts().forEach((p) => rows.push([p.code, p.barcode, p.name, p.unit, p.purchasePrice / 100, p.retailPrice / 100, p.stock, p.minStock]));
    downloadCSV("products.csv", rows);
  }

  root.appendChild(pageHead("Products & Inventory", "Catalogue, stock levels and movement history", []));
  root.append(tabs, body);
  paint();
}