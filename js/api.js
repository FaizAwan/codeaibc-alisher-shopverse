/**
 * API helper – builds request URLs RELATIVE to the current page so the app also
 * works when it is published inside a sub-folder (never uses root-absolute "/api").
 * Provides a unified `api` function that returns JSON and throws a structured
 * `ApiError` on failure.
 */

const API_BASE = "api";

/**
 * Structured error for API failures.
 */
export class ApiError extends Error {
  /**
   * @param {string} message Human-readable message
   * @param {number} status HTTP status code (0 for network errors)
   * @param {object} errors Optional per-field error details from the server
   */
  constructor(message, status = 0, errors = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}

/**
 * Core request function.
 * @param {string} endpoint Endpoint starting with "/" (e.g. "/auth/login")
 * @param {object} options Fetch options (method, body, etc.)
 * @returns {Promise<any>} Parsed JSON response
 * @throws {ApiError} When the response is not ok or the network fails
 */
export async function api(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const fetchOptions = {
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    ...options,
  };

  if (fetchOptions.body && typeof fetchOptions.body === "object") {
    fetchOptions.body = JSON.stringify(fetchOptions.body);
  }

  let response;
  try {
    response = await fetch(url, fetchOptions);
  } catch (networkErr) {
    // Network-level failure (offline, CORS, etc.)
    throw new ApiError(networkErr.message, 0, {});
  }

  if (!response.ok) {
    let payload = {};
    let message = response.statusText;
    try {
      const text = await response.text();
      payload = JSON.parse(text);
      message = payload.message || message;
    } catch {
      // Response was not JSON – keep the default message.
    }
    throw new ApiError(message, response.status, payload.errors || {});
  }

  try {
    return await response.json();
  } catch {
    throw new ApiError("Invalid JSON response", response.status, {});
  }
}