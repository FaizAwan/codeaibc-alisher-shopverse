// Shared UI helpers: DOM builder, formatting, toasts, modals, tables, icons.

export const icons = {};

export function refreshIcons() {
  if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
}

// Money: integer paisa in storage; formatted as "Rs. 1,25,000" (Pakistani grouping)
export function money(paisa) {
  const sign = paisa < 0 ? "-" : "";
  const rupees = Math.round(Math.abs(paisa) / 100);
  const s = String(rupees);
  let out;
  if (s.length <= 3) out = s;
  else {
    const last3 = s.slice(-3);
    let rest = s.slice(0, -3);
    const parts = [];
    while (rest.length > 2) {
      parts.unshift(rest.slice(-2));
      rest = rest.slice(0, -2);
    }
    if (rest) parts.unshift(rest);
    out = parts.join(",") + "," + last3;
  }
  return `${sign}Rs. ${out}`;
}

// Convert a user-entered rupee string/number into integer paisa.
export function toPaisa(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fmtDate(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  return d.toLocaleDateString("en-PK", { day: "2-digit", month: "short", year: "numeric" });
}

export function fmtDateTime(iso) {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("en-PK", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function todayISO() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

export function uid(prefix = "") {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Element builder: h("div", {class:"x", onclick: fn}, child1, "text", ...)
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.setAttribute("style", v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function toast(message, type = "info") {
  const root = document.getElementById("toasts");
  const t = h("div", { class: `toast ${type}`, role: type === "error" ? "alert" : "status" }, message);
  root.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

export function confirmDialog({ title, message, confirmText = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    const root = document.getElementById("modal-root");
    const close = (val) => {
      backdrop.remove();
      resolve(val);
    };
    const backdrop = h("div", { class: "modal-backdrop", role: "presentation" },
      h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "cd-title" },
        h("h2", { id: "cd-title" }, title),
        h("p", { class: "muted" }, message),
        h("div", { class: "modal-actions" },
          h("button", { class: "btn", onclick: () => close(false) }, "Cancel"),
          h("button", { class: `btn ${danger ? "btn-danger" : "btn-primary"}`, onclick: () => close(true) }, confirmText)
        )
      )
    );
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(false); });
    root.appendChild(backdrop);
    backdrop.querySelector(".btn:last-child").focus();
  });
}

// Modal with a form body. Returns a handle to close it.
export function openModal({ title, body, actions = [], onClose }) {
  const root = document.getElementById("modal-root");
  const close = () => {
    backdrop.remove();
    if (onClose) onClose();
  };
  const backdrop = h("div", { class: "modal-backdrop" },
    h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "m-title" },
      h("div", { class: "card-head" }, h("h2", { id: "m-title" }, title),
        h("button", { class: "btn btn-ghost icon-only", "aria-label": "Close", onclick: close }, h("i", { "data-lucide": "x" }))),
      body,
      h("div", { class: "modal-actions" }, actions.map((a) => h("button", { class: `btn ${a.primary ? "btn-primary" : ""} ${a.danger ? "btn-danger" : ""}`, onclick: () => a.onClick(close) }, a.label)))
    )
  );
  backdrop.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  root.appendChild(backdrop);
  refreshIcons();
  const first = backdrop.querySelector("input, select, textarea");
  if (first) first.focus();
  return { close };
}

// Responsive table. columns: [{label, render(row) -> node|string, num?}]
export function table(columns, rows, { empty = "No records yet", cards = true } = {}) {
  const wrap = h("div", { class: `table-wrap ${cards ? "cards" : ""}` });
  if (!rows.length) {
    wrap.appendChild(h("div", { class: "empty" }, empty));
    return wrap;
  }
  const thead = h("thead", {}, h("tr", {}, columns.map((c) => h("th", { scope: "col", class: c.num ? "num" : "" }, c.label))));
  const tbody = h("tbody", {}, rows.map((r) => h("tr", {},
    columns.map((c) => h("td", { class: c.num ? "num" : "", "data-label": c.label }, c.render ? c.render(r) : r[c.key]))
  )));
  wrap.appendChild(h("table", {}, thead, tbody));
  return wrap;
}

// Simple pager: returns node; calls onPage(pageNumber)
export function pager(total, page, size, onPage) {
  const pages = Math.max(1, Math.ceil(total / size));
  return h("div", { class: "pager" },
    h("span", { class: "muted small" }, `Page ${page} of ${pages} · ${total} records`),
    h("div", { class: "toolbar", style: "margin:0" },
      h("button", { class: "btn btn-sm", disabled: page <= 1, onclick: () => onPage(page - 1) }, "Previous"),
      h("button", { class: "btn btn-sm", disabled: page >= pages, onclick: () => onPage(page + 1) }, "Next")
    )
  );
}

export function badge(text, type = "") {
  return h("span", { class: `badge ${type ? "badge-" + type : ""}` }, text);
}

export function kpi(label, value, hint = "") {
  return h("div", { class: "card kpi" },
    h("div", { class: "label" }, label),
    h("div", { class: "value" }, value),
    hint ? h("div", { class: "hint" }, hint) : null
  );
}

export function pageHead(title, subtitle, actions = []) {
  return h("div", { class: "page-head" },
    h("div", {}, h("h1", {}, title), subtitle ? h("p", {}, subtitle) : null),
    h("div", { class: "toolbar", style: "margin:0" }, actions)
  );
}

export function field(label, input, error = "") {
  const id = input.id;
  return h("div", { class: "field" },
    h("label", { for: id }, label),
    input,
    h("span", { class: "field-error", id: id + "-error" }, error)
  );
}

export function input(attrs = {}) {
  return h("input", attrs);
}

export function select(options, attrs = {}) {
  return h("select", attrs, options.map((o) => h("option", { value: o.value }, o.label)));
}

// Print a receipt-sized block. Creates #print-area if missing (CSS hides everything else while printing).
export function printHtml(node) {
  let area = document.getElementById("print-area");
  if (!area) {
    area = h("div", { id: "print-area" });
    document.body.appendChild(area);
  }
  area.innerHTML = "";
  area.appendChild(node);
  window.print();
}

// CSV download helper (for reports and exports).
export function downloadCSV(filename, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const a = h("a", { href: URL.createObjectURL(blob), download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
}