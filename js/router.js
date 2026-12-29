// Route table and sidebar navigation. Each page module exports render(root, ctx).
import { renderDashboard } from "./pages/dashboard.js";
import { renderProducts } from "./pages/products.js";
import { renderStock } from "./pages/stock.js";
import { renderPOS } from "./pages/pos.js";
import { renderSales } from "./pages/sales.js";
import { renderPurchases } from "./pages/purchases.js";
import { renderCustomers, renderSuppliers } from "./pages/parties.js";
import { renderKhata } from "./pages/khata.js";
import { renderExpenses } from "./pages/expenses.js";
import { renderReports } from "./pages/reports.js";
import { renderSettings } from "./pages/settings.js";
import { renderAdmin } from "./pages/admin.js";

const ALL = ["Owner", "Manager", "Cashier", "Accountant"];
const MANAGE = ["Owner", "Manager", "Accountant"];
const SALES_TEAM = ["Owner", "Manager", "Cashier"];

export const routes = {
  dashboard: { title: "Dashboard", roles: ALL, render: renderDashboard },
  pos: { title: "Point of Sale", roles: SALES_TEAM, render: renderPOS },
  sales: { title: "Sales", roles: ALL, render: renderSales },
  products: { title: "Products & Inventory", roles: ALL, render: renderProducts },
  stock: { title: "Stock Management", roles: ALL, render: renderStock },
  purchases: { title: "Purchases", roles: MANAGE, render: renderPurchases },
  customers: { title: "Customers", roles: ALL, render: renderCustomers },
  suppliers: { title: "Suppliers", roles: MANAGE, render: renderSuppliers },
  khata: { title: "Udhaar & Khata", roles: ALL, render: renderKhata },
  expenses: { title: "Expenses", roles: MANAGE, render: renderExpenses },
  reports: { title: "Reports & P&L", roles: MANAGE, render: renderReports },
  settings: { title: "Settings", roles: ["Owner", "Manager"], render: renderSettings },
  admin: { title: "Super Admin", roles: ["superadmin"], render: renderAdmin },
};

// Sidebar grouping. Entries are filtered by role in app.js.
export const navItems = [
  { id: "dashboard", label: "Dashboard", icon: "layout-dashboard", group: "Overview", roles: ALL },
  { id: "pos", label: "POS Billing", icon: "shopping-cart", group: "Sales", roles: SALES_TEAM },
  { id: "sales", label: "Sales & Returns", icon: "receipt", group: "Sales", roles: ALL },
  { id: "khata", label: "Udhaar & Khata", icon: "book-open", group: "Sales", roles: ALL },
  { id: "customers", label: "Customers", icon: "users", group: "Sales", roles: ALL },
  { id: "products", label: "Products & Stock", icon: "package", group: "Inventory", roles: ALL },
  { id: "stock", label: "Stock Management", icon: "boxes", group: "Inventory", roles: ALL },
  { id: "purchases", label: "Purchases", icon: "truck", group: "Inventory", roles: MANAGE },
  { id: "suppliers", label: "Suppliers", icon: "building-2", group: "Inventory", roles: MANAGE },
  { id: "expenses", label: "Expenses", icon: "wallet", group: "Finance", roles: MANAGE },
  { id: "reports", label: "Reports & P&L", icon: "bar-chart-3", group: "Finance", roles: MANAGE },
  { id: "settings", label: "Settings & Users", icon: "settings", group: "Admin", roles: ["Owner", "Manager"] },
  { id: "admin", label: "Super Admin", icon: "shield", group: "Admin", roles: ["superadmin"] },
];