/**
 * Very simple client‑side router using hash changes.
 * Each page module exports a `render(root)` function.
 */

export function router() {
  const routes = {
    "#/dashboard": () => import("./pages/dashboard.js"),
    "#/pos": () => import("./pages/pos.js"),
    "#/products": () => import("./pages/products.js"),
    "#/sales": () => import("./pages/sales.js"),
    "#/purchases": () => import("./pages/purchases.js"),
    "#/expenses": () => import("./pages/expenses.js"),
    "#/khata": () => import("./pages/khata.js"),
    "#/reports": () => import("./pages/reports.js"),
    "#/settings": () => import("./pages/settings.js"),
    "#/admin": () => import("./pages/admin.js"),
    "#/parties": () => import("./pages/parties.js"),
    "#/register": () => import("./pages/register.js"),
    // default route
    "default": () => import("./pages/dashboard.js"),
  };

  function loadRoute() {
    const hash = location.hash || "#/dashboard";
    const loader = routes[hash] || routes["default"];
    loader().then((mod) => {
      const main = document.getElementById("main");
      if (main) {
        main.innerHTML = "";
        if (mod && typeof mod.render === "function") {
          mod.render(main);
        }
      }
    }).catch((err) => {
      console.error("Routing error:", err);
    });
  }

  window.addEventListener("hashchange", loadRoute);
  loadRoute();
}