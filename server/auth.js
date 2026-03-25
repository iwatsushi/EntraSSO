const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");
const jwksClient = require("jwks-rsa");

const TENANT_ID = process.env.TENANT_ID;
const CLIENT_ID = process.env.CLIENT_ID;

// Use "common" JWKS endpoint to support both org and personal accounts
const client = jwksClient({
  jwksUri: "https://login.microsoftonline.com/common/discovery/v2.0/keys",
  cache: true,
  cacheMaxEntries: 5,
  cacheMaxAge: 600000,
});

function getSigningKey(header, callback) {
  client.getSigningKey(header.kid, (err, key) => {
    if (err) return callback(err);
    callback(null, key.getPublicKey());
  });
}

/**
 * Load roles from roles.json (read every time so edits take effect without restart)
 */
function loadRoles() {
  var filePath = path.join(__dirname, "roles.json");
  var raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw);
}

/**
 * Resolve user's role from roles.json by email or oid
 */
function resolveUserRoles(user) {
  var config = loadRoles();
  var email = (user.preferred_username || user.email || "").toLowerCase();
  var oid = user.oid || "";

  for (var [key, role] of Object.entries(config.roles)) {
    if (key.toLowerCase() === email || key === oid) {
      return [role];
    }
  }

  return config.default ? [config.default] : [];
}

/**
 * Middleware: Verify Entra ID ID token + attach app-managed roles
 */
function authMiddleware(req, res, next) {
  var authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "No token provided" });
  }

  var token = authHeader.split(" ")[1];

  // Decode without verification first to inspect the token
  var unverified = jwt.decode(token, { complete: true });
  if (!unverified) {
    return res.status(401).json({ error: "Invalid token format" });
  }
  console.log("Token aud:", unverified.payload.aud, "iss:", unverified.payload.iss);

  jwt.verify(
    token,
    getSigningKey,
    {
      audience: CLIENT_ID,
      algorithms: ["RS256"],
    },
    (err, decoded) => {
      if (err) {
        console.error("Token verification failed:", err.message);
        return res.status(401).json({ error: "Invalid token", detail: err.message });
      }

      // Validate issuer: accept any Entra ID tenant or personal MS account
      var iss = decoded.iss || "";
      var validIssuer =
        /^https:\/\/login\.microsoftonline\.com\/[0-9a-f-]+\/v2\.0$/.test(iss) ||
        /^https:\/\/sts\.windows\.net\/[0-9a-f-]+\/$/.test(iss);
      if (!validIssuer) {
        console.error("Invalid issuer:", iss);
        return res.status(401).json({ error: "Invalid token issuer", issuer: iss });
      }
      decoded.roles = resolveUserRoles(decoded);
      req.user = decoded;
      next();
    }
  );
}

/**
 * Middleware: Require specific roles
 */
function requireRole(allowedRoles) {
  return (req, res, next) => {
    var userRoles = req.user.roles || [];
    var hasRole = userRoles.some((role) => allowedRoles.includes(role));
    if (!hasRole) {
      return res.status(403).json({
        error: "Forbidden",
        message: "Required role: " + allowedRoles.join(" or ") + ". Your roles: " + (userRoles.join(", ") || "none"),
      });
    }
    next();
  };
}

module.exports = { authMiddleware, requireRole };
