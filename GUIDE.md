# Microsoft Entra ID SSO 実装ガイド ～つまずきポイント付き～

Express + JavaScript (MSAL.js) で Entra ID SSO と ロールベースアクセス制御を実装するサンプルの構築手順と、実際に遭遇した問題・解決策をまとめたガイドです。

---

## 目次

1. [画面イメージ](#画面イメージ)
2. [アーキテクチャ概要](#アーキテクチャ概要)
3. [Azure Portal の設定](#azure-portal-の設定)
4. [実装のポイント](#実装のポイント)
5. [つまずきポイントと解決策](#つまずきポイントと解決策)
6. [セットアップ手順](#セットアップ手順)

---

## 画面イメージ

### サインイン前

ロールごとの権限一覧とサインインボタンが表示されます。

![サインイン前の画面](docs/images/signin_before.png)

### サインイン後（Editor ロール）

ユーザー情報・ロールが表示され、各 API を実際にテストできます。
Editor ロールでは「データ閲覧」「データ作成」は成功しますが、「Admin Operations」は 403 Forbidden になります。

![サインイン後の画面](docs/images/signin_after.png)

---

## アーキテクチャ概要

```
Browser (MSAL.js v5)
  ├── loginRedirect で Entra ID にリダイレクト
  ├── 認証後 handleRedirectPromise で ID Token を受け取り
  └── API 呼び出し時に ID Token を Bearer ヘッダに付与
        │
        ▼
Express Server (Node.js)
  ├── JWT 署名検証 (jwks-rsa で公開鍵取得)
  ├── roles.json でアプリ独自のロール管理
  └── requireRole ミドルウェアで権限チェック
```

### 権限モデル（3ロール）

| 操作 | Viewer | Editor | Admin |
|------|--------|--------|-------|
| データ閲覧 (GET) | ○ | ○ | ○ |
| データ作成 (POST) | × | ○ | ○ |
| ユーザー管理 | × | × | ○ |
| データ削除 (DELETE) | × | × | ○ |

---

## Azure Portal の設定

### 1. アプリ登録

Azure Portal → Microsoft Entra ID → App registrations → New registration

| 項目 | 設定値 |
|------|--------|
| Name | 任意（例: SSOサンプル） |
| Supported account types | 後述（重要） |
| Redirect URI | **Single-page application (SPA)** → `http://localhost:3000` |

> **⚠️ つまずきポイント①**: Redirect URI のプラットフォーム種別は必ず **SPA** を選択してください。「Web」を選ぶと PKCE フローが動かず CORS エラーになります。

### 2. Supported account types の選択

ここの設定が最もトラブルの元になります。

| 選択肢 | signInAudience (Manifest) | 対応するアカウント |
|--------|--------------------------|-------------------|
| Accounts in this organizational directory only | `AzureADMyOrg` | 自テナントの組織アカウントのみ |
| Accounts in any organizational directory | `AzureADMultipleOrgs` | 任意の組織アカウント |
| **Accounts in any org directory and personal MS accounts** | `AzureADandPersonalMicrosoftAccount` | **組織 + 個人（推奨）** |
| Personal Microsoft accounts only | `PersonalMicrosoftAccount` | 個人のみ |

> **⚠️ つまずきポイント②**: Authentication 画面で変更しても反映されないことがあります。確実に変更するには **Manifest** を直接編集して `signInAudience` の値を確認・変更してください。

### 3. 必要な ID の確認場所

App registrations → 作成したアプリ → Overview

| 必要な値 | Azure Portal での表示名 |
|---------|------------------------|
| TENANT_ID | Directory (tenant) ID |
| CLIENT_ID | Application (client) ID |

---

## 実装のポイント

### MSAL.js v5 の導入方法

> **⚠️ つまずきポイント③**: Microsoft 公式 CDN（`alcdn.msauth.net`）の古いバージョン URL は 404 になることがあります。npm パッケージをサーバーから配信する方式が安定します。

```bash
npm install @azure/msal-browser
```

```javascript
// server/index.js - UMD バンドルを配信
app.get("/lib/msal-browser.min.js", (req, res) => {
  res.sendFile(path.join(__dirname,
    "../node_modules/@azure/msal-browser/lib/msal-browser.min.js"));
});
```

```html
<!-- index.html - UMD 版を通常の script タグで読み込み -->
<script src="/lib/msal-browser.min.js"></script>
```

> **⚠️ つまずきポイント④**: MSAL v5 の `lib/msal-browser.js` は **UMD 形式**です。ES module の `import { ... } from` では使えません。`dist/index.mjs` は ESM ですが複数ファイルに分かれており、ブラウザから直接 import できません。UMD 版をグローバル変数 `msal` として使うのが最もシンプルです。

### MSAL の初期化

```javascript
var msalInstance = new msal.PublicClientApplication(config);
await msalInstance.initialize();  // v5 では必須
```

> **⚠️ つまずきポイント⑤**: MSAL v5 では `initialize()` の呼び出しが**必須**です。省略すると `loginPopup` / `loginRedirect` が動作しません。

### リダイレクトフロー vs ポップアップフロー

> **⚠️ つまずきポイント⑥**: `loginPopup` は `handleRedirectPromise` の処理完了前に呼ぶと `block_nested_popups` エラーが発生します。また、ブラウザのポップアップブロッカーにも影響されます。**リダイレクトフロー（`loginRedirect`）を推奨**します。

```javascript
// ポップアップ（トラブルになりやすい）
// await msalInstance.loginPopup(loginRequest);

// リダイレクト（推奨）
msalInstance.loginRedirect(loginRequest);
```

リダイレクトフローのポイント:
- ログインボタンで `loginRedirect()` → Entra ID のログインページに遷移
- 認証後 `http://localhost:3000` に戻ってくる
- `handleRedirectPromise()` で認証結果を受け取る（ページ読み込み時に毎回呼ぶ）

### Authority の設定

> **⚠️ つまずきポイント⑦**: authority の値とアプリの Supported account types が一致しないと `AADSTS9002346` / `AADSTS9002331` エラーになります。

| Authority | 対応するアカウント |
|-----------|-------------------|
| `https://login.microsoftonline.com/common` | 組織 + 個人 |
| `https://login.microsoftonline.com/consumers` | 個人のみ |
| `https://login.microsoftonline.com/organizations` | 組織のみ |
| `https://login.microsoftonline.com/{tenant-id}` | 特定テナントのみ |

### クライアント ID をフロントエンドに渡す方法

SPA では Client ID はブラウザに渡っても安全です（PKCE フローでは Client Secret 不要）。ただし、**設定の一元管理**のためにサーバーから配信する方式が便利です。

```javascript
// server - .env から読んで配信
app.get("/api/auth-config", (req, res) => {
  res.json({
    clientId: process.env.CLIENT_ID,
    authority: "https://login.microsoftonline.com/" + process.env.AUTHORITY,
    redirectUri: "http://localhost:" + PORT,
  });
});

// frontend - サーバーから取得
async function loadAuthConfig() {
  var res = await fetch("/api/auth-config");
  var config = await res.json();
  // ... msalConfig を構築
}
```

### ロール管理（Entra App Roles を使わない方法）

Entra ID の App Roles 機能はテナント管理者権限が必要です。テナント管理者でなくても権限管理をしたい場合は、**アプリ側で JSON ファイルによるロール管理**が手軽です。

```json
// server/roles.json
{
  "roles": {
    "admin@example.com": "Admin",
    "editor@example.com": "Editor"
  },
  "default": "Viewer"
}
```

```javascript
// server/auth.js - トークン検証後にロールを付与
function resolveUserRoles(user) {
  var config = JSON.parse(fs.readFileSync("roles.json", "utf-8"));
  var email = (user.preferred_username || user.email || "").toLowerCase();
  for (var [key, role] of Object.entries(config.roles)) {
    if (key.toLowerCase() === email) return [role];
  }
  return config.default ? [config.default] : [];
}
```

- メールアドレスまたは Object ID でマッチ
- ファイルを毎回読み込むのでサーバー再起動不要
- テナント管理者権限が不要

### JWT 検証（マルチテナント + 個人アカウント対応）

> **⚠️ つまずきポイント⑧**: JWKS（署名検証鍵）のエンドポイントと issuer の検証を、対応するアカウント種別に合わせる必要があります。

```javascript
// JWKS は /common を使う（組織・個人両対応）
var client = jwksClient({
  jwksUri: "https://login.microsoftonline.com/common/discovery/v2.0/keys",
});

// issuer はテナント ID ごとに異なるため、パターンで検証
jwt.verify(token, getSigningKey, {
  audience: CLIENT_ID,
  algorithms: ["RS256"],
}, (err, decoded) => {
  // issuer を正規表現で検証
  var iss = decoded.iss || "";
  var validIssuer =
    /^https:\/\/login\.microsoftonline\.com\/[0-9a-f-]+\/v2\.0$/.test(iss) ||
    /^https:\/\/sts\.windows\.net\/[0-9a-f-]+\/$/.test(iss);
});
```

特定テナント固定の場合は `jwksUri` にテナント ID を含め、`issuer` も固定値で検証できます。

### Expose an API (スコープ) は必要か？

> **⚠️ つまずきポイント⑨**: Azure Portal で **Expose an API** を設定していない場合、カスタム API スコープ（`api://CLIENT_ID/access_as_user`）のアクセストークン取得が失敗し、`acquireTokenRedirect` のリダイレクトループになります。

**シンプルな解決策**: ID トークンだけで認証する。カスタム API スコープは不要。

```javascript
// フロントエンド - ID トークンを取得
var response = await msalInstance.acquireTokenSilent({
  scopes: ["openid", "profile", "email"],
  account: currentAccount,
});
var idToken = response.idToken;  // accessToken ではなく idToken を使う

// API 呼び出し
fetch("/api/data", {
  headers: { Authorization: "Bearer " + idToken }
});
```

Expose an API の設定が必要になるのは、Microsoft Graph API を呼ぶ場合や、フロントエンドとAPIが別アプリ登録の場合です。

---

## つまずきポイントまとめ

| # | 問題 | エラー / 症状 | 解決策 |
|---|------|-------------|--------|
| ① | Redirect URI のプラットフォーム種別が Web | CORS エラー | **SPA** を選択 |
| ② | Supported account types の変更が反映されない | AADSTS9002331 / 9002346 | **Manifest** で `signInAudience` を直接編集 |
| ③ | MSAL.js CDN の URL が 404 | `msal is not defined` | npm 版をサーバーから配信 |
| ④ | MSAL v5 を ES module で import | `msal is not defined` | UMD 版を `<script>` タグで読み込み |
| ⑤ | `msalInstance.initialize()` 未呼び出し | ログインボタンが反応しない | `await msalInstance.initialize()` を追加 |
| ⑥ | `loginPopup` が `handleRedirectPromise` 中にブロック | `block_nested_popups` | **リダイレクトフロー**に変更 |
| ⑦ | authority と Supported account types の不一致 | AADSTS9002346 | authority を `common` / `consumers` 等に合わせる |
| ⑧ | JWKS endpoint がテナント固定 | トークン検証失敗（ロールが空） | `/common/` を使い、issuer を正規表現で検証 |
| ⑨ | Expose an API 未設定でカスタムスコープ要求 | リダイレクトループ | ID トークンのみで認証する方式に変更 |

---

## セットアップ手順

### 1. リポジトリ取得 & 依存関係インストール

```bash
npm install
```

### 2. `.env` ファイル作成

```bash
cp .env.example .env
```

```env
TENANT_ID=<Azure Portal の Directory (tenant) ID>
CLIENT_ID=<App registration の Application (client) ID>
API_CLIENT_ID=<CLIENT_ID と同じ>
API_CLIENT_SECRET=<未使用。空でOK>
AUTHORITY=common
PORT=3000
```

### 3. ロール設定

`server/roles.json` を編集し、メールアドレスとロールを設定:

```json
{
  "roles": {
    "admin@yourcompany.com": "Admin",
    "editor@yourcompany.com": "Editor"
  },
  "default": "Viewer"
}
```

### 4. 起動

```bash
npm start
```

http://localhost:3000 にアクセス → 「Microsoft でサインイン」

---

## ファイル構成

```
EntraSSO/
├── public/
│   ├── index.html       # SPA UI
│   ├── app.js           # MSAL 認証 + API 呼び出し
│   └── authConfig.js    # サーバーから設定を取得
├── server/
│   ├── index.js         # Express サーバー + API エンドポイント
│   ├── auth.js          # JWT 検証 + ロール管理ミドルウェア
│   └── roles.json       # ロール定義（テナント管理者権限不要）
├── .env                 # 環境変数
└── package.json
```
