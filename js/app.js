// Entry point: boots the app, restores the session from the server, loads products, then renders.
import { store } from "./store.js";
import { auth } from "./auth.js";
import { h, toast, refreshIcons, applyLocaleSettings } from "./ui.js";
import { renderLogin } from "./pages/login.js";
import { renderRegister } from "./pages/register.js";
import { routes, navItems } from "./router.js";

const state = { route: "dashboard" };

function applyTheme() {
  const s = store.getSettings();
  const dark = s.theme === "dark";
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  document.getElementById("theme-btn").innerHTML = dark
    ? '<i data-lucide="sun"></i>'
    : '<i data-lucide="moon"></i>';
  applyLocaleSettings(s);
  refreshIcons();
}

function buildNav() {
  const user = auth.current();
  const nav = document.getElementById("nav");
  nav.innerHTML = "";
  let lastGroup = null;
  navItems.forEach((item) => {
    if (!item.roles.includes(user.role)) return;
    if (item.group !== lastGroup) {
      nav.appendChild(h("div", { class: "nav-group" }, item.group));
      lastGroup = item.group;
    }
    nav.appendChild(
      h("a", { href: `#/${item.id}`, class: "nav-link", "data-route": item.id },
        h("i", { "data-lucide": item.icon }), item.label)
    );
  });
  document.getElementById("store-name").textContent = store.getSettings().storeName;
  document.getElementById("user-name").textContent = user.name;
  document.getElementById("user-role").textContent = user.role;
  document.getElementById("user-initials").textContent = user.name.split(" ").map((s) => s[0]).join("").slice(0, 2).toUpperCase();
}

function currentRouteId() {
  const id = (location.hash.replace(/^#\/?/, "") || "dashboard").split("?")[0];
  return routes[id] ? id : "dashboard";
}

// Subscription expiry notice: a small theme-consistent banner above the page.
function subscriptionBanner() {
  const user = auth.current();
  const shop = user?.shop;
  if (!shop || shop.local) return null;
  if (shop.expired) {
    return h("div", { class: "card", style: "border-color:var(--danger);margin-bottom:1rem" },
      h("strong", {}, "Subscription expired."),
      h("p", { class: "muted", style: "margin:.3rem 0 0" },
        "Your plan has ended, so the server has locked access. All your data is safe. To purchase a subscription, contact support or the Super Admin with your shop email and choose a Monthly or Yearly plan — access is restored immediately after renewal."));
  }
  if (shop.expiresAt) {
    const days = Math.ceil((new Date(shop.expiresAt) - Date.now()) / 86400000);
    if (days <= 7 && days >= 0) {
      return h("div", { class: "card", style: "border-color:var(--warning);margin-bottom:1rem" },
        h("strong", {}, `Your ${shop.plan === "demo" ? "demo" : "subscription"} ends in ${days} day${days === 1 ? "" : "s"}.`),
        h("p", { class: "muted", style: "margin:.3rem 0 0" }, "Renew with a Monthly or Yearly plan to keep full access."));
    }
  }
  return null;
}

export function render() {
  const user = auth.current();
  if (!user) return showLogin();
  // Registration/demo pages render on the login screen even while signed out.
  const id = currentRouteId();
  const route = routes[id];
  if (!route.roles.includes(user.role)) {
    location.hash = "#/dashboard";
    return;
  }
  state.route = id;
  document.getElementById("login-view").hidden = true;
  document.getElementById("app-view").hidden = false;
  buildNav();
  document.querySelectorAll(".nav-link").forEach((a) => {
    if (a.dataset.route === id) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.getElementById("crumb").textContent = route.title;
  document.title = `${route.title} - RSMS`;
  const main = document.getElementById("main");
  main.innerHTML = "";
  const banner = subscriptionBanner();
  if (banner) main.appendChild(banner);
  try {
    route.render(main, { navigate: (r) => (location.hash = `#/${r}`), rerender: render });
  } catch (err) {
    console.error(err);
    main.appendChild(h("div", { class: "card" }, h("h2", {}, "Something went wrong"), h("p", { class: "muted" }, "Please reload the page.")));
  }
  refreshIcons();
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("menu-btn").setAttribute("aria-expanded", "false");
}

function showLogin() {
  document.getElementById("app-view").hidden = true;
  document.getElementById("login-view").hidden = false;
  const isRegister = location.hash.startsWith("#/register");
  const target = document.getElementById("login-view");
  const onSuccess = async () => {
    await loadShopData();
    location.hash = "#/dashboard";
    render();
  };
  if (isRegister) renderRegister(target, onSuccess);
  else renderLogin(target, async () => {
    // Sign-in may land on #/register from the login links; normalise first.
    if (location.hash.startsWith("#/register")) location.hash = "#/dashboard";
    await onSuccess();
  });
  refreshIcons();
}

// Fetches the signed-in shop's products from the database. Failure is shown, never hidden.
async function loadShopData() {
  try {
    await store.loadProducts();
  } catch (err) {
    toast(`Could not load products: ${err.message}`, "error");
  }
}

function bindShell() {
  document.getElementById("logout-btn").addEventListener("click", async () => {
    await auth.logout();
    toast("Signed out");
    location.hash = "";
    showLogin();
  });
  document.getElementById("theme-btn").addEventListener("click", () => {
    const s = store.getSettings();
    store.saveSettings({ ...s, theme: s.theme === "dark" ? "light" : "dark" });
    applyTheme();
  });
  const sidebar = document.getElementById("sidebar");
  const menuBtn = document.getElementById("menu-btn");
  menuBtn.addEventListener("click", () => {
    const open = sidebar.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", String(open));
  });
  window.addEventListener("hashchange", () => {
    // Signed-out users can move between login and register screens.
    if (!auth.current() && (location.hash.startsWith("#/register") || location.hash.startsWith("#/login"))) {
      showLogin();
      return;
    }
    render();
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && auth.current()) {
      e.preventDefault();
      location.hash = "#/pos";
    }
  });
}

async function boot() {
  store.init();
  applyTheme();
  bindShell();
  // Restore the server session. If the token is still valid, reload products from the database.
  const user = await auth.restore();
  if (user) {
    await loadShopData();
    render();
  } else {
    showLogin();
  }
  if (!location.hash) location.hash = user ? "#/dashboard" : "";
}

// Lucide and Chart.js load with defer; wait for them before first render.
window.addEventListener("load", () => {
  boot();
});