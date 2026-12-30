import { renderDashboard } from "./pages/dashboard.js";
import { renderPos } from "./pages/pos.js";
import { renderProducts } from "./pages/products.js";
import { renderParties } from "./pages/parties.js";
import { renderPurchases } from "./pages/purchases.js";
import { renderSales } from "./pages/sales.js";
import { renderKhata } from "./pages/khata.js";
import { renderExpenses } from "./pages/expenses.js";
import { renderReports } from "./pages/reports.js";
import { renderSettings } from "./pages/settings.js";
import { renderStock } from "./pages/stock.js";
import { renderAdmin } from "./pages/admin.js";
import { renderRegister } from "./pages/register.js";

/**
 * Very small client‑side router based on hash changes.
 * Each route renders its component into the <main id="main"> element.
 */
export function router() {
  const main = document.getElementById("main");

  function render(route) {
    main.innerHTML = "";
    switch (route) {
      case "":
      case "dashboard":
        renderDashboard(main);
        break;
      case "pos":
        renderPos(main);
        break;
      case "products":
        renderProducts(main);
        break;
      case "parties":
        renderParties(main);
        break;
      case "purchases":
        renderPurchases(main);
        break;
      case "sales":
        renderSales(main);
        break;
      case "khata":
        renderKhata(main);
        break;
      case "expenses":
        renderExpenses(main);
        break;
      case "reports":
        renderReports(main);
        break;
      case "settings":
        renderSettings(main);
        break;
      case "stock":
        renderStock(main);
        break;
      case "admin":
        renderAdmin(main);
        break;
      case "register":
        renderRegister(main);
        break;
      default:
        main.textContent = "Page not found";
    }
    // Update breadcrumb (very simple)
    const crumb = document.getElementById("crumb");
    crumb.textContent = route || "dashboard";
  }

  window.addEventListener("hashchange", () => {
    const route = location.hash.replace(/^#\/?/, "");
    render(route);
  });

  // Initial render
  const initialRoute = location.hash.replace(/^#\/?/, "");
  render(initialRoute);
}