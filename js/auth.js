/**
 * Demo authentication – stores a single user object in localStorage.
 * In a real app this would call the backend.
 */

export const auth = {
  login(credentials) {
    // Simulate successful login
    const dummyUser = {
      name: credentials.username || "Demo User",
      role: "Owner",
      storeName: "Demo Shop",
    };
    localStorage.setItem("rsms_user", JSON.stringify(dummyUser));
    return Promise.resolve(dummyUser);
  },

  logout() {
    // Clear stored user
    localStorage.removeItem("rsms_user");
    return Promise.resolve();
  },

  getCurrentUser() {
    const stored = localStorage.getItem("rsms_user");
    return stored ? JSON.parse(stored) : null;
  },
};