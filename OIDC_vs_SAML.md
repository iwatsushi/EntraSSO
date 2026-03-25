# OIDC vs SAML - 認証プロトコルの選定

## 本サンプルの採用プロトコル

**OIDC (OpenID Connect)** を採用しています。

MSAL.js は Microsoft 公式の OIDC / OAuth 2.0 ライブラリであり、以下の構成で動作しています:

- **プロトコル**: OIDC (OpenID Connect) + OAuth 2.0
- **フロー**: Authorization Code Flow with PKCE
- **トークン**: ID Token（JWT 形式）で認証

---

## OIDC と SAML の比較

| 項目 | OIDC | SAML |
|------|------|------|
| ベース規格 | OAuth 2.0 | XML |
| トークン形式 | JWT (JSON) | XML Assertion |
| データサイズ | 軽量 | 大きい（XML署名を含む） |
| SPA (JavaScript) との相性 | ○ 最適 | × JavaScript での XML 署名検証が困難 |
| モバイルアプリ対応 | ○ | △ |
| サーバーサイドアプリ対応 | ○ | ○ |
| 実装の複雑さ | シンプル | 複雑（XML パース・署名検証・証明書管理） |
| Microsoft の推奨 | SPA・モダンアプリ | レガシー・エンタープライズアプリ |
| ライブラリ成熟度 | MSAL.js (公式・活発にメンテ) | 主にサーバーサイド向けライブラリのみ |

---

## OIDC を選定した理由

### 1. SPA (Single Page Application) との相性

本サンプルはフロントエンドが JavaScript の SPA 構成です。SAML は XML ベースのプロトコルであり、ブラウザ上の JavaScript で XML 署名の検証を行うのは実装が複雑で、公式ライブラリのサポートもありません。

OIDC は JSON / JWT ベースのため、JavaScript から自然に扱えます。

### 2. Microsoft の公式サポート

Microsoft は SPA 向けに MSAL.js（OIDC ベース）を公式提供しており、Entra ID との統合が最もスムーズです。SAML の場合、SPA 向けの公式 JavaScript ライブラリは提供されていません。

### 3. PKCE フローによるセキュリティ

OIDC の Authorization Code Flow with PKCE は、SPA のようにクライアントシークレットを安全に保持できない環境でも、セキュアな認証が可能です。

### 4. 軽量なトークン

JWT は JSON 形式で軽量なため、API リクエストの Bearer ヘッダに載せてもオーバーヘッドが少なく、SPA からの API 呼び出しに適しています。

---

## SAML を選ぶべきケース

以下に該当する場合は SAML の採用を検討してください:

- **既存システムが SAML のみ対応**: 社内の IdP が SAML しかサポートしていない場合
- **エンタープライズ要件**: 取引先や顧客が SAML 連携を指定している場合
- **サーバーサイドレンダリング**: Java (Spring Security)、C# (ASP.NET) 等のサーバーサイドアプリで、SAML ライブラリが充実している環境
- **フェデレーション要件**: 複数の IdP と SAML メタデータを交換して連携する構成

---

## まとめ

| アプリ構成 | 推奨プロトコル | 理由 |
|-----------|--------------|------|
| SPA (JavaScript / React / Vue) | **OIDC** | MSAL.js が公式対応、PKCE フロー |
| モバイルアプリ | **OIDC** | MSAL (iOS/Android) が公式対応 |
| サーバーサイド Web アプリ | OIDC または SAML | どちらも可。新規なら OIDC 推奨 |
| レガシーエンタープライズ連携 | **SAML** | 既存システムとの互換性 |

**本サンプル（SPA + Express）の構成では OIDC が最適な選択です。**
