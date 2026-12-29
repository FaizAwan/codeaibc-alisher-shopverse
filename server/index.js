import express from "express";
import cors from "cors";
import db from "./db.js";

const app = express();
const PORT = process.env.PORT || 3000; // use env var in production
const HOST = "0.0.0.0"; // bind to all interfaces so external requests work

// Middleware
app.use(cors({ origin: "*", credentials: true }));
app.use(express.json());

// Simple health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: Date.now() });
});

// Import routes (login, register, demo, etc.)
import authRoutes from "./routes/auth.js";
app.use("/api", authRoutes);

// Start server after DB connection is verified
async function startServer() {
  try {
    await db.connect(); // will throw on failure
    app.listen(PORT, HOST, () => {
      console.log(`🚀 Server running at http://${HOST}:${PORT}`);
    });
  } catch (err) {
    console.error("❌ Failed to start server – database connection error:", err);
    process.exit(1);
  }
}

startServer();

export default app; // useful for testing