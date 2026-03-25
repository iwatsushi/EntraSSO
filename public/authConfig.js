// =============================================================
// Entra ID configuration - loaded from server at runtime
// =============================================================
let msalConfig = null;
let loginRequest = null;

async function loadAuthConfig() {
  const res = await fetch("/api/auth-config");
  const config = await res.json();

  msalConfig = {
    auth: {
      clientId: config.clientId,
      authority: config.authority,
      redirectUri: config.redirectUri,
    },
    cache: {
      cacheLocation: "sessionStorage",
      storeAuthStateInCookie: false,
    },
  };

  loginRequest = {
    scopes: ["openid", "profile", "email"],
  };

  return msalConfig;
}
