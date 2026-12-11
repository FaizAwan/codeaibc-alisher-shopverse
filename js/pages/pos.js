// Point of Sale: keyboard/barcode-ready billing with cart, discounts, split payments, holds and receipts.
import { store } from "../store.js";
import { auth } from "../auth.js";
import { h, money, toPaisa, pageHead, toast, openModal, confirmDialog, printHtml, todayISO, refreshIcons, badge, fmtDateTime } from "../ui.js";

export function renderPOS(root) {
  const user = auth.current();
  const db = store.get();
  const canApproveDiscount = ["Owner", "Manager"].includes(user.role);
  const cart = []; // {productId, name, unitPrice, qty, stock}
  const state = { customerId: "cu1", discount: 0, method: "Cash", tendered: "", query: "", suggestOpen: false };

  const search = h("input", {
    id: "pos-search", type: "search", autocomplete: "off", placeholder: "Scan barcode or type name / code (Enter to add)",
    "aria-label": "Search product or scan barcode",
  });
  const suggestBox = h("div", { class: "suggest", role: "listbox", hidden: true });
  const grid = h("div", { class: "product-grid", role: "list", "aria-label": "Products" });
  const cartBox = h("div", { "aria-live": "polite" });
  const totalsBox = h("div", { class: "totals" });
  const customerSel = h("select", { id: "pos-customer", "aria-label": "Customer" },
    db.customers.filter((c) => c.active).map((c) => h("option", { value: c.id }, c.name + (c.phone ? ` (${c.phone})` : ""))));
  customerSel.value = state.customerId;
  const discountInput = h("input", { id: "pos-discount", type: "number", min: "0", step: "1", value: "0", "aria-label": "Invoice discount (Rs.)" });
  const tenderInput = h("input", { id: "pos-tender", type: "number", min: "0", step: "1", placeholder: "Amount received", "aria-label": "Amount received" });
  const methodSel = h("select", { id: "pos-method", "aria-label": "Payment method" },
    ["Cash", "Bank Transfer", "Card", "JazzCash", "EasyPaisa"].map((m) => h("option", { value: m }, m)));
  const errBox = h("p", { class: "form-error", role: "alert" });

  // Only products that are not soft-deleted can be sold.
  const sellable = () => store.activeProducts().filter((p) => p.active);

  function totals() {
    const subtotal = cart.reduce((s, i) => s + i.unitPrice * i.qty, 0);
    const discount = Math.min(toPaisa(discountInput.value), subtotal);
    const tax = Math.round(((subtotal - discount) * (db.settings.taxRate || 0)) / 100);
    const grand = subtotal - discount + tax;
    return { subtotal, discount, tax, grand };
  }

  function addToCart(p) {
    if (!p) return;
    if (!p.active) return toast("Product is inactive", "error");
    const line = cart.find((i) => i.productId === p.id);
    const nextQty = (line?.qty || 0) + 1;
    if (nextQty > p.stock && !db.settings.allowNegativeStock) return toast(`Only ${p.stock} ${p.unit} in stock`, "error");
    if (line) line.qty = nextQty;
    else cart.push({ productId: p.id, name: p.name, unitPrice: p.retailPrice, qty: 1, stock: p.stock, unit: p.unit });
    paint();
  }

  function matches(q) {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return sellable().filter((p) => p.barcode === s || p.code.toLowerCase() === s ||
      p.name.toLowerCase().includes(s) || p.code.toLowerCase().includes(s)).slice(0, 8);
  }

  function renderSuggest() {
    const list = matches(search.value);
    suggestBox.innerHTML = "";
    if (!list.length || !search.value.trim()) { suggestBox.hidden = true; return; }
    list.forEach((p) => suggestBox.appendChild(h("button", {
      type: "button", role: "option", onclick: () => pick(p),
    }, `${p.name} — ${money(p.retailPrice)} · stock ${p.stock}`)));
    suggestBox.hidden = false;
  }

  function pick(p) {
    addToCart(p);
    search.value = "";
    suggestBox.hidden = true;
    search.focus();
  }

  function paintGrid() {
    grid.innerHTML = "";
    sellable().slice(0, 24).forEach((p) => {
      grid.appendChild(h("button", { class: "product-tile", role: "listitem", disabled: p.stock <= 0 && !db.settings.allowNegativeStock, onclick: () => addToCart(p) },
        h("span", { class: "pname" }, p.name),
        h("span", { class: "muted small" }, money(p.retailPrice)),
        h("span", { class: "small" }, p.stock <= 0 ? "Out of stock" : `${p.stock} ${p.unit}`)));
    });
  }

  function paintCart() {
    cartBox.innerHTML = "";
    if (!cart.length) {
      cartBox.appendChild(h("p", { class: "empty" }, "Cart is empty. Scan or search a product to begin."));
      return;
    }
    cart.forEach((line) => {
      cartBox.appendChild(h("div", { class: "cart-line" },
        h("div", {}, h("strong", {}, line.name), h("div", { class: "muted small" }, `${money(line.unitPrice)} × ${line.qty} ${line.unit}`)),
        h("div", { class: "num" }, money(line.unitPrice * line.qty)),
        h("div", { class: "qty", style: "grid-column:1/-1" },
          h("button", { class: "btn btn-sm", "aria-label": "Decrease quantity", onclick: () => { line.qty--; if (line.qty <= 0) cart.splice(cart.indexOf(line), 1); paint(); } }, "−"),
          h("span", { class: "num", style: "min-width:2rem;text-align:center" }, line.qty),
          h("button", { class: "btn btn-sm", "aria-label": "Increase quantity", onclick: () => {
            if (line.qty + 1 > line.stock && !db.settings.allowNegativeStock) return toast("Not enough stock", "error");
            line.qty++; paint(); } }, "+"),
          h("button", { class: "btn btn-sm", "aria-label": `Edit price for ${line.name}`, onclick: () => editPrice(line) }, "Price"),
          h("button", { class: "btn btn-sm btn-ghost", "aria-label": `Remove ${line.name}`, onclick: () => { cart.splice(cart.indexOf(line), 1); paint(); } }, h("i", { "data-lucide": "trash-2" }))
        )));
    });
  }

  function editPrice(line) {
    if (!canApproveDiscount) return toast("Only Owner or Manager can change prices", "error");
    const input = h("input", { type: "number", min: "0", step: "0.01", value: line.unitPrice / 100, id: "price-edit" });
    const err = h("p", { class: "form-error", role: "alert" });
    openModal({ title: `Price: ${line.name}`, body: h("div", {},
      h("label", { for: "price-edit" }, "Unit price (Rs.)"), input, err), actions: [
      { label: "Cancel", onClick: (c) => c() },
      { label: "Apply", primary: true, onClick: (c) => {
        const v = toPaisa(input.value);
        if (v < 0) return err.textContent = "Price cannot be negative";
        line.unitPrice = v; c(); paint();
      } },
    ]});
  }

  function paintTotals() {
    const t = totals();
    const tendered = toPaisa(tenderInput.value);
    const creditDue = Math.max(0, t.grand - tendered);
    const change = Math.max(0, tendered - t.grand);
    totalsBox.innerHTML = "";
    totalsBox.append(
      h("div", {}, h("span", {}, "Subtotal"), h("span", {}, money(t.subtotal))),
      h("div", {}, h("span", {}, "Discount"), h("span", {}, "−" + money(t.discount))),
      h("div", {}, h("span", {}, `Tax (${db.settings.taxRate || 0}%)`), h("span", {}, money(t.tax))),
      h("div", { class: "grand" }, h("span", {}, "Grand total"), h("span", { id: "pos-grand" }, money(t.grand))),
      h("div", {}, h("span", {}, "Received"), h("span", {}, money(tendered))),
      h("div", {}, h("span", {}, "Change"), h("span", {}, money(change))),
      h("div", {}, h("span", {}, "Udhaar (credit)"), h("span", {}, money(creditDue)))
    );
  }

  function paint() {
    paintCart();
    paintTotals();
    paintGrid();
    refreshIcons();
  }

  async function checkout() {
    errBox.textContent = "";
    if (!cart.length) return (errBox.textContent = "Add items to the cart first");
    const t = totals();
    const tendered = Math.min(toPaisa(tenderInput.value), t.grand);
    const creditDue = t.grand - tendered;
    const cust = db.customers.find((c) => c.id === customerSel.value);
    if (creditDue > 0 && cust.id === "cu1") return (errBox.textContent = "Select a registered customer for credit (Udhaar)");
    let approved = false;
    if (creditDue > 0 && cust.creditLimit > 0) {
      const outstanding = store.customerBalance(cust.id);
      if (outstanding + creditDue > cust.creditLimit) {
        if (!canApproveDiscount) return (errBox.textContent = "Credit limit exceeded. Ask a Manager or Owner to approve.");
        const ok = await confirmDialog({ title: "Credit limit exceeded", message: `${cust.name} would go over the limit of ${money(cust.creditLimit)}. Approve this sale?`, confirmText: "Approve" });
        if (!ok) return;
        approved = true;
      }
    }
    try {
      const sale = store.completeSale({
        customerId: cust.id,
        items: cart.map((i) => ({ productId: i.productId, qty: i.qty, unitPrice: i.unitPrice })),
        discount: t.discount,
        payments: tendered > 0 ? [{ method: methodSel.value, amount: tendered }] : [],
        user: user.name,
        approvedOverLimit: approved,
      });
      toast(`Sale ${sale.invoiceNo} saved`, "success");
      showReceipt(sale, cust);
      cart.length = 0;
      discountInput.value = "0";
      tenderInput.value = "";
      paint();
    } catch (e) {
      errBox.textContent = e.message;
    }
  }

  function hold() {
    if (!cart.length) return toast("Nothing to hold", "error");
    store.holdSale(cart.map((c) => ({ ...c })), customerSel.value, user.name);
    cart.length = 0;
    toast("Sale held. Resume it from the Held list.", "success");
    paint();
  }

  function showHolds() {
    const list = store.get().holds;
    const body = h("div", {}, list.length ? list.map((hd) => h("div", { class: "cart-line" },
      h("div", {}, h("strong", {}, fmtDateTime(hd.at)), h("div", { class: "muted small" }, `${hd.cart.length} item(s)`)),
      h("div", { class: "toolbar", style: "margin:0" },
        h("button", { class: "btn btn-sm btn-primary", onclick: () => {
          cart.length = 0; hd.cart.forEach((c) => cart.push({ ...c })); customerSel.value = hd.customerId;
          store.deleteHold(hd.id); modal.close(); paint(); toast("Hold resumed"); } }, "Resume"),
        h("button", { class: "btn btn-sm", onclick: () => { store.deleteHold(hd.id); modal.close(); showHolds(); } }, "Discard")))) : h("p", { class: "empty" }, "No held sales."));
    const modal = openModal({ title: "Held sales", body, actions: [{ label: "Close", onClick: (c) => c() }] });
  }

  function showReceipt(sale, cust) {
    const s = store.getSettings();
    const size = s.receiptSize === "58mm" ? "r58" : "r80";
    const node = h("div", { class: `receipt ${size}` },
      h("div", { class: "center" }, h("strong", {}, s.storeName)),
      h("div", { class: "center" }, s.address), h("div", { class: "center" }, s.phone),
      h("hr"),
      h("div", {}, `Invoice: ${sale.invoiceNo}`), h("div", {}, `Date: ${fmtDateTime(sale.date)}`),
      h("div", {}, `Customer: ${cust.name}`), h("hr"),
      h("table", {}, h("tbody", {}, sale.items.map((i) => h("tr", {},
        h("td", {}, `${i.name} x${i.qty}`), h("td", { style: "text-align:right" }, money(i.lineTotal)))))),
      h("hr"),
      h("div", {}, `Subtotal: ${money(sale.subtotal)}`), h("div", {}, `Discount: ${money(sale.discount)}`),
      h("div", {}, `Tax: ${money(sale.tax)}`), h("strong", {}, `TOTAL: ${money(sale.grandTotal)}`),
      h("div", {}, `Paid: ${money(sale.paid)}`), h("div", {}, `Udhaar: ${money(sale.creditAmount)}`),
      h("hr"), h("div", { class: "center" }, "Thank you for shopping!"));
    openModal({ title: "Receipt", body: h("div", {}, node), actions: [
      { label: "Close", onClick: (c) => c() },
      { label: "Print receipt", primary: true, onClick: () => printHtml(node.cloneNode(true)) },
    ]});
  }

  // Keyboard & barcode: Enter adds exact barcode/code match, otherwise picks the first suggestion.
  search.addEventListener("input", renderSuggest);
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const q = search.value.trim().toLowerCase();
      const exact = sellable().find((p) => p.barcode === q || p.code.toLowerCase() === q);
      if (exact) return pick(exact);
      const first = matches(search.value)[0];
      if (first) pick(first); else toast("No product found", "error");
    }
  });
  tenderInput.addEventListener("input", paintTotals);
  discountInput.addEventListener("input", () => {
    if (!canApproveDiscount && toPaisa(discountInput.value) > 0) {
      toast("Only Owner or Manager can give invoice discounts", "error");
      discountInput.value = "0";
    }
    paint();
  });
  customerSel.addEventListener("change", () => { state.customerId = customerSel.value; });
  methodSel.addEventListener("change", () => { state.method = methodSel.value; });
  document.addEventListener("keydown", (e) => {
    if (e.key === "F2") { e.preventDefault(); search.focus(); }
    if (e.key === "F4") { e.preventDefault(); checkout(); }
    if (e.key === "F8") { e.preventDefault(); hold(); }
  });

  const left = h("section", { class: "card" },
    h("div", { class: "pos-search" }, h("label", { for: "pos-search", class: "small muted" }, "Product search — press F2 to focus"), search, suggestBox),
    grid);
  const right = h("section", { class: "card", "aria-label": "Cart and payment" },
    h("div", { class: "card-head" }, h("h2", {}, "Cart"),
      h("button", { class: "btn btn-sm", onclick: showHolds }, "Held sales")),
    h("div", { class: "field" }, h("label", { for: "pos-customer" }, "Customer"), customerSel),
    cartBox,
    h("hr", { style: "border:0;border-top:1px solid var(--border);margin:.8rem 0" }),
    totalsBox,
    h("div", { class: "grid", style: "grid-template-columns:1fr 1fr;gap:.6rem;margin-top:.8rem" },
      h("div", { class: "field" }, h("label", { for: "pos-discount" }, "Invoice discount (Rs.)"), discountInput),
      h("div", { class: "field" }, h("label", { for: "pos-tender" }, "Amount received (Rs.)"), tenderInput),
      h("div", { class: "field" }, h("label", { for: "pos-method" }, "Payment method"), methodSel)),
    errBox,
    h("div", { class: "form-actions" },
      h("button", { class: "btn", onclick: hold, title: "F8" }, "Hold (F8)"),
      h("button", { class: "btn btn-primary", id: "pos-checkout", onclick: checkout, title: "F4" }, "Save sale (F4)")),
    h("p", { class: "muted small" }, "Tip: Ctrl/⌘+K opens POS anywhere. Shortcuts: F2 search, F4 save, F8 hold.")
  );

  root.appendChild(pageHead("Point of Sale", `${db.settings.storeName} · ${todayISO()}`));
  root.appendChild(h("div", { class: "grid grid-pos" }, left, right));
  paint();
  search.focus();
}