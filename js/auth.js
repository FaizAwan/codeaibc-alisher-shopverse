import { api, ApiError } from "./api.js";

/**
 * Simple auth client.
 * In a real deployment it talks to the backend; for this static demo it
 * stores a fake user in localStorage.
 */
export const auth = {
  async login(email, password) {
    try {
      // Try real API first; if it fails (e.g., no backend) fall back to demo mode
      const res = await api("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      // Expect { user, token }
      localStorage.setItem("rsms_user", JSON.stringify(res.user));
      return { ok: true, user: res.user };
    } catch (e) {
      if (e instanceof ApiError) {
        // If server returns 401, show its message
        if (e.status === 401) {
          return { ok: false, error: e.message };
        }
        // Otherwise, fallback to demo credentials
        if (email === "demo@example.com" && password === "demo123") {
          const demoUser = {
            id: "demo",
            name: "Demo User",
            email,
            role: "owner",
            storeName: "Demo Shop",
          };
          localStorage.setItem("rsms_user", JSON.stringify(demoUser));
          return { ok: true, user: demoUser };
        }
        return { ok: false, error: e.message };
      }
      return { ok: false, error: "Network error" };
    }
  },

  async logout() {
    // In a real app you'd inform the server; here we just clear storage
    localStorage.removeItem("rsms_user");
    return { ok: true };
  },

  getCurrentUser() {
    const data = localStorage.getItem("rsms_user");
    return data ? JSON.parse(data) : null;
  },
};