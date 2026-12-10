// Route table and sidebar navigation. Pages are loaded lazily as the app grows.
import { renderDashboard } from "./pages/dashboard.js";

const ALL = ["Owner", "Manager", "Cashier", "Accountant"];

export const routes = {
  dashboard: { title: "Dashboard", roles: ALL, render: renderDashboard },
};

// Sidebar grouping. Only entries whose route exists are shown.
export const navItems = [
  { id: "dashboard", label: "Dashboard", icon: "layout-dashboard", group: "Overview", roles: ALL },
];