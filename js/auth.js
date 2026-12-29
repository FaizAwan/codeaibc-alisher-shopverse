/**
 * Authentication module
 * Handles login, logout and session persistence.
 * Updated to import the correct session utilities from store.js.
 */

import { apiCall } from "./api.js";
// The session utilities are defined in store.js, not api.js
import { session, setSession, clearSession } from "./store.js";

const loginForm = document.getElementById("login-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const loginBtn = document.getElementById("login-btn");
const errorBox = document.getElementById("login-error");

/**
 * Perform login using the backend API.
 * On success, store the session token and user info.
 */
async function login(event) {
  event.preventDefault();
  loginBtn.disabled = true;
  errorBox.textContent = "";

  try {
    const response = await apiCall("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: emailInput.value.trim(),
        password: passwordInput.value,
      }),
      headers: { "Content-Type": "application/json" },
    });

    // Expected response: { token, user }
    setSession(response.token, response.user);
    // Notify the rest of the app that a user is now logged in
    window.dispatchEvent(new CustomEvent("session:login", { detail: response.user }));
  } catch (err) {
    console.error("Login failed:", err);
    errorBox.textContent = err.message || "Login failed. Please try again.";
  } finally {
    loginBtn.disabled = false;
  }
}

/**
 * Logout the current user.
 * Clears session data and notifies the app.
 */
function logout() {
  clearSession();
  window.dispatchEvent(new Event("session:logout"));
}

/**
 * Initialize authentication listeners.
 */
function initAuth() {
  if (loginForm) {
    loginForm.addEventListener("submit", login);
  }

  // Expose logout function globally for UI components
  window.rsmsLogout = logout;

  // If a session already exists (e.g., after page refresh), broadcast it
  if (session?.token) {
    window.dispatchEvent(new CustomEvent("session:login", { detail: session.user }));
  }
}

// Auto‑run on module load
initAuth();

export { login, logout };