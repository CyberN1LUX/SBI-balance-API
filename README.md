<div align="center">

# 🏦 SBI Blance API — Cloudflare Worker

**Check your SBI bank balance & mini-statement through WhatsApp — served from the Cloudflare edge, with a D1 payment database and Excel-ready CSV export.**

### 🌐 Live: **https://nixpay.n1lux.in**

<br/>

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F6821F?style=for-the-badge&logo=cloudflare&logoColor=white)
![D1 Database](https://img.shields.io/badge/Cloudflare-D1-orange?style=for-the-badge&logo=cloudflare&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-≥20-339933?style=for-the-badge&logo=node.js&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ESM-f7df1e?style=for-the-badge&logo=javascript&logoColor=black)
![WhatsApp / Baileys](https://img.shields.io/badge/WhatsApp-Baileys-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)
![Wrangler](https://img.shields.io/badge/Wrangler-v4-1d3b5f?style=for-the-badge)
![License MIT](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)
![Tests](https://img.shields.io/badge/tests-node--test-brightgreen?style=for-the-badge)
![Live API](https://img.shields.io/badge/LIVE-nixpay.n1lux.in-00D4FF?style=for-the-badge&logo=cloudflare&logoColor=white)

<br/>

![Architecture Overview](docs/images/architecture.png)

</div>

---

## 📌 What is this?

This repository is a **Cloudflare Worker** that exposes the **exact same endpoints and JSON responses** as the self-hosted Node *SBI Blance API* backend. It lets you:

| Capability | How |
| --- | --- |
| 📲 **Login via WhatsApp QR** | `/login` returns an **inline QR PNG data URL** (shown in the browser, not downloadable) |
| 💰 **Check SBI Balance** | Sends `Get Balance??` to SBI toll-free **`+91 90226 90226`** over WhatsApp and parses the exact reply |
| 🧾 **Get Mini Statement** | Sends `Get Mini Statement??` (alias `98`) to SBI over WhatsApp, parses the reply into structured `transactions[]` (date / amount / DR-CR / narration) + raw `statement` text, and saves every run to D1 — [details ↓](#-mini-statement-feature-) |
| 🗄️ **Payment History in D1** | Every successful balance/statement query is saved to a **Cloudflare D1** database |
| 📊 **Excel Export** | `/export.csv` downloads all records as an **Excel-compatible CSV** (UTF-8 BOM) |
| 📘 **Documentation Homepage** | Dark neon **docs-only** page at `/` with repo URL, diagrams, token auth, endpoints, curl & JSON examples |
| 🔐 **Opaque Login Token Auth** | `/login` issues a unique **96-char random non-decodable API key** per user; required on every other API call; users & records stay separate |
| 🌍 **CORS enabled** | Works directly from any browser or mobile app |

---

## 🧠 Why the Worker + Node bridge architecture?

Cloudflare Workers **do not support raw TCP/TLS sockets or local SQLite**, so the [Baileys](https://github.com/WhiskeySockets/Baileys) WhatsApp Web client **cannot run inside a Worker**. This repo keeps the identical API at the edge by **bridging all WhatsApp operations** to your self-hosted Node backend:

```
Browser / curl  ──▶  Cloudflare Worker (this repo)
                        ├─ D1: payment records + Excel CSV export
                        └─ BACKEND_URL ──▶ Node SBI Blance API (Baileys WhatsApp session)
                                              │
                                              ▼
                                   WhatsApp → SBI (+91 90226 90226)
```

Expose the Node backend publicly with a **Cloudflare Tunnel** and set `BACKEND_URL` to that URL — the Worker and the Node backend then share the **same WhatsApp session**.

### 📁 Project structure

```
.
├── src/
│   ├── worker.js     # Request router: endpoints, aliases, token auth, error handling
│   ├── auth.js       # Opaque token generation, SHA-256 hash lookup, per-user isolation
│   ├── backend.js    # BackendClient — HTTP bridge to the Node/Baileys backend
│   ├── records.js    # PaymentRecords — D1 store, per-user history & Excel CSV export
│   ├── diagrams.js   # Self-contained SVG illustrations (also in docs/images/)
│   ├── http.js       # json/html helpers, CORS, timing-safe API key check
│   └── page.js       # Documentation-only homepage (repo URL, diagrams, API guide)
├── scripts/
│   └── write-diagrams.js # Regenerates docs/images/*.svg from src/diagrams.js
├── tests/
│   └── worker.test.js# 15 unit/integration tests (mocked fetch + mock D1)
├── schema.sql        # D1 tables: auth_tokens + sbi_records (with user_id)
├── docs/images/      # Architecture, login, request & mini-statement flow diagrams
├── wrangler.toml     # Worker name, D1 binding (DB → sbi-records)
├── .dev.vars.example # Local env template (BACKEND_URL, API_KEY…)
└── package.json      # dev / deploy / test / db:init scripts
```

---

## ⚡ Quick start (deploy)

```bash
npm install
npx wrangler login

# 1. Create the D1 database and put its ID in wrangler.toml
npx wrangler d1 create sbi-records
npx wrangler d1 execute sbi-records --remote --file=./schema.sql

# 2. Configure secrets (Node backend URL is required)
npx wrangler secret put BACKEND_URL        # e.g. https://sbi-backend.yourdomain.com
npx wrangler secret put BACKEND_API_KEY    # optional, if Node backend uses API_KEY
npx wrangler secret put API_KEY            # optional admin key (bypasses login tokens)

# 3. Deploy to the edge 🚀
npm run deploy
```

**Local development:**

```bash
cp .dev.vars.example .dev.vars   # then edit BACKEND_URL (default http://localhost:8081)
npm run db:init                  # apply schema.sql to local D1
npm run dev                      # wrangler dev → http://localhost:8787
```

---

## 🔌 API Endpoints

All endpoints accept **GET or POST** (normal URL format). Every path has both the `/bank/api/*` canonical form and a short alias.

| URL | Alias | Token | Description |
| --- | --- | --- | --- |
| `/bank/api/login` | `/login` | — | New WhatsApp session + **inline QR PNG data URL** + a unique **opaque 96-char API token** in JSON (`downloadable: false`) |
| `/bank/api/logout` | `/logout` | ✅ | Deletes old session + WhatsApp data, **revokes the user's token(s)**; **payment Excel/D1 records stay intact** ✅ |
| `/bank/api/checkblance` | `/checkblance`, `/checkbalance` | ✅ | Sends `Get Balance??` to `+91 90226 90226`, returns exact balance message and saves to D1 under the authenticated user |
| `/bank/api/ministatement` | `/ministatement`, `/getministatement`, `/mini-statement` | ✅ | 🧾 **Mini Statement** — sends `Get Mini Statement??` (`98` alias), returns parsed transactions + raw statement JSON and saves to D1 ([feature guide ↓](#-mini-statement-feature-)) |
| `/bank/api/history` | `/history` | ✅ | **Only the authenticated user's** D1 records — `?type=balance\|statement&limit=&offset=` |
| `/bank/api/export.csv` | `/export.csv` | ✅ | Excel-compatible CSV (UTF-8 BOM) of **only the authenticated user's** payment records |
| `/bank/api/status` | `/status` | ✅ | WhatsApp connection status via backend |
| `/bank/api/docs` | `/docs` | ✅ | Machine-readable endpoint reference |
| `/health` | — | — | Worker health check (public) |
| `/` · `/qr` · `/dashboard` | — | — | 📘 Documentation-only homepage (repo URL, diagrams, auth, endpoints, curl); `/?format=json` for JSON index |

### 🔄 Request lifecycle (Check Balance)

![Request Flow](docs/images/request-flow.png)

### 📲 WhatsApp login flow

![Login Flow](docs/images/login-flow.png)

---

## 🔐 Opaque Login Token Authentication

`GET` or `POST /login` creates a **new user** and returns the inline QR **plus a unique API key** (`apiKey` / `token`):

- **96-character random hex** = 48 bytes from `crypto.getRandomValues` (**384 bits of entropy**). It is **not a JWT, not base64, contains no payload or user data** — nobody can decode it to learn anything.
- Only the **SHA-256 hash** of the token is stored in D1 (`auth_tokens`), never the raw token.
- Every protected endpoint requires the token via **`x-api-key: <apiKey>`**, **`Authorization: Bearer <apiKey>`**, or **`?apiKey=<apiKey>`**. Missing/invalid/revoked → `401 UNAUTHORIZED`.
- **User separation:** every login generates its own `userId` (`usr_<48 hex>`) and token. All D1 payment records are tagged with `userId`, so `/history` and `/export.csv` show **only that user's** data.
- **`/logout`** revokes the calling user's tokens and deletes the WhatsApp session on the backend while **keeping payment records**; other users' tokens remain valid.
- Public routes (no token): `/login`, `/health`, `/`, `/qr`, `/dashboard`.
- Optional `API_KEY` secret is an **admin key** that bypasses login tokens for maintenance.

---

## 🧾 Mini Statement Feature

The **Get Mini Statement** endpoint is the heart of this API. It asks SBI's WhatsApp bot for your recent account activity and turns the raw chat reply into clean, structured data.

![Mini Statement Flow](docs/images/mini-statement-flow.png)

### How it works (end-to-end)

1. **Call the API** — `POST https://nixpay.n1lux.in/bank/api/ministatement` (any of the 6 aliases works: `/ministatement`, `/getministatement`, `/mini-statement`, `/bank/api/getministatement`, `/bank/api/mini-statement`).
2. **Worker routes it** — the Worker matches the path against `STATEMENT_PATHS`, verifies the caller's opaque login token (or admin `API_KEY`), and proxies to the Node backend (`backend.miniStatement()`).
3. **WhatsApp message** — the Baileys session sends **`Get Mini Statement??`** (short-code alias **`98`**) to SBI toll-free **`+91 90226 90226`**.
4. **Bank replies** — SBI answers with the last few transactions plus available balance as plain text.
5. **Parsed response** — the reply is returned as JSON with both a machine-readable `transactions[]` array and the exact human-readable `statement` string:

```json
{
  "success": true,
  "type": "statement",
  "account": "xxx888",
  "balance": "0.00",
  "currency": "INR",
  "transactions": [
    {
      "date": "24/12/2026",
      "amount": "626.03",
      "type": "DR",
      "narration": "BY TRFR"
    }
  ],
  "statement": "25/12/2026, 22:15\nAvailable Balance in A/c xxx888: Rs. 0.00\n24/12/2026: 626.03 DR,BY TRFR",
  "sentMessage": "Get Mini Statement??",
  "recordId": 42
}
```

| Field | Meaning |
| --- | --- |
| `transactions[].date` | Transaction date as reported by SBI (`DD/MM/YYYY`) |
| `transactions[].amount` | Amount in INR (string, keeps decimals exactly as sent) |
| `transactions[].type` | **`DR`** = debit (money out) · **`CR`** = credit (money in) |
| `transactions[].narration` | Description from the bank (e.g. `BY TRFR`, `UPI-...`) |
| `statement` | Full raw multi-line WhatsApp reply text |
| `recordId` | Row id saved in D1 — instantly queryable via `/history` & `/export.csv` |

### What happens after each call

- ✅ Every successful statement is **saved to D1** (`type='statement'`) — transaction list stored as JSON
- 🔎 Fetch past statements: `GET /bank/api/history?type=statement&limit=10`
- 📊 Download all statements as Excel-ready CSV: `GET /bank/api/export.csv`
- ♻️ Statements **survive `/logout`** — only the WhatsApp session is deleted, never the records
- ⏱️ Timeout per statement request: **60 seconds** (the bank can take a few seconds to reply)
- 🖥️ Call `POST https://nixpay.n1lux.in/bank/api/ministatement` with your `x-api-key` token (see [documentation homepage](#-documentation-homepage))

---

## 🧪 Curl / browser examples

```bash
# 1. Login: returns the inline QR + your unique opaque API token
curl.exe https://nixpay.n1lux.in/login
# Copy "apiKey" from the JSON response into PowerShell:
# $key = "<96-char-token>"

# 2. Send the token on every other API call (x-api-key, Bearer, or ?apiKey=)
curl.exe -H "x-api-key: $key" https://nixpay.n1lux.in/bank/api/checkblance

# 3. Once scanned & connected — get mini statement
curl.exe -H "x-api-key: $key" https://nixpay.n1lux.in/bank/api/ministatement

# 4. View your stored payment history (last 100 by default)
curl.exe -H "x-api-key: $key" "https://nixpay.n1lux.in/bank/api/history?type=balance&limit=10"

# 5. Download your records as an Excel-ready CSV
curl.exe -H "x-api-key: $key" -o sbi-records.csv https://nixpay.n1lux.in/bank/api/export.csv

# 6. Logout (revokes your token, deletes WhatsApp session, keeps payment records)
curl.exe -H "x-api-key: $key" https://nixpay.n1lux.in/logout

# Alternative header format:
curl.exe -H "Authorization: Bearer $key" https://nixpay.n1lux.in/bank/api/checkblance
```

### 💬 Example responses

**`/bank/api/checkblance`** *(same shape as the Node API, plus `recordId`)*:

```json
{
  "success": true,
  "type": "balance",
  "account": "xxx888",
  "balance": "0.00",
  "currency": "INR",
  "message": "Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*",
  "sentMessage": "Get Balance??",
  "userId": "usr_...",
  "recordId": 1
}
```

**`/login`** — QR arrives ready to render (never to download) **with your unique opaque token**:

```json
{
  "success": true,
  "status": "qr_generated",
  "qr": "data:image/png;base64,...",
  "display": "inline",
  "downloadable": false,
  "webUrl": "https://nixpay.n1lux.in",
  "excelPreserved": true,
  "worker": true,
  "apiKey": "9f1c...<96 random hex chars>",
  "token": "9f1c...<same token>",
  "tokenType": "opaque",
  "tokenLength": 96,
  "userId": "usr_<48 random hex chars>",
  "authorization": "Send \"x-api-key: <apiKey>\" or \"Authorization: Bearer <apiKey>\" on every API request."
}
```

After scanning, `/bank/api/status` reports `connected: true` and a fresh WhatsApp session exists on the backend.

### ❗ Error model

Every failure returns structured JSON — never an HTML stack trace:

```json
{ "success": false, "error": { "code": "BACKEND_UNAVAILABLE", "message": "WhatsApp backend is unreachable: ..." } }
```

| HTTP | Code | When |
| --- | --- | --- |
| `401` | `UNAUTHORIZED` | Missing, invalid or revoked login token (or wrong admin `API_KEY`) |
| `404` | `NOT_FOUND` | Unknown route |
| `502` | `BACKEND_UNAVAILABLE` | Node backend offline / tunnel down / timeout |
| `503` | `BACKEND_NOT_CONFIGURED` | `BACKEND_URL` secret not set |

Timeouts per call: login/logout **25 s**, balance/statement **60 s**, status **10 s**.

---

## 🗄️ D1 Database (`auth_tokens` + `sbi_records`)

Defined in [`schema.sql`](schema.sql); auto-created on first write too (`CREATE TABLE IF NOT EXISTS`, plus a safe `ALTER TABLE` for `user_id` on older databases).

**`auth_tokens`** — stores only hashed opaque login tokens:

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INTEGER PK | Token row id |
| `token_hash` | TEXT UNIQUE | SHA-256 hash of the 96-char opaque token (raw token is never stored) |
| `user_id` | TEXT | `usr_<48 hex>` — links a token to its isolated user |
| `created_at` / `last_used_at` | TEXT | ISO timestamps |
| `revoked` | INTEGER | `1` after `/logout` |

**`sbi_records`** — per-user payment history:

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INTEGER PK | Auto-increment — returned as `recordId` |
| `user_id` | TEXT | Owner of the record — `/history` and `/export.csv` filter by this |
| `type` | TEXT | `balance` \| `statement` |
| `status` | TEXT | `success` (default) |
| `recipient` / `sender` | TEXT | WhatsApp JIDs from the backend reply |
| `trigger` | TEXT | The message that was sent (e.g. `Get Balance??`) |
| `account` / `balance` / `currency` | TEXT | Parsed balance fields |
| `transactions` | TEXT | Mini-statement transactions (JSON string) |
| `message` / `statement` | TEXT | Exact WhatsApp reply text |
| `raw_messages` | TEXT | Raw message payloads (JSON string) |
| `error` | TEXT | Failure detail, if any |
| `created_at` | TEXT | ISO timestamp |

Indexed on `(type, id DESC)` and `(user_id, id DESC)` for fast per-user filtered history. CSV export includes `user_id`, escapes newlines inside cells to ` \| `, and a **UTF-8 BOM** guarantees Excel opens it correctly. Pagination limits: `limit` clamped to **1–500**, `offset ≥ 0`.

> ♻️ **Logout safety:** `/logout` deletes only the WhatsApp session on the backend. Payment records in D1 (and therefore your Excel data) are **never touched** — cleanup requires the explicit admin-only `clear()`.

---

## 📘 Documentation Homepage

**https://nixpay.n1lux.in/** (`/` · `/qr` · `/dashboard`) is a **documentation-only** page — no interactive login/QR or API buttons. It shows the [GitHub repository](https://github.com/CyberN1LUX/SBI-balance-API) URL, live URL, architecture, opaque token auth, quickstart curl, endpoints, example JSON responses, mini-statement guide, D1 schema, deploy steps and security notes. `?format=json` returns a machine-readable JSON index for API clients.

![Architecture & Token Docs](docs/images/docs-overview.svg)

![Opaque Token Authentication](docs/images/docs-token-flow.svg)

![Mini Statement Flow](docs/images/docs-statement-flow.svg)

Diagrams are self-contained SVGs generated from [`src/diagrams.js`](src/diagrams.js) via `node scripts/write-diagrams.js`, embedded inline in the homepage and also served at `/docs/images/*.svg`. Documentation research was assisted by Google Gemini's `v1beta/interactions` API (`gemini-3.1-flash-lite`); raster image models on the free tier were rate-limited, so crisp vector SVG diagrams were authored instead.

---

## ✅ Testing

15 tests in [`tests/worker.test.js`](tests/worker.test.js) run with the built-in Node test runner using a **mocked `fetch`** (fake backend) and a **mock D1** — no Cloudflare account needed:

```bash
npm test
```

Covered: health, documentation-only homepage + repo URL + SVG diagrams, `/docs/images/*.svg`, opaque 96-char token issuance, 401 on missing/invalid tokens, x-api-key / Bearer / query auth, logout revoking only that user's tokens, balance save-to-D1, statement aliases, per-user history and CSV isolation, admin `API_KEY`, status/docs, CORS/OPTIONS, 404 handling, and the default Worker export.

---

## ⚙️ Configuration reference

| Variable | Where | Required | Purpose |
| --- | --- | --- | --- |
| `BACKEND_URL` | secret / `.dev.vars` | ✅ Yes | Public URL of the self-hosted Node SBI Blance API (e.g. Cloudflare Tunnel) |
| `BACKEND_API_KEY` | secret / `.dev.vars` | Optional | Sent as `x-api-key` to the Node backend if it uses `API_KEY` |
| `API_KEY` | secret / `.dev.vars` | Optional | Admin key that bypasses per-login opaque tokens (`/health` stays open) |
| `DB` | `wrangler.toml` binding | ✅ Yes | D1 database `sbi-records` (replace `database_id` after `wrangler d1 create`) |

---

## 🛠️ Tech stack

<p>
  <img src="https://img.shields.io/badge/Cloudflare%20Workers-V8%20isolates-F6821F?style=flat-square" alt="Workers"/>
  <img src="https://img.shields.io/badge/Cloudflare%20D1-SQLite%20edge%20DB-009CC9?style=flat-square" alt="D1"/>
  <img src="https://img.shields.io/badge/Wrangler_4-deploy%20CLI-1d3b5f?style=flat-square" alt="Wrangler"/>
  <img src="https://img.shields.io/badge/Zero_dependencies-runtime-555?style=flat-square" alt="No deps"/>
  <img src="https://img.shields.io/badge/node--test-13%20tests-339933?style=flat-square" alt="node:test"/>
  <img src="https://img.shields.io/badge/MIT-license-blue?style=flat-square" alt="MIT"/>
</p>

Pure ESM JavaScript — **zero runtime dependencies**. Only `wrangler` as a dev dependency.

---

## 📝 Notes & disclaimer

- ⚠️ Endpoint names intentionally keep the original spelling (`checkblance`, *Blance*) for drop-in compatibility with the Node backend.
- 🤖 Automating WhatsApp via Baileys is unofficial and may violate WhatsApp's ToS — use responsibly at your own risk.
- 🔒 Every protected API call requires the opaque token returned by `/login`; optionally set `API_KEY` as an admin bypass key.
- 🕳️ If the backend is unreachable, `/health` still reports Worker liveness with `status: "unknown"`.

<div align="center">

**Built for the edge. Powered by WhatsApp. Your bank statement, one `curl` away.** 🚀

Made with ☕ by **N1LUX** · [⬆ Back to top](#-sbi-blance-api--cloudflare-worker)

</div>
