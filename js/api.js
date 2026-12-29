/**
 * API helper – builds request URLs relative to the current origin.
 * Provides a unified `api` function that returns JSON and throws a
 * structured `ApiError` on failure.
 */

const API_BASE = "/api";

/**
 * Structured error for API failures.
 */
export class ApiError extends Error {
  /**
   * @param {string} message Human‑readable message
   * @param {number} status HTTP status code (0 for network errors)
   * @param {object} errors Optional error details from the server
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
 * @param {string} endpoint API endpoint starting with `/` (e.g. `/auth/login`)
 * @param {object} options Fetch options (method, body, etc.)
 * @returns {Promise<any>} Parsed JSON response
 * @throws {ApiError} When response is not ok or network fails
 */
export async function api(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const fetchOptions = {
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    ...options,
  };

  // If a body object is supplied, stringify it.
  if (fetchOptions.body && typeof fetchOptions.body === "object") {
    fetchOptions.body = JSON.stringify(fetchOptions.body);
  }

  let response;
  try {
    response = await fetch(url, fetchOptions);
  } catch (networkErr) {
    // Network‑level failure (offline, CORS, etc.)
    throw new ApiError(networkErr.message, 0, {});
  }

  if (!response.ok) {
    let errorData = {};
    let message = response.statusText;
    try {
      const text = await response.text();
      errorData = JSON.parse(text);
      message = errorData.message || message;
    } catch {
      // response not JSON – keep default message
    }
    throw new ApiError(message, response.status, errorData.errors || {});
  }

  // Successful response – parse JSON.
  try {
    return await response.json();
  } catch (parseErr) {
    // Unexpected non‑JSON payload
    throw new ApiError("Invalid JSON response", response.status, {});
  }
}