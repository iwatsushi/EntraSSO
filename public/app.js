// =============================================================
// MSAL instance & state
// =============================================================
let msalInstance = null;
let currentAccount = null;
let userRolesCache = [];

// =============================================================
// Initialize
// =============================================================
async function initialize() {
  var debugLog = [];
  debugLog.push("URL: " + window.location.href);
  debugLog.push("Hash: " + (window.location.hash || "(none)"));

  try {
    var config = await loadAuthConfig();
    debugLog.push("Config loaded: clientId=" + config.auth.clientId);
    msalInstance = new msal.PublicClientApplication(config);
    await msalInstance.initialize();
    debugLog.push("MSAL initialized OK");
  } catch (err) {
    debugLog.push("MSAL init ERROR: " + err.message);
    showDebug(debugLog);
    return;
  }

  // Handle redirect response
  try {
    var response = await msalInstance.handleRedirectPromise();
    debugLog.push("handleRedirectPromise: " + (response ? "got response" : "null"));
    if (response && response.account) {
      currentAccount = response.account;
      debugLog.push("Redirect login: " + currentAccount.username);
    }
  } catch (err) {
    debugLog.push("Redirect ERROR: " + err.message);
  }

  // Check for cached account
  if (!currentAccount) {
    var accounts = msalInstance.getAllAccounts();
    debugLog.push("Cached accounts: " + accounts.length);
    if (accounts.length > 0) {
      currentAccount = accounts[0];
      debugLog.push("Restored: " + currentAccount.username);
    }
  }

  // Fetch roles from server if logged in
  if (currentAccount) {
    await fetchUserRoles();
    debugLog.push("Roles: " + JSON.stringify(userRolesCache));
  } else {
    debugLog.push("Not logged in");
  }

  showDebug(debugLog);

  // Enable login button
  var loginBtn = document.getElementById("login-btn");
  if (loginBtn) {
    loginBtn.disabled = false;
    loginBtn.textContent = "Microsoft でサインイン";
  }

  updateUI();
}

function showDebug(lines) {
  var el = document.getElementById("debug-output");
  if (el) el.textContent = lines.join("\n");
}

// =============================================================
// Login / Logout (redirect flow)
// =============================================================
function login() {
  msalInstance.loginRedirect(loginRequest);
}

function logout() {
  msalInstance.logoutRedirect({
    account: currentAccount,
    postLogoutRedirectUri: window.location.origin,
  });
}

// =============================================================
// Get ID token for API calls
// =============================================================
async function getIdToken() {
  if (!currentAccount) return null;

  try {
    // Request ID token silently using basic scopes
    var response = await msalInstance.acquireTokenSilent({
      scopes: ["openid", "profile", "email"],
      account: currentAccount,
    });
    return response.idToken;
  } catch (err) {
    console.warn("Silent token failed:", err);
    return null;
  }
}

// =============================================================
// Fetch user roles from server
// =============================================================
async function fetchUserRoles() {
  try {
    var token = await getIdToken();
    if (!token) return [];
    var res = await fetch("/api/profile", {
      headers: { Authorization: "Bearer " + token },
    });
    if (res.ok) {
      var data = await res.json();
      userRolesCache = data.user.roles || [];
      return userRolesCache;
    } else {
      var errData = await res.json();
      console.error("Profile API error:", errData);
    }
  } catch (err) {
    console.error("Failed to fetch roles:", err);
  }
  return [];
}

function getUserRoles() {
  return userRolesCache;
}

// =============================================================
// UI Update
// =============================================================
function updateUI() {
  var loginSection = document.getElementById("login-section");
  var appSection = document.getElementById("app-section");
  var headerRight = document.getElementById("header-right");

  if (currentAccount) {
    loginSection.style.display = "none";
    appSection.style.display = "block";

    var roles = getUserRoles();
    var roleText = roles.length > 0 ? roles.join(", ") : "No roles assigned";

    headerRight.innerHTML =
      '<div class="user-info">' +
        "<span>" + (currentAccount.name || currentAccount.username) + "</span>" +
        '<span class="roles">' + roleText + "</span>" +
        '<button class="btn-logout" onclick="logout()">Sign Out</button>' +
      "</div>";

    var claims = currentAccount.idTokenClaims || {};
    document.getElementById("profile-info").innerHTML =
      '<table style="font-size:14px;">' +
        '<tr><td style="padding:4px 12px 4px 0;color:#666;">Name</td><td>' + currentAccount.name + "</td></tr>" +
        '<tr><td style="padding:4px 12px 4px 0;color:#666;">Email</td><td>' + currentAccount.username + "</td></tr>" +
        '<tr><td style="padding:4px 12px 4px 0;color:#666;">Object ID</td><td>' + (claims.oid || "N/A") + "</td></tr>" +
        '<tr><td style="padding:4px 12px 4px 0;color:#666;">Roles</td><td><strong>' + roleText + "</strong></td></tr>" +
        '<tr><td style="padding:4px 12px 4px 0;color:#666;">Tenant ID</td><td>' + (claims.tid || "N/A") + "</td></tr>" +
      "</table>";
  } else {
    loginSection.style.display = "block";
    appSection.style.display = "none";
    headerRight.innerHTML = '<button class="btn-login" onclick="login()">Sign In</button>';
  }
}

// =============================================================
// API calls
// =============================================================
async function callApi(endpoint, resultElementId, withAuth) {
  if (withAuth === undefined) withAuth = true;
  var el = document.getElementById(resultElementId);
  el.textContent = "Loading...";
  el.className = "result";

  try {
    var headers = {};
    if (withAuth) {
      var token = await getIdToken();
      if (!token) {
        el.textContent = "Error: Could not acquire token";
        el.className = "result error";
        return;
      }
      headers["Authorization"] = "Bearer " + token;
    }

    var response = await fetch(endpoint, { headers: headers });
    var data = await response.json();

    if (response.ok) {
      el.textContent = JSON.stringify(data, null, 2);
      el.className = "result success";
    } else {
      el.textContent = response.status + " " + response.statusText + "\n" + JSON.stringify(data, null, 2);
      el.className = "result error";
    }
  } catch (err) {
    el.textContent = "Error: " + err.message;
    el.className = "result error";
  }
}

async function createData() {
  var el = document.getElementById("create-result");
  el.textContent = "Loading...";

  try {
    var token = await getIdToken();
    if (!token) {
      el.textContent = "Error: Could not acquire token";
      el.className = "result error";
      return;
    }

    var response = await fetch("/api/data", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "New Report " + new Date().toLocaleTimeString() }),
    });

    var data = await response.json();
    el.textContent = JSON.stringify(data, null, 2);
    el.className = response.ok ? "result success" : "result error";
  } catch (err) {
    el.textContent = "Error: " + err.message;
    el.className = "result error";
  }
}

async function deleteData() {
  var el = document.getElementById("admin-result");
  el.textContent = "Loading...";

  try {
    var token = await getIdToken();
    if (!token) {
      el.textContent = "Error: Could not acquire token";
      el.className = "result error";
      return;
    }

    var response = await fetch("/api/data/1", {
      method: "DELETE",
      headers: { Authorization: "Bearer " + token },
    });

    var data = await response.json();
    el.textContent = JSON.stringify(data, null, 2);
    el.className = response.ok ? "result success" : "result error";
  } catch (err) {
    el.textContent = "Error: " + err.message;
    el.className = "result error";
  }
}

// =============================================================
// Start
// =============================================================
initialize();
