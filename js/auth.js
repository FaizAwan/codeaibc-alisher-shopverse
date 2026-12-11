// Authentication: signs in through the API and keeps the bearer token in localStorage.
// Logging out clears only the token. Product data lives in the server database.
import { api, session, ApiError } from "./api.js";

let cachedUser = null;

export const auth = {
  // Synchronous read used by the router. Returns the cached user from the last login or /me call.
  current() {
    return cachedUser;
  },

  // Restores the session on page load by asking the server who the token belongs to.
  async restore() {
    if (!session.getToken()) return null;
    try {
      const { user } = await api("/auth/me");
      cachedUser = user;
      return user;
    } catch {
      session.clear();
      cachedUser = null;
      return null;
    }
  },

  async login(email, password) {
    try {
      const { token, user } = await api("/auth/login", { method: "POST", body: { email, password } });
      session.setToken(token);
      cachedUser = user;
      return { ok: true, user };
    } catch (err) {
      return { ok: false, error: err instanceof ApiError ? err.message : "Sign-in failed" };
    }
  },

  async logout() {
    try { await api("/auth/logout", { method: "POST" }); } catch { /* token may already be gone */ }
    session.clear();
    cachedUser = null;
  },
};