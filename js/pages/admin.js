// Super Admin panel: manage all shops, subscriptions and revenue statistics.
// Server-backed only (the local preview shows a clear notice instead).
import { api } from "../api.js";
import { h, pageHead, table, badge, kpi, toast, confirmDialog, fmtDate, refreshIcons, money } from "../ui.js";

export function renderAdmin(root) {
  const state = { shops: [], stats: null, q: "", status: "" };
  const statsBox = h("div", { class: "grid grid-kpi", style: "margin-bottom:1rem" });
  const listBox = h("div");

  async function load() {
    listBox.innerHTML = "";
    listBox.appendChild(h("p", { class: "muted" }, "Loading…"));
    try {
      const [a, b] = await Promise.all([api("/admin/shops"), api("/admin/stats")]);
      state.shops = a.shops;
      state.stats = b;
      paintStats();
      paintList();
    } catch (err) {
      listBox.innerHTML = "";
      listBox.appendChild(h("div", { class: "card" },
        h("h2", {}, "Super Admin needs the API server"),
        h("p", { class: "muted" }, `${err.message} Start it with npm start in /server, then sign in as the super admin (admin@rsms.app).`)));
    }
    refreshIcons();
  }

  function paintStats() {
    const s = state.stats;
    if (!s) return (statsBox.innerHTML = "");
    const count = (status) => s.shops.filter((x) => x.status === status).reduce((a, x) => a + x.n, 0);
    const active = s.shops.filter((x) => x.status === "active").reduce((a, x) => a + x.n, 0);
    const paid = s.subs.filter((x) => x.plan === "monthly" || x.plan === "yearly").reduce((a, x) => a + x.n, 0);
    statsBox.innerHTML = "";
    statsBox.append(
      kpi("Total shops", String(s.shops.reduce((a, x) => a + x.n, 0))),
      kpi("Active shops", String(active)),
      kpi("Suspended", String(count("suspended"))),
      kpi("Paid subscriptions", String(paid)),
      kpi("Active demos", String(s.subs.filter((x) => x.plan === "demo").reduce((a, x) => a + x.n, 0))),
      kpi(`Indicative revenue (${s.currency})`, money(s.revenue * 100), s.note)
    );
  }

  function paintList() {
    const rows = state.shops.filter((s) =>
      (!state.q || (s.name + s.owner_email).toLowerCase().includes(state.q.toLowerCase())) &&
      (!state.status || s.status === state.status));
    listBox.innerHTML = "";
    listBox.appendChild(table([
      { label: "Shop", render: (s) => h("div", {}, h("strong", {}, s.name), h("div", { class: "muted small" }, s.owner_email)) },
      { label: "Status", render: (s) => badge(s.status, s.status === "active" ? "success" : s.status === "suspended" ? "danger" : "warning") },
      { label: "Plan", render: (s) => s.plan ? badge(s.plan, s.plan === "demo" || s.plan === "trial" ? "" : "success") : "—" },
      { label: "Expires", render: (s) => (s.expires_at ? fmtDate(s.expires_at) : "—") },
      { label: "Type", render: (s) => (s.is_demo ? badge("Demo") : badge("Customer")) },
      { label: "Actions", render: (s) => h("div", { class: "toolbar", style: "margin:0" },
        h("button", { class: "btn btn-sm", onclick: () => setStatus(s, "active") }, "Activate"),
        h("button", { class: "btn btn-sm", onclick: () => setStatus(s, "suspended") }, "Suspend"),
        h("button", { class: "btn btn-sm btn-primary", onclick: () => planDialog(s) }, "Subscription")) },
    ], rows, { empty: "No shops match." }));
    refreshIcons();
  }

  async function setStatus(shop, status) {
    const ok = await confirmDialog({
      title: `${status === "active" ? "Activate" : "Suspend"} ${shop.name}?`,
      message: status === "active"
        ? "The shop regains full access. No data is changed."
        : "The shop loses access until reactivated. All data is kept.",
      confirmText: "Confirm",
      danger: status !== "active",
    });
    if (!ok) return;
    try {
      await api(`/admin/shops/${shop.id}`, { method: "PATCH", body: { status } });
      toast(`Shop ${status}`, "success");
      load();
    } catch (err) { toast(err.message, "error"); }
  }

  function planDialog(shop) {
    const plan = h("select", { id: "ad-plan" },
      h("option", { value: "monthly" }, "Monthly"),
      h("option", { value: "yearly" }, "Yearly"));
    const months = h("input", { id: "ad-months", type: "number", min: "1", value: "1", "aria-label": "Months" });
    const err = h("p", { class: "form-error", role: "alert" });
    const { openModal } = window.__rsmsModal || {};
    // openModal is imported directly below.
    import("../ui.js").then(({ openModal }) => {
      openModal({
        title: `Subscription: ${shop.name}`,
        body: h("div", {},
          h("p", { class: "muted" }, `Current plan: ${shop.plan || "none"}${shop.expires_at ? " · expires " + fmtDate(shop.expires_at) : ""}`),
          h("div", { class: "field" }, h("label", { for: "ad-plan" }, "Plan"), plan),
          h("div", { class: "field" }, h("label", { for: "ad-months" }, "Duration (months; 12 for yearly)"), months), err),
        actions: [
          { label: "Cancel", onClick: (c) => c() },
          { label: "Save subscription", primary: true, onClick: async (c) => {
            try {
              await api(`/admin/shops/${shop.id}`, { method: "PATCH", body: { plan: plan.value, months: Number(months.value) } });
              c(); toast("Subscription saved", "success"); load();
            } catch (e) { err.textContent = e.message; }
          } },
        ],
      });
    });
  }

  const bind = (fn) => (e) => { fn(e.target.value); paintList(); };
  root.appendChild(pageHead("Super Admin", "All shops, subscriptions and revenue", []));
  root.appendChild(h("div", { class: "toolbar" },
    h("input", { class: "grow", type: "search", placeholder: "Search shop or email", "aria-label": "Search shops", oninput: bind((v) => (state.q = v)) }),
    h("select", { "aria-label": "Filter status", onchange: bind((v) => (state.status = v)) },
      h("option", { value: "" }, "All statuses"),
      h("option", { value: "active" }, "Active"),
      h("option", { value: "suspended" }, "Suspended"),
      h("option", { value: "deactivated" }, "Deactivated"))));
  root.appendChild(statsBox);
  root.appendChild(h("section", { class: "card" }, listBox));
  load();
}