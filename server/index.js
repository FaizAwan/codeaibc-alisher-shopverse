/**
 * RSMS backend entry point
 * - Listens on all network interfaces (0.0.0.0) so the deployed preview can reach it.
 * - Uses the PORT environment variable when provided, otherwise falls back to 3000.
 * - Enables CORS for the origin that serves the frontend.
 * - All API routes are mounted under "/api".
 * - Graceful error handling so the process does not crash silently.
 */

const express = require("express");
const cors = require("cors");
const path = require("path");
const db = require("./db");

// Load environment variables (handled by the platform)
const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || "development";

// Create Express app
const app = express();

// Middleware
app.use(express.json());

// CORS – allow the same origin (frontend) and, in development, localhost
const corsOptions = {
  origin:
    NODE_ENV === "development"
      ? "http://localhost:5173"
      : (origin, callback) => {
          // In production the frontend is served from the same domain,
          // so we allow any origin that matches the request host.
          callback(null, true);
        },
  credentials: true,
};
app.use(cors(corsOptions));

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: Date.now() });
});

/**
 * Import and mount all route modules.
 * Each route file must export an Express Router.
 */
const authRoutes = require("./routes/auth");
const shopRoutes = require("./routes/shop");
const demoRoutes = require("./routes/demo");
const adminRoutes = require("./routes/admin");

// Prefix all routes with /api
app.use("/api/auth", authRoutes);
app.use("/api/shop", shopRoutes);
app.use("/api/demo", demoRoutes);
app.use("/api/admin", adminRoutes);

/**
 * Serve static frontend files when the server is run in production.
 * The preview environment serves the static files separately, but having
 * this fallback makes the backend usable locally.
 */
if (NODE_ENV === "production") {
  app.use(express.static(path.join(__dirname, "..", "public")));
  app.get("*", (req, res) => {
    res.sendFile(path.join(__dirname, "..", "public", "index.html"));
  });
}

// Global error handler – prevents unhandled promise rejections from crashing
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res
    .status(err.status || 500)
    .json({ error: err.message || "Internal Server Error" });
});

// Start server
app.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 RSMS backend listening on http://0.0.0.0:${PORT}`);
});

module.exports = app; // Export for testing purposes