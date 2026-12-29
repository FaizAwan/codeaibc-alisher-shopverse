import { api, ApiError } from "./api.js";
import { store, session } from "./store.js";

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
            ca