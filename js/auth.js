// Authentication: demo sign-in with lockout and a session stored in localStorage.
// Production note: replace with server-side bcrypt/argon2 hashing and HTTP-only cookies.
import { store } from "./store.js";

const SESSION_KEY = "rsms.session";
const MAX_ATTEMPTS = 5;
const LOCK_MS = 5 * 60 * 1000;
const attempts = {};

export const auth = {
  current() {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY));
      if (!s || Date.now() > s.expires) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      const user = store.get().users.find((u) => u.id === s.userId && u.active);
      return user || null;
    } catch {
      return null;
    }
  },

  login(email, password) {
    const key = String(email).toLowerCase();
    const a = attempts[key] || { count: 0, until: 0 };
    if (Date.now() < a.until) {
      const mins = Math.ceil((a.until - Date.now()) / 60000);
      return { ok: false, error: `Account locked. Try again in ${mins} minute(s).` };
    }
    const user = store.get().users.find((u) => u.email.toLowerCase() === key && u.active);
    if (!user || user.password !== password) {
      a.count += 1;
      if (a.count >= MAX_ATTEMPTS) { a.until = Date.now() + LOCK_MS; a.count = 0; }
      attempts[key] = a;
      return { ok: false, error: "Email or password is incorrect." };
    }
    attempts[key] = { count: 0, until: 0 };
    localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id, expires: Date.now() + 8 * 60 * 60 * 1000 }));
    return { ok: true, user };
  },

  logout() {
    localStorage.removeItem(SESSION_KEY);
  },
};