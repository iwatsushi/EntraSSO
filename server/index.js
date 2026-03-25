require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const { authMiddleware, requireRole } = require("./auth");
const rolesFile = require("path").join(__dirname, "roles.json");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

// Serve MSAL browser bundle (UMD) from node_modules
app.get("/lib/msal-browser.min.js", (req, res) => {
  res.sendFile(path.join(__dirname, "../node_modules/@azure/msal-browser/lib/msal-browser.min.js"));
});

// --- Auth config endpoint (serves Entra ID settings to the frontend) ---
app.get("/api/auth-config", (req, res) => {
  res.json({
    clientId: process.env.CLIENT_ID,
    authority: `https://login.microsoftonline.com/${process.env.AUTHORITY || process.env.TENANT_ID}`,
    redirectUri: `http://localhost:${PORT}`,
    apiScope: `api://${process.env.API_CLIENT_ID || process.env.CLIENT_ID}/access_as_user`,
  });
});

// --- Role management API (get current role assignments) ---
app.get("/api/roles", authMiddleware, (req, res) => {
  const config = JSON.parse(require("fs").readFileSync(rolesFile, "utf-8"));
  res.json(config);
});

// --- Role management API (update role for a user - Admin only) ---
app.put("/api/roles/:email", authMiddleware, requireRole(["Admin"]), (req, res) => {
  const { role } = req.body;
  if (!["Admin", "Editor", "Viewer"].includes(role)) {
    return res.status(400).json({ error: "Invalid role. Must be Admin, Editor, or Viewer" });
  }
  const email = decodeURIComponent(req.params.email);
  const config = JSON.parse(require("fs").readFileSync(rolesFile, "utf-8"));
  config.roles[email] = role;
  require("fs").writeFileSync(rolesFile, JSON.stringify(config, null, 2), "utf-8");
  res.json({ message: `Role for ${email} set to ${role}`, roles: config.roles });
});

// --- Public endpoint (no auth required) ---
app.get("/api/public", (req, res) => {
  res.json({ message: "This is a public endpoint. No authentication required." });
});

// --- Protected endpoint (any authenticated user) ---
app.get("/api/profile", authMiddleware, (req, res) => {
  res.json({
    message: "Authenticated successfully",
    user: {
      name: req.user.name,
      email: req.user.preferred_username || req.user.email,
      oid: req.user.oid,
      roles: req.user.roles || [],
    },
  });
});

// --- Viewer+ endpoint ---
app.get("/api/data", authMiddleware, requireRole(["Admin", "Editor", "Viewer"]), (req, res) => {
  res.json({
    data: [
      { id: 1, title: "Report A", status: "Published", createdBy: "admin@example.com" },
      { id: 2, title: "Report B", status: "Draft", createdBy: "editor@example.com" },
      { id: 3, title: "Report C", status: "Published", createdBy: "admin@example.com" },
    ],
  });
});

// --- Editor+ endpoint ---
app.post("/api/data", authMiddleware, requireRole(["Admin", "Editor"]), (req, res) => {
  const { title } = req.body;
  res.json({
    message: `Data "${title}" created successfully`,
    createdBy: req.user.preferred_username,
    role: req.user.roles,
  });
});

// --- Admin only endpoint ---
app.get("/api/admin/users", authMiddleware, requireRole(["Admin"]), (req, res) => {
  res.json({
    users: [
      { name: "Admin User", email: "admin@example.com", role: "Admin" },
      { name: "Editor User", email: "editor@example.com", role: "Editor" },
      { name: "Viewer User", email: "viewer@example.com", role: "Viewer" },
    ],
  });
});

app.delete("/api/data/:id", authMiddleware, requireRole(["Admin"]), (req, res) => {
  res.json({ message: `Data ${req.params.id} deleted successfully (Admin only)` });
});

// SPA fallback
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../public/index.html"));
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Tenant ID: ${process.env.TENANT_ID}`);
  console.log(`Client ID: ${process.env.CLIENT_ID}`);
});
