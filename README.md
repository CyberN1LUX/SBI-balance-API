# SBI Blance API — Cloudflare Worker

Cloudflare Workers JS API for **SBI Balance** and **Get Mini Statement** with the **same endpoints and JSON responses** as the self-hosted Node backend, plus a **Cloudflare D1** payment database and Excel-ready CSV export.

## Architecture

Cloudflare Workers do not support raw TCP/TLS sockets or local SQLite, so Baileys (the WhatsApp Web client) cannot run inside a Worker. This repo keeps the **exact same API** at the Cloudflare edge by bridging WhatsApp operations to your self-hosted Node backend:

```
Browser / curl  ──▶  Cloudflare Worker (this repo)
                        ├─ D1: payment records + Excel CSV export
                        └─ BACKEND_URL ──▶ Node SBI Blance API (Baileys WhatsApp session)
```

The Node backend is in `../SBI Blance API` (or any host running the Node project). Expose it publicly with a **Cloudflare Tunnel** and set `BACKEND_URL` to that URL, so the Worker and the Node backend share the **same WhatsApp session**.

## Deploy

```bash
npm install
npx wrangler login

# 1. Create the D1 database and put its ID in wrangler.toml
npx wrangler d1 create sbi-records
npx wrangler d1 execute sbi-records --remote --file=./schema.sql

# 2. Configure secrets (Node backend URL is required)
npx wrangler secret put BACKEND_URL        # e.g. https://sbi-backend.yourdomain.com
npx wrangler secret put BACKEND_API_KEY    # optional, if Node backend uses API_KEY
npx wrangler secret put API_KEY            # optional, to protect this Worker API

# 3. Deploy
npm run deploy
```

Local development: copy `.dev.vars.example` to `.dev.vars`, then `npm run dev` (and `npm run db:init` for local D1).

## Endpoints (normal URL format, GET or POST)

| URL | Alias | Description |
| --- | --- | --- |
| `/bank/api/login` | `/login` | New WhatsApp session + **inline QR PNG data URL** in JSON (`downloadable: false`) for the web page |
| `/bank/api/logout` | `/logout` | Deletes old session + WhatsApp data; **payment Excel/D1 records stay intact** |
| `/bank/api/checkblance` | `/checkblance` | Sends `Get Balance??` to `+91 90226 90226`, returns exact balance message and saves to D1 |
| `/bank/api/ministatement` | `/ministatement`, `/bank/api/getministatement` | Sends `Get Mini Statement??` (`98` alias), returns full statement JSON and saves to D1 |
| `/bank/api/history` | `/history` | D1 payment records (`?type=balance\|statement&limit=&offset=`) |
| `/bank/api/export.csv` | `/export.csv` | Excel-compatible CSV (UTF-8 BOM) of payment records |
| `/bank/api/status` | `/status` | WhatsApp connection status via backend |
| `/bank/api/docs` | `/docs` | Endpoint reference |
| `/health` | — | Worker health (no API key required) |
| `/` or `/qr` | — | Web dashboard showing the QR inline (no download) |

### Curl / browser examples

```bash
curl.exe https://sbi-balance-api.<your-subdomain>.workers.dev/login
curl.exe https://sbi-balance-api.<your-subdomain>.workers.dev/bank/api/checkblance
curl.exe https://sbi-balance-api.<your-subdomain>.workers.dev/bank/api/ministatement
curl.exe https://sbi-balance-api.<your-subdomain>.workers.dev/bank/api/history
curl.exe -o sbi-records.csv https://sbi-balance-api.<your-subdomain>.workers.dev/bank/api/export.csv
```

Balance response (same shape as the Node API):

```json
{
  "success": true,
  "type": "balance",
  "account": "xxx888",
  "balance": "0.00",
  "currency": "INR",
  "message": "Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*",
  "sentMessage": "Get Balance??",
  "recordId": 1
}
```

`/login` response includes `status: "qr_generated"`, `qr: "data:image/png;base64,..."`, `display: "inline"`, `downloadable: false`, `webUrl`. After scanning, `/bank/api/status` reports `connected: true` and a fresh WhatsApp session is created on the backend.

## Tests

```bash
npm test
```
