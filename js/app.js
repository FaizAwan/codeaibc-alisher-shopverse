// Entry point: boots the app, restores the session from the server, loads products, then renders.
import { store } from "./store.js";
import { auth } from "./auth.js";
import { h, toast, icons, refreshIcons, money } from "./ui.js";
import { renderLogin } from "./pages/login.js";
import { routes, navItems } from "./router.js";

const state = { route: "dashboard" };

function applyTheme() {
  const dark = store.getSettings().theme === "dark";
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  document.getElementById("theme-btn").innerHTML = dark
    ? '<i data-lucide="sun"></i>'
    : '<i data-lucide="moon"></i>';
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

export function render() {
  const user = auth.current();
  if (!user) return showLogin();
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
  renderLogin(document.getElementById("login-view"), async () => {
    await loadShopData();
    if (!location.hash) location.hash = "#/dashboard";
    render();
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
  window.addEventListener("hashchange", render);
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