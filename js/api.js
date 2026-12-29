// Thin fetch client for the SaaS API (auth, registration, demo, admin).
export const API_BASE = "http://localhost:3000/api";
const TOKEN_KEY = "rsms.token";

export const session = {
  getToken: () => localStorage.getItem(TOKEN_KEY),
  setToken: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(message, status, errors = {}, extra = {}) {
    super(message);
    this.status = status;
    this.errors = errors;
    Object.assign(this, extra);
  }
}

export async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(session.getToken() ? { Authorization: `Bearer ${session.getToken()}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check that the API is running (npm start in /server).", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status, data.errors || {},
      { upgrade: data.upgrade === true });
  return data;
}