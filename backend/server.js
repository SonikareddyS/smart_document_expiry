const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();

// CORS
app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:3000",
  credentials: true,
}));

app.use(express.json());

// Routes
const docRoutes = require("./routes/documentRoutes");
const authRoutes = require("./routes/authRoutes");

// Auth routes
app.use("/api/auth", authRoutes);

// Document routes WITHOUT JWT
app.use("/api/docs", docRoutes);

// Cron service
require("./services/cronService");

// Server
app.listen(5000, () => {
  console.log("Server running on port 5000");
});