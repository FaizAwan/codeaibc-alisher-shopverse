const express = require("express");
const path = require("path");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
require("dotenv").config();

const apiRouter = require("./routes/api"); // assuming you have an API router
const db = require("./db");

const app = express();

// Security & logging
app.use(helmet());
app.use(cors({ origin: true, credentials: true }));
app.use(morgan("combined"));
app.use(express.json());

// Serve static frontend files
app.use(express.static(path.join(__dirname, ".."))); // root folder contains index.html, css, js, etc.

// API routes under /api
app.use("/api", apiRouter);

// Fallback for SPA – return index.html for any non‑API route
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "index.html"));
});

// Start server
const PORT = process.env.PORT || 5000;
app.listen(PORT, "0.0.0.0", async () => {
  try {
    await db.connect(); // ensure DB connection on start
    console.log(`🚀 Server running on http://0.0.0.0:${PORT}`);
  } catch (err) {
    console.error("❌ Database connection failed:", err);
    process.exit(1);
  }
});

module.exports = app; // export for testing if needed