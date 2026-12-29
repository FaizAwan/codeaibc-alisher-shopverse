// Authentication: signs in through the API and keeps the bearer token in localStorage.
// All credentials live on the server (bcrypt-hashed); nothing is validated client-side.
import { api, session, ApiError } from "./api.js";
import { store } from "./store.js";

let cachedUser = null;
const LOCAL_KEY = "rsms.localUser";
const LOCAL_TOKEN = "local-demo";

export const auth = {
  // Synchronous read used by the router. Returns the cached user from the last login or /me call.
  current() {
    return cachedUser;
  },

  // Restores the session on page load. A local-demo session is restored without the server;
  // a real token is checked against the server.
  async restore() {
    const token = session.getToken();
    if (token === LOCAL_TOKEN) {
      try {
        cachedUser = JSON.parse(localStorage.getItem(LOCAL_KEY) || "null");
      } catch {
        cachedUser = null;
      }
      if (cachedUser) return cachedUser;
      session.clear();
      return null;
    }
    if (!token) return null;
    try {
      const { user } = await api("/auth/me");
      cachedUser = user;
      return user;
    } catch (err) {
      // Server unreachable: keep an existing local session working (offline continuity).
      if (err instanceof ApiError && err.status === 0) {
        try {
          const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || "null");
          if (saved) {
            session.setToken(LOCAL_TOKEN);
            cachedUser = saved;
            return saved;
          }
        } catch { /* fall through to sign-out */ }
      }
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

  // Shop owner registration (server mode). Returns {ok, user} or {ok:false, error, errors}.
  async register(data) {
    try {
      const { token, user } = await api("/auth/register", { method: "POST", body: data });
      session.setToken(token);
      cachedUser = user;
      return { ok: true, user };
    } catch (err) {
      if (err instanceof ApiError)
        return { ok: false, error: err.message, errors: err.errors || {}, offline: err.status === 0 };
      return { ok: false, error: "Registration failed" };
    }
  },

  // Private 14-day demo account: the visitor's own email + password, a separate
  // demo shop with sample data, and identical features to a paid account.
  async startDemo(data) {
    try {
      const { token, user, days } = await api("/auth/demo", { method: "POST", body: data });
      session.setToken(token);
      cachedUser = user;
      return { ok: true, user, days };
    } catch (err) {
      if (err instanceof ApiError)
        return { ok: false, error: err.message, errors: err.errors || {}, offline: err.status === 0 };
      return { ok: false, error: "Could not start the demo" };
    }
  },

  async logout() {
    if (session.getToken() !== LOCAL_TOKEN) {
      try { await api("/auth/logout", { method: "POST" }); } catch { /* token may already be gone */ }
    }
    session.clear();
    try { localStorage.removeItem(LOCAL_KEY); } catch { /* ignore */ }
    cachedUser = null;
  },
};