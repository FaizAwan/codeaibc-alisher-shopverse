/**
 * API helper – builds request URLs relative to the current origin.
 * In development we run the server on localhost, but in production the
 * frontend is served from the same domain, so we must not use a hard‑coded
 * localhost URL. Using a relative path ("/api/...") works for both cases.
 */

const API_BASE = "/api";

export async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    ...options,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `API error ${response.status}: ${response.statusText} – ${errorText}`
    );
  }
  return response.json();
}

/* Example usage:
   apiRequest("/login", { method: "POST", body: JSON.stringify(data) })
*/