import { renderLogin } from "./pages/login.js";
import { router } from "./router.js";
import { auth } from "./auth.js";
import { h } from "./ui.js";
import { initPWA, initInstallButton } from "./pwa.js";

// Initialize Lucide icons when DOM is ready
document.addEventListener("DOMContentLoaded", () => {
  if (typeof lucide !== "undefined") {
    lucide.createIcons();
  }

  // PWA: register service worker + wire the Install App button
  initPWA();
  initInstallButton("#install-btn");

  // Simple state manager
  let currentUser = null;

  // Show a view and hide others
  function showView(id) {
    document.querySelectorAll("[id$='-view']").forEach((el) => {
      el.hidden = el.id !== id;
    });
  }

  // Load user from localStorage (demo auth)
  function loadUser() {
    const saved = localStorage.getItem("rsms_user");
    if (saved) {
      try {
        currentUser = JSON.parse(saved);
      } catch {
        currentUser = null;
      }
    }
  }

  // Save user to localStorage
  function saveUser(user) {
    currentUser = user;
    localStorage.setItem("rsms_user", JSON.stringify(user));
  }

  // Clear user on logout
  function clearUser() {
    currentUser = null;
    localStorage.removeItem("rsms_user");
  }

  // Update UI elements that depend on user
  function updateUserUI() {
    const nameEl = document.getElementById("user-name");
    const roleEl = document.getElementById("user-role");
    const initialsEl = document.getElementById("user-initials");
    const storeNameEl = document.getElementById("store-name");

    if (currentUser) {
      nameEl.textContent = currentUser.name;
      roleEl.textContent = currentUser.role || "";
      initialsEl.textContent = currentUser.name
        .split(" ")
        .map((p) => p[0])
        .join("")
        .toUpperCase();
      storeNameEl.textContent = currentUser.storeName || "RSMS";
    } else {
      nameEl.textContent = "";
      roleEl.textContent = "";
      initialsEl.textContent = "U";
      storeNameEl.textContent = "RSMS";
    }
  }

  // Handle logout button
  const logoutBtn = document.getElementById("logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      auth.logout().then(() => {
        clearUser();
        updateUserUI();
        showLogin();
      });
    });
  }

  // Show login screen
  function showLogin() {
    showView("login-view");
    const loginRoot = document.getElementById("login-view");
    renderLogin(loginRoot, () => {
      // onSuccess – user is already stored by auth.login
      loadUser(); // refresh from storage
      updateUserUI();
      showApp();
    });
  }

  // Show main app shell
  function showApp() {
    showView("app-view");
    router(); // initialize routing
  }

  // Initial bootstrap
  loadUser();
  if (currentUser) {
    updateUserUI();
    showApp();
  } else {
    showLogin();
  }
});