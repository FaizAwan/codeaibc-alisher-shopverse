/**
 * RSMS authentication module.
 *
 * Two operating modes, chosen automatically:
 *  1. Server mode — when the RSMS API (/api) is reachable, login, registration
 *     and logout are validated by the backend (hashed passwords, sessions).
 *  2. Offline mode — when the app runs as a static site (editor preview or a
 *     hosted static build), accounts created on the Register screen are kept in
 *     this browser (localStorage) with salted SHA-256 password hashes and the
 *     session is persisted locally, so the full app keeps working. Shop data
 *     itself lives in the store (localStorage) exactly as before.
 *
 * The signed-in session is persisted so a page refresh keeps you signed in.
 * auth.restore() re-validates server sessions on boot and refreshes local ones.
 */

import { api, ApiError } from "./api.js";
import { uid } from "./ui.js";
import { store } from "./store.js";

const SESSION_KEY = "rsms.session.v1";
const ACCOUNTS_KEY = "rsms.accounts.v1";
const TRIAL_DAYS = 14;

/* ---------- small storage helpers (tolerate corrupted JSON) ---------- */

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

/* ---------- local account store (offline / preview mode) ---------- */

function loadAccounts() {
  return readJSON(ACCOUNTS_KEY, []);
}

function saveAccounts(list) {
  writeJSON(ACCOUNTS_KEY, list);
}

function findAccount(email) {
  const wanted = String(email || "").trim().toLowerCase();
  return loadAccounts().find((a) => a.email.toLowerCase() === wanted) || null;
}

/* ---------- password hashing: plain passwords are never stored ---------- */

function newSalt() {
  return uid("slt_") + Math.random().toString(36).slice(2, 10);
}

async function hashPassword(password, salt) {
  const text = `${salt}:${password}`;
  if (window.crypto && crypto.subtle && window.isSecureContext) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Last resort for non-secure contexts (e.g. opening index.html via file://):
  // a deterministic string hash. Real deployments always use the server (bcrypt).
  let h1 = 0xdeadbeef ^ salt.length;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < data.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ ch, 3266489909);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  return (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
}

/* ---------- session helpers ---------- */

function saveSession(session) {
  writeJSON(SESSION_KEY, session);
}

function readSession() {
  return readJSON(SESSION_KEY, null);
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

// Builds the session object for a locally-registered account, including the
// shop/subscription info the shell uses for the expiry banner.
function localSession(account) {
  const expired = account.trialEndsAt
    ? new Date(account.trialEndsAt).getTime() < Date.now()
    : false;
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    role: account.role,
    mode: "local",
    shop: {
      id: account.shopId,
      name: account.shopName,
      plan: account.plan,
      local: true,
      expiresAt: account.trialEndsAt || null,
      expired,
    },
  };
}

// True when the API server cannot serve the endpoint at all (offline preview,
// missing route, bad gateway). Only then does auth fall back to local accounts —
// real 400/401 responses from a live server are shown to the user as-is.
function serverUnavailable(err) {
  if (!(err instanceof ApiError)) return false;
  return (
    err.status === 0 ||
    err.status === 404 ||
    err.status === 405 ||
    (err.status === 200 && /json/i.test(err.message || ""))
  );
}

/* ---------- public API ---------- */

async function login(email, password) {
  if (!email || !email.trim() || !password) {
    return { ok: false, error: "Enter your email and password." };
  }
  // 1) Try the backend first — it is the source of truth when it is running.
  try {
    const res = await api("/auth/login", {
      method: "POST",
      body: { email: email.trim(), password },
    });
    const user = res.user || {};
    const session = {
      id: user.id,
      name: user.name || email.trim(),
      email: user.email || email.trim(),
      role: user.role || "Owner",
      mode: "server",
      token: res.token || "",
      shop: user.shop || null,
    };
    saveSession(session);
    return { ok: true, user: session };
  } catch (err) {
    if (!serverUnavailable(err)) {
      return { ok: false, error: err.message || "Login failed." };
    }
    // 2) Offline mode: sign in against the local account store.
    const account = findAccount(email);
    if (!account) {
      return { ok: false, error: "No account found for this email. Use Create a shop account below." };
    }
    const hash = await hashPassword(password, account.salt);
    if (hash !== account.passHash) {
      return { ok: false, error: "Incorrect email or password." };
    }
    const session = localSession(account);
    saveSession(session);
    store.init(); // make sure this shop's data is loaded
    return { ok: true, user: session };
  }
}

function validateRegistration({ shopName, name, email, password }) {
  const errors = {};
  if (!shopName || !shopName.trim()) errors.shopName = "Shop name is required";
  if (!name || !name.trim()) errors.name = "Your name is required";
  if (!email || !/^\S+@\S+\.\S+$/.test(email.trim())) errors.email = "Enter a valid email address";
  if (!password || password.length < 8) errors.password = "Password must be at least 8 characters";
  return Object.keys(errors).length ? errors : null;
}

// Creates the account in this browser when the server is not reachable.
function createLocalAccount(data, plan) {
  if (findAccount(data.email)) {
    return { ok: false, errors: { email: "An account with this email already exists. Sign in instead." } };
  }
  const salt = newSalt();
  return hashPassword(data.password, salt).then((passHash) => {
    const account = {
      id: uid("u_"),
      shopId: uid("sh_"),
      shopName: data.shopName.trim(),
      name: data.name.trim(),
      email: data.email.trim().toLowerCase(),
      plan,
      role: "Owner",
      salt,
      passHash,
      createdAt: new Date().toISOString(),
      trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 86400000).toISOString(),
    };
    const accounts = loadAccounts();
    accounts.push(account);
    saveAccounts(accounts);
    store.init(); // prepare this shop's data (sample data included for demos)
    return { ok: true, user: localSession(account) };
  });
}

async function register(data) {
  const errors = validateRegistration(data);
  if (errors) return { ok: false, errors };
  try {
    const res = await api("/auth/register", { method: "POST", body: data });
    const user = res.user || {};
    const session = {
      id: user.id,
      name: user.name || data.name.trim(),
      email: user.email || data.email.trim(),
      role: user.role || "Owner",
      mode: "server",
      token: res.token || "",
      shop: user.shop || null,
    };
    saveSession(session);
    return { ok: true, user: session };
  } catch (err) {
    if (!serverUnavailable(err)) {
      return { ok: false, errors: err.errors || null, error: err.message || "Registration failed." };
    }
    // Server not reachable: create the account locally so the app stays usable.
    return createLocalAccount(data, "trial");
  }
}

async function startDemo(data) {
  const errors = validateRegistration(data);
  if (errors) return { ok: false, errors };
  try {
    const res = await api("/auth/demo", { method: "POST", body: data });
    const user = res.user || {};
    const session = {
      id: user.id,
      name: user.name || data.name.trim(),
      email: user.email || data.email.trim(),
      role: user.role || "Owner",
      mode: "server",
      token: res.token || "",
      shop: user.shop || null,
    };
    saveSession(session);
    return { ok: true, user: session };
  } catch (err) {
    if (!serverUnavailable(err)) {
      return { ok: false, errors: err.errors || null, error: err.message || "Could not start the demo." };
    }
    return createLocalAccount(data, "demo");
  }
}

// Called once on boot. Returns the signed-in user or null.
async function restore() {
  const session = readSession();
  if (!session) return null;
  if (session.mode === "server" && session.token) {
    try {
      const res = await api("/auth/me");
      const updated = { ...session, ...(res.user || {}), token: session.token };
      saveSession(updated);
      return updated;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearSession();
        return null;
      }
      return session; // offline: keep the cached session so the shop still opens
    }
  }
  // Local session: refresh it from the account record (keeps expiry state current).
  const account = findAccount(session.email);
  const fresh = account ? localSession(account) : session;
  saveSession(fresh);
  return fresh;
}

async function logout() {
  const session = readSession();
  if (session && session.mode === "server" && session.token) {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch (err) {
      // Best effort only: the local session is cleared regardless.
      console.warn("Server logout skipped:", err.message);
    }
  }
  clearSession();
}

export const auth = {
  current: readSession,
  restore,
  login,
  register,
  startDemo,
  logout,
};

// Named exports kept for compatibility with earlier code that imported these directly.
export { login, logout, restore, clearSession };