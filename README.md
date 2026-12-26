# N1LUX · SBI Blance API (Self-Hosted VPS)

> **GitHub repo:** https://github.com/CyberN1LUX/SBI-balance-API  
> **Live API & documentation:** https://nixpay.n1lux.in  
> **Hosting:** normal **VPS** — Node.js + Express + Baileys + SQLite + Excel CSV (single process on your own server)

Curl APIs for **SBI Available Balance** and **Get Mini Statement** over WhatsApp, running as a single standalone Node.js process on your own VPS. Every `/login` issues an **inline QR PNG** plus a unique **96-character opaque API token** (384 bits, not decodable); all other API calls require that token and keep each user's payment records separate.

The homepage `/` is **documentation-only** — repo link, live URL, architecture diagrams, auth, endpoints, curl examples, JSON responses, SQLite schema and VPS deployment steps. No login/QR/API buttons.

![SBI × WhatsApp Complete Explainer](docs/images/sbi-whatsapp-explainer.svg)

![API Explainer UI](docs/images/api-explainer-ui.svg)

![VPS Architecture](docs/images/docs-overview.svg)

## Requirements

- **Node.js >= 22.13** (Node **24** recommended — uses built-in `node:sqlite`)
- A Linux VPS (Ubuntu 22.04/24.04) with outbound internet for WhatsApp
- Optional: Nginx + Certbot for HTTPS, PM2 to keep the process alive

## Deploy on VPS

```bash
git clone https://github.com/CyberN1LUX/SBI-balance-API.git
cd SBI-balance-API

cp .env.example .env          # PORT=8081, DATA_DIR=data, optional API_KEY / CORS_ORIGIN
npm install
npm start                     # http://localhost:8081 — documentation homepage
npm test                      # 33 tests
```

### Production with PM2 + Nginx (HTTPS)

```bash
npm install -g pm2
pm2 start src/server.js --name sbi-blance-api
pm2 save
pm2 startup
```

Nginx reverse proxy (point `nixpay.n1lux.in` to your VPS IP):

```nginx
server {
    listen 80;
    server_name nixpay.n1lux.in;

    location / {
        proxy_pass http://127.0.0.1:8081;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo certbot --nginx          # free HTTPS certificate
sudo ufw allow 80,443/tcp     # keep 8081 private behind Nginx
# In .env set TRUST_PROXY=true when behind Nginx
```

## Authentication — opaque login tokens

`GET` or `POST /login` returns the **inline QR** (`qr: "data:image/png;base64,..."`, `downloadable: false`) and a fresh opaque token:

| Field | Value |
| --- | --- |
| `apiKey` / `token` | 96 random hex characters (48 bytes / 384 bits from `crypto.randomBytes`), **not a JWT**, nothing to decode |
| `userId` | `usr_<48 hex chars>` — isolates this login's records |
| `tokenType` | `opaque` |
| `tokenLength` | `96` |

SQLite (`data/auth-tokens.db`) stores **only `SHA-256(token)`** — raw tokens are never persisted. Send the token on every other API request:

```bash
-H "x-api-key: <apiKey>"          # or
-H "Authorization: Bearer <apiKey>"  # or
?apiKey=<apiKey>
```

- **Public (no token):** `/login`, `/api/health`, `/`, `/qr`, `/dashboard`, `/docs/images/*.svg`
- **Protected (token required):** `/checkblance`, `/ministatement`, `/history`, `/export.csv`, `/status`, `/docs`, `/logout` and their `/bank/api/*` canonical paths — missing/invalid/revoked token → `401 UNAUTHORIZED`
- **Admin bypass (optional):** set `API_KEY` in `.env` to use one admin key across all endpoints
- **User isolation:** `/history` and `/export.csv` filter by the authenticated `user_id`; `/logout` revokes only that user's tokens

![Token Auth Flow](docs/images/docs-token-flow.svg)

## Quickstart (curl)

> Windows PowerShell: `curl` is an alias for `Invoke-WebRequest`. Use **`curl.exe`** as shown.

```bash
# 1. Login — inline QR PNG + unique opaque apiKey (public)
curl.exe https://nixpay.n1lux.in/login

# 2. Scan the QR in WhatsApp → Linked Devices → Link a Device, then:
$key = "<96-character-apiKey-from-login>"

curl.exe -H "x-api-key: $key" https://nixpay.n1lux.in/bank/api/status
curl.exe -H "x-api-key: $key" https://nixpay.n1lux.in/bank/api/checkblance
curl.exe -H "x-api-key: $key" https://nixpay.n1lux.in/bank/api/ministatement
curl.exe -H "x-api-key: $key" "https://nixpay.n1lux.in/bank/api/history?type=balance&limit=10"
curl.exe -H "x-api-key: $key" -o sbi-records.csv https://nixpay.n1lux.in/bank/api/export.csv
curl.exe -H "x-api-key: $key" https://nixpay.n1lux.in/bank/api/logout
```

For local development replace `https://nixpay.n1lux.in` with `http://localhost:8081`.

## Endpoints

Every endpoint accepts **GET or POST**; short aliases work alongside `/bank/api/*`.

| Canonical | Aliases | Token | Description |
| --- | --- | --- | --- |
| `/bank/api/login` | `/login` | No | New session + inline QR + unique opaque 96-char API token |
| `/bank/api/logout` | `/logout` | Yes | Delete WhatsApp session & message data, revoke caller's tokens, **preserve payment Excel/SQLite** |
| `/bank/api/checkblance` | `/checkblance`, `/checkbalance` | Yes | Send `Get Balance??`, return exact SBI balance reply + parsed JSON |
| `/bank/api/ministatement` | `/ministatement`, `/getministatement`, `/mini-statement` | Yes | Send `Get Mini Statement??` (`98` alias), return full statement + `transactions[]` |
| `/bank/api/history` | `/history` | Yes | Authenticated user's records (`?type=balance\|statement&limit=&offset=`) |
| `/bank/api/export.csv` | `/export.csv` | Yes | Excel-compatible CSV (UTF-8 BOM) of authenticated user's records |
| `/bank/api/status` | `/status` | Yes | WhatsApp connection status + transport mode |
| `/bank/api/docs` | `/docs` | Yes | Machine-readable JSON endpoint reference |
| `/api/health` | — | No | Health check for the Baileys parent API |
| `/`, `/qr`, `/dashboard` | `/?format=json` | No | Documentation-only homepage / JSON docs index |

### What SBI WhatsApp Banking receives

| API | WhatsApp message | Reply parsed |
| --- | --- | --- |
| `/bank/api/checkblance` | `Get Balance??` (aliases `BAL`, `balance`) | `Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*` |
| `/bank/api/ministatement` | `Get Mini Statement??` (aliases `98`, `mini`, `Get Mini Statement📑`) | Full mini statement with `DD/MM/YYYY: AMOUNT DR/CR,NARRATION` rows |

SBI WhatsApp Banking number: **`+91 90226 90226`** (`919022690226@s.whatsapp.net`, replies from `98848689123351@lid`).

![Statement Flow](docs/images/docs-statement-flow.svg)

## Example JSON responses

**`GET /login`**

```json
{
  "success": true,
  "status": "qr_generated",
  "qr": "data:image/png;base64,...",
  "display": "inline",
  "downloadable": false,
  "excelPreserved": true,
  "apiKey": "<96 random hex chars>",
  "token": "<same 96 random hex chars>",
  "tokenType": "opaque",
  "tokenLength": 96,
  "userId": "usr_<48 random hex chars>",
  "authorization": "Send \"x-api-key: <apiKey>\" or \"Authorization: Bearer <apiKey>\" on every API request."
}
```

**`GET /bank/api/checkblance`**

```json
{
  "success": true,
  "service": "SBI Blance API",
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

**`GET /bank/api/ministatement`**

```json
{
  "success": true,
  "service": "SBI Blance API",
  "type": "ministatement",
  "account": "xxx888",
  "balance": "0.00",
  "currency": "INR",
  "transactions": [
    { "date": "24/12/2026", "amount": "626.03", "type": "DR", "narration": "BY TRFR" },
    { "date": "24/12/2026", "amount": "3.00", "type": "CR", "narration": "BY TRFR" }
  ],
  "statement": "25/12/2026, 21:44\nAvailable Balance in A/c xxx888: Rs. 0.00\n24/12/2026: 626.03 DR,BY TRFR",
  "sentMessage": "Get Mini Statement??",
  "userId": "usr_...",
  "recordId": 2
}
```

**`401 UNAUTHORIZED`**

```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Missing or invalid API key. Call /login first to obtain a new token."
  }
}
```

## Storage (`data/`)

| File | Contents |
| --- | --- |
| `data/auth-tokens.db` | `auth_tokens`: `token_hash` (SHA-256 only), `user_id`, `created_at`, `last_used_at`, `revoked` |
| `data/sbi-records.db` | `sbi_records`: `id`, `user_id`, `type`, `status`, `recipient`, `sender`, `trigger`, `account`, `balance`, `currency`, `transactions`, `message`, `statement`, `raw_messages`, `error`, `created_at` |
| `data/sbi-records.csv` | Excel-ready CSV with UTF-8 BOM (opens correctly in Excel); **survives `/logout`** and restores SQLite records after session cleanup |
| `data/baileys-session.db` | WhatsApp Web pairing state |
| `data/messages.db` | Cached WhatsApp messages (deleted on `/logout`) |

`/logout` revokes the caller's tokens, deletes the old WhatsApp session and message/record data, but **keeps `data/sbi-records.csv` intact**; `/login` then creates a fresh session and a new token.

## Optional: share a session with the N1LUX WhatsApp API (port 8080)

Default `SBI_MODE=direct` runs Baileys inside this server using `data/baileys-session.db` — fully standalone. If you also run the parent N1LUX WhatsApp API on port 8080 and want one shared socket:

- `SBI_MODE=bridge` — this API talks to `BRIDGE_BASE_URL=http://localhost:8080` over HTTP + SSE (no second Baileys socket, avoids the WhatsApp 440 conflict)
- `SBI_MODE=auto` — bridge if reachable, otherwise direct
- `SBI_MODE=direct` with `SESSION_DB_PATH` pointing to the parent session DB: stop the port-8080 server first (WhatsApp allows one socket per session)

## Configuration (`.env`)

Copy `.env.example` to `.env`. Key variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` / `HOST` | `8081` / `0.0.0.0` | Listen address |
| `DATA_DIR` | `data` | Session DB, tokens, records and CSV |
| `AUTH_DB_PATH` | `data/auth-tokens.db` | SQLite for hashed login tokens |
| `SBI_RECORDS_DB_PATH` | `data/sbi-records.db` | SQLite for payment records |
| `SBI_CSV_PATH` | `data/sbi-records.csv` | Excel-compatible CSV |
| `SESSION_DB_PATH` | `data/baileys-session.db` | Baileys auth state |
| `SBI_MODE` | `direct` | `direct`, `bridge` or `auto` |
| `BRIDGE_BASE_URL` | `http://localhost:8080` | Parent WhatsApp API when bridging |
| `API_KEY` | empty | Optional admin bypass key |
| `TRUST_PROXY` | `false` | Set `true` behind Nginx |
| `CORS_ORIGIN` | empty | Comma-separated allowed origins |
| `LOG_LEVEL` | `info` | `trace`, `debug`, `info`, `warn`, `error`, `silent` |

## UI Preview & Diagrams

![Dashboard UI](docs/images/dashboard-ui.svg)

The SVG diagrams in `docs/images/` are used by the docs homepage and README (VPS architecture, opaque token flow, mini-statement flow, and explainer/UI preview):

```bash
node scripts/write-diagrams.js    # regenerate docs/images/docs-*.svg
npm test                          # 33 tests: API, opaque tokens, isolation, parser, storage
```

Files:
- `docs/images/sbi-whatsapp-explainer.svg` / `api-explainer-ui.svg` — **all-in-one explainer** with official WhatsApp + SBI logos
- `docs/images/token-security-ui.svg` — opaque token security UI
- `docs/images/statement-ui.svg` — balance & mini-statement response UI
- `docs/images/vps-setup-ui.svg` — VPS deploy terminal UI
- `docs/images/dashboard-ui.svg` — docs/dashboard UI preview
- `docs/images/docs-overview.svg` — VPS architecture
- `docs/images/docs-token-flow.svg` — opaque token auth flow
- `docs/images/docs-statement-flow.svg` — balance/mini-statement flow

Official public-domain logos from Wikimedia Commons are stored in `docs/images/logos/` (`WhatsApp.svg`, `SBI-logo.svg`, `State-Bank-of-India.svg`) and embedded into the generated images by `node scripts/write-ui-images.js`. Trademarks remain the property of their respective owners.

## Security

- Tokens use `crypto.randomBytes(48)` (384 bits of entropy) — opaque, non-decodable, not JWT/base64.
- Only `SHA-256(token)` is stored in SQLite; DB leaks never reveal working tokens.
- Per-user `user_id` isolation on history/CSV; `/logout` revokes that user's tokens immediately.
- Keep `8081` behind Nginx/HTTPS, restrict with `ufw`, back up `data/`, and optionally set `API_KEY` as an admin key.
- No banking passwords/PINs are stored.

## About (GitHub repository)

| Field | Value |
| --- | --- |
| **Description** | Self-hosted VPS Node.js/Express/Baileys API for SBI WhatsApp balance & mini-statement with opaque 96-char login tokens, per-user SQLite/Excel records, and a docs-only homepage. |
| **Website** | https://nixpay.n1lux.in |
| **Topics** | `nodejs`, `express`, `whatsapp`, `baileys`, `sbi`, `sqlite`, `vps`, `pm2`, `nginx`, `rest-api`, `whatsapp-api`, `mini-statement`, `balance-check` |
| **License** | MIT (see [LICENSE](LICENSE)) |

## License

MIT
