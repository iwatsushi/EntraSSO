# Entra ID SSO サンプル - セットアップ手順

## 1. Azure Portal でアプリ登録

### 1-1. アプリ登録の作成

1. [Azure Portal](https://portal.azure.com) → **Microsoft Entra ID** → **App registrations** → **New registration**
2. 以下を入力:
   - **Name**: `EntraSSO-Sample`
   - **Supported account types**: `Accounts in this organizational directory only` (シングルテナント)
   - **Redirect URI**: `Single-page application (SPA)` → `http://localhost:3000`
3. **Register** をクリック

### 1-2. Application ID URI の設定 (API として公開)

1. **Expose an API** → **Set** (Application ID URI)
2. デフォルト `api://<CLIENT_ID>` のまま **Save**
3. **Add a scope** をクリック:
   - Scope name: `access_as_user`
   - Who can consent: `Admins and users`
   - Admin consent display name: `Access EntraSSO Sample`
   - Admin consent description: `Allow the app to access EntraSSO Sample on behalf of the signed-in user`
   - State: **Enabled**

### 1-3. App Roles の定義

**App registrations** → 作成したアプリ → **App roles** → **Create app role** で以下の3つを作成:

| Display name | Value   | Allowed member types | Description        |
|-------------|---------|---------------------|--------------------|
| Admin       | Admin   | Users/Groups        | Full access        |
| Editor      | Editor  | Users/Groups        | Read + Write       |
| Viewer      | Viewer  | Users/Groups        | Read only          |

### 1-4. ユーザーへのロール割り当て

1. **Enterprise applications** → `EntraSSO-Sample` を検索して選択
2. **Users and groups** → **Add user/group**
3. ユーザーを選択 → ロール (Admin/Editor/Viewer) を選択 → **Assign**

## 2. アプリの設定

### 2-1. `.env` ファイル

```bash
cp .env.example .env
```

`.env` を編集:
```
TENANT_ID=<Azure Portal の Directory (tenant) ID>
CLIENT_ID=<App registration の Application (client) ID>
API_CLIENT_ID=<同じ Application (client) ID>
PORT=3000
```

### 2-2. フロントエンド設定

`public/authConfig.js` を編集:
```javascript
const msalConfig = {
  auth: {
    clientId: "<Application (client) ID>",
    authority: "https://login.microsoftonline.com/<Tenant ID>",
    redirectUri: "http://localhost:3000",
  },
  ...
};

const tokenRequest = {
  scopes: ["api://<Application (client) ID>/access_as_user"],
};
```

## 3. 起動

```bash
npm install
npm start
```

http://localhost:3000 にアクセス → **Microsoft でサインイン** をクリック

## 4. 動作確認

| ボタン | Viewer | Editor | Admin |
|--------|--------|--------|-------|
| GET /api/public | ✅ | ✅ | ✅ |
| GET /api/data | ✅ | ✅ | ✅ |
| POST /api/data | ❌ 403 | ✅ | ✅ |
| GET /api/admin/users | ❌ 403 | ❌ 403 | ✅ |
| DELETE /api/data/1 | ❌ 403 | ❌ 403 | ✅ |

## Architecture

```
Browser (MSAL.js)
  ├── Login via Entra ID popup
  ├── Receive ID Token (with roles claim)
  └── Acquire Access Token
        │
        ▼
Express Server
  ├── auth.js: JWT verification via JWKS
  ├── requireRole(): Check App Roles in token
  └── API endpoints with role guards
```
