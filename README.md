# SBI Blance API — Cloudflare Worker

Cloudflare Workers JS API for **SBI Balance** and **Get Mini Statement** with the **same endpoints and JSON responses** as the self-hosted Node backend, an **opaque per-login API token** (user isolation), a **Cloudflare D1** payment database, and Excel-ready CSV export.

## Architecture

Cloudflare Workers do not support raw TCP/TLS sockets or local SQLite, so Baileys (the WhatsApp Web client) cannot run inside a Worker. This repo keeps the **exact same API** at the Cloudflare edge by bridging WhatsApp operations to your self-hosted Node backend:

```
Browser / curl  ──▶  Cloudflare Worker (this repo)
                        ├─ D1: auth_tokens (hashed opaque tokens) + per-user payment records
                        └─ BACKEND_URL ──▶ Node SBI Blance API (Baileys WhatsApp session)
```

The Node backend is in `../SBI Blance API` (or any host running the Node project). Expose it publicly with a **Cloudflare Tunnel** and set `BACKEND_URL` to that URL, so the Worker and the Node backend share the **same WhatsApp session**.

## Login Token Authentication (opaque, non-decodable)

`GET` or `POST /login` creates a **new user** and returns:

- an **inline QR PNG data URL** (`qr`, `display: "inline"`, `downloadable: false`) to show on a web page, and
- a unique **96-character opaque API token** (`apiKey` / `token`) — 48 random bytes from `crypto.getRandomValues` rendered as hex (384 bits of entropy). It is **not a JWT and contains no encoded data**, so nobody can decode it to learn anything about the user or session.

Only the **SHA-256 hash** of the token is stored in D1 (`auth_tokens`). Every other API call must present that token:

```bash
-H "x-api-key: <apiKey>"
# or
-H "Authorization: Bearer <apiKey>"
# or
?apiKey=<apiKey>
```

- **User separation:** each `/login` generates a distinct `userId` (`usr_<48 hex>`) and token. Balance/statement records saved to D1 are tagged with that `userId`, and `/bank/api/history` + `/bank/api/export.csv` return **only that user's** payment data.
- **`/logout`:** revokes the calling user's token(s) and deletes the old WhatsApp session and WhatsApp/message data on the backend, while **preserving the payment Excel/D1 records**.
- Optional `API_KEY` secret acts as an admin key that bypasses login tokens (useful for maintenance).
- Public routes (no token needed): `/login`, `/health`, `/` and `/qr` web dashboard.

## Deploy

```bash
npm install
npx wrangler login

# 1. Create the D1 database and apply the schema (auth_tokens + sbi_records.user_id)
npx wrangler d1 create sbi-records
npx wrangler d1 execute sbi-records --remote --file=./schema.sql

# 2. Configure secrets (Node backend URL is required)
npx wrangler secret put BACKEND_URL        # e.g. https://sbi-backend.yourdomain.com
npx wrangler secret put BACKEND_API_KEY    # optional, if Node backend uses API_KEY
npx wrangler secret put API_KEY            # optional admin key

# 3. Deploy
npm run deploy
```

> Updating an existing D1 database from the pre-token version? Re-run `npx wrangler d1 execute sbi-records --remote --file=./schema.sql` (creates `auth_tokens` and adds the `user_id` column safely on the next request).

Local development: copy `.dev.vars.example` to `.dev.vars`, then `npm run dev` (and `npm run db:init` for local D1).

## Endpoints (normal URL format, GET or POST)

| URL | Alias | Auth | Description |
| --- | --- | --- | --- |
| `/bank/api/login` | `/login` | No | New session + inline QR + unique opaque 96-char API token |
| `/bank/api/logout` | `/logout` | Token | Delete old session + WhatsApp data, revoke user token, keep payment Excel |
| `/bank/api/checkblance` | `/checkblance` | Token | Sends `Get Balance??` to `+91 90226 90226`, returns exact balance JSON, saves to D1 for this user |
| `/bank/api/ministatement` | `/ministatement`, `/bank/api/getministatement` | Token | Sends `Get Mini Statement??` (`98` alias), returns full statement JSON, saves to D1 for this user |
| `/bank/api/history` | `/history` | Token | This user's D1 payment records (`?type=balance\|statement&limit=&offset=`) |
| `/bank/api/export.csv` | `/export.csv` | Token | Excel-compatible CSV (UTF-8 BOM) of this user's payment records |
| `/bank/api/status` | `/status` | Token | WhatsApp connection status via backend |
| `/bank/api/docs` | `/docs` | Token | Endpoint reference |
| `/health` | — | No | Worker health |
| `/` or `/qr` | — | No | Web dashboard (shows inline QR and stores the token in the browser) |

### Curl / browser examples

```bash
# 1. Login: returns inline QR + apiKey
curl.exe https://sbi-balance-api.<your-subdomain>.workers.dev/login

# 2. Use the returned apiKey (set it in PowerShell: $key = "<96-char-token>")
curl.exe -H "x-api-key: $key" https://sbi-balance-api.<your-subdomain>.workers.dev/bank/api/checkblance
curl.exe -H "x-api-key: $key" https://sbi-balance-api.<your-subdomain>.workers.dev/bank/api/ministatement
curl.exe -H "x-api-key: $key" "https://sbi-balance-api.<your-subdomain>.workers.dev/bank/api/history"
curl.exe -H "x-api-key: $key" -o sbi-records.csv https://sbi-balance-api.<your-subdomain>.workers.dev/bank/api/export.csv
curl.exe -H "x-api-key: $key" https://sbi-balance-api.<your-subdomain>.workers.dev/logout
```

`/login` response:

```json
{
  "success": true,
  "status": "qr_generated",
  "qr": "data:image/png;base64,...",
  "display": "inline",
  "downloadable": false,
  "apiKey": "9f1c...<96 random hex chars>",
  "token": "9f1c...<same token>",
  "tokenType": "opaque",
  "tokenLength": 96,
  "userId": "usr_<48 random hex chars>",
  "authorization": "Send \"x-api-key: <apiKey>\" or \"Authorization: Bearer <apiKey>\" on every API request."
}
```

Balance response (same shape as the Node API, scoped to the authenticated user):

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

After scanning the inline QR, `/bank/api/status` reports `connected: true` and a fresh WhatsApp session is created on the backend.

## Tests

```bash
npm test
```
