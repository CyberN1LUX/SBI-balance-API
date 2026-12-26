// Generates documentation UI/explainer images embedding the official public-domain
// Wikimedia Commons WhatsApp and SBI logos from docs/images/logos/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMAGES = path.join(ROOT, 'docs', 'images');
const LOGOS = path.join(IMAGES, 'logos');

const logo = name =>
  `data:image/svg+xml;base64,${fs.readFileSync(path.join(LOGOS, name)).toString('base64')}`;

const WA = logo('WhatsApp.svg');
const SBI = logo('SBI-logo.svg');
const SBI_FULL = logo('State-Bank-of-India.svg');

const COMMON = `<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#060D1C"/><stop offset="55%" stop-color="#0B1A35"/><stop offset="100%" stop-color="#071326"/>
  </linearGradient>
  <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="#00D4FF"/><stop offset="100%" stop-color="#4C8DFF"/>
  </linearGradient>
  <linearGradient id="card" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#102447"/><stop offset="100%" stop-color="#09162B"/>
  </linearGradient>
  <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
    <path d="M 0 0 L 10 5 L 0 10 z" fill="#00D4FF"/>
  </marker>
  <marker id="arrowGreen" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
    <path d="M 0 0 L 10 5 L 0 10 z" fill="#25D366"/>
  </marker>
  <style>
    text { font-family: 'Segoe UI', Inter, Arial, sans-serif; fill: #EAF4FF; }
    .muted { fill: #9AB2D3; }
    .cyan { fill: #00D4FF; }
    .green { fill: #25D366; }
    .blue { fill: #7EC8FF; }
    .title { font-size: 36px; font-weight: 800; }
    .h2 { font-size: 22px; font-weight: 700; }
    .label { font-size: 17px; font-weight: 700; }
    .small { font-size: 14px; fill: #C4D7F0; }
    .tiny { font-size: 12px; fill: #8FA8C8; }
    .mono { font-family: Consolas, 'Cascadia Code', monospace; font-size: 13px; fill: #CFE6FF; }
    .card { fill: url(#card); stroke: #24456F; stroke-width: 1.5; }
    .card-hi { fill: url(#card); stroke: #00D4FF; stroke-width: 1.8; }
    .pill { fill: rgba(0,212,255,.10); stroke: rgba(0,212,255,.35); stroke-width: 1; }
    .line { stroke: #00D4FF; stroke-width: 2.2; fill: none; marker-end: url(#arrow); }
    .line-g { stroke: #25D366; stroke-width: 2.2; fill: none; marker-end: url(#arrowGreen); }
  </style>
</defs>`;

function header(title, subtitle) {
  return `<g transform="translate(52,50)">
    <rect x="0" y="0" width="54" height="54" rx="14" fill="url(#accent)"/>
    <text x="27" y="36" text-anchor="middle" font-size="30" font-weight="900" fill="#06101F">N</text>
    <text x="72" y="28" class="title">N1LUX <tspan class="cyan">SBI Blance API</tspan></text>
    <text x="72" y="54" class="small">${subtitle}</text>
  </g>`;
}

function footer(y, note) {
  return `<text x="640" y="${y}" text-anchor="middle" class="tiny">${note}</text>`;
}

const EXPLAINER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800" role="img" aria-label="Complete SBI WhatsApp API explainer with official logos">
${COMMON}
<rect width="1280" height="800" rx="24" fill="url(#bg)"/>
<rect x="34" y="26" width="1212" height="748" rx="20" fill="none" stroke="rgba(0,212,255,.18)"/>
${header('API Explainer — WhatsApp × SBI × VPS', 'Self-hosted Node + Baileys · opaque login tokens · per-user SQLite + Excel records')}

<!-- brand strip -->
<g transform="translate(52,134)">
  <rect class="card" x="0" y="0" width="1176" height="86" rx="16"/>
  <image href="${WA}" x="26" y="13" width="60" height="60"/>
  <text x="104" y="38" class="label">WhatsApp</text><text x="104" y="60" class="tiny">Baileys socket · linked device</text>
  <text x="410" y="52" class="cyan" font-size="26" font-weight="800">&#8596;</text>
  <image href="${SBI}" x="470" y="13" width="60" height="60"/>
  <image href="${SBI_FULL}" x="546" y="28" width="150" height="30"/>
  <text x="730" y="38" class="label">SBI WhatsApp Banking</text><text x="730" y="60" class="tiny">+91 90226 90226 · Balance / Mini Statement</text>
  <rect class="pill" x="1030" y="26" width="126" height="34" rx="17"/><text x="1093" y="48" text-anchor="middle" class="tiny cyan">VPS :8081</text>
</g>

<!-- 4-step flow -->
<g transform="translate(52,246)">
  <rect class="card" x="0" y="0" width="255" height="220" rx="18"/>
  <rect x="0" y="0" width="255" height="5" rx="2.5" fill="url(#accent)"/>
  <text x="128" y="38" text-anchor="middle" class="cyan" font-size="13" font-weight="800">STEP 1 · PUBLIC</text>
  <text x="128" y="70" text-anchor="middle" class="h2">GET /login</text>
  <text x="128" y="96" text-anchor="middle" class="small">Inline QR PNG data URL</text>
  <rect x="22" y="116" width="211" height="42" rx="10" fill="#081426" stroke="#1E3A63"/>
  <text x="36" y="142" class="mono">apiKey: 96 hex chars</text>
  <text x="128" y="184" text-anchor="middle" class="tiny">384 bits entropy · not decodable</text>
  <text x="128" y="202" text-anchor="middle" class="tiny">Only SHA-256 hash stored</text>
</g>
<path d="M 309 356 L 386 356" class="line"/><text x="348" y="340" text-anchor="middle" class="tiny cyan">x-api-key</text>

<g transform="translate(390,246)">
  <rect class="card-hi" x="0" y="0" width="255" height="220" rx="18"/>
  <rect x="0" y="0" width="255" height="5" rx="2.5" fill="url(#accent)"/>
  <text x="128" y="38" text-anchor="middle" class="cyan" font-size="13" font-weight="800">STEP 2 · VPS SERVER</text>
  <text x="128" y="70" text-anchor="middle" class="h2">Express + Auth</text>
  <text x="128" y="96" text-anchor="middle" class="small">Nginx + PM2 + Baileys</text>
  <rect x="22" y="116" width="211" height="42" rx="10" fill="#081426" stroke="#1E3A63"/>
  <text x="36" y="142" class="mono">userId: usr_&lt;48 hex&gt;</text>
  <text x="128" y="184" text-anchor="middle" class="tiny">Every call requires token</text>
  <text x="128" y="202" text-anchor="middle" class="tiny">Missing / invalid → 401</text>
</g>
<path d="M 647 356 L 724 356" class="line-g"/><text x="685" y="340" text-anchor="middle" class="tiny green">send</text>

<g transform="translate(728,246)">
  <rect class="card" x="0" y="0" width="235" height="220" rx="18" stroke="#2A6A4A"/>
  <rect x="0" y="0" width="235" height="5" rx="2.5" fill="#25D366"/>
  <image href="${WA}" x="94" y="20" width="48" height="48"/>
  <text x="118" y="90" text-anchor="middle" class="h2">WhatsApp</text>
  <text x="118" y="116" text-anchor="middle" class="small">Get Balance??</text>
  <text x="118" y="140" text-anchor="middle" class="small">Get Mini Statement??</text>
  <text x="118" y="172" text-anchor="middle" class="tiny">alias: BAL / 98</text>
  <text x="118" y="196" text-anchor="middle" class="tiny green">Baileys session on VPS</text>
</g>
<path d="M 965 356 L 1042 356" class="line"/><text x="1003" y="340" text-anchor="middle" class="tiny cyan">reply</text>

<g transform="translate(1046,246)">
  <rect class="card" x="0" y="0" width="182" height="220" rx="18" stroke="#2E5F99"/>
  <rect x="0" y="0" width="182" height="5" rx="2.5" fill="#4C8DFF"/>
  <image href="${SBI}" x="67" y="20" width="48" height="48"/>
  <text x="91" y="90" text-anchor="middle" class="h2">SBI</text>
  <text x="91" y="116" text-anchor="middle" class="small">Exact reply</text>
  <text x="91" y="142" text-anchor="middle" class="tiny blue">Available Balance</text>
  <text x="91" y="162" text-anchor="middle" class="tiny blue">in A/c xxx888</text>
  <text x="91" y="196" text-anchor="middle" class="tiny">Full transactions[]</text>
</g>

<!-- bottom explanation cards -->
<g transform="translate(52,494)">
  <rect class="card" x="0" y="0" width="570" height="228" rx="18"/>
  <text x="26" y="36" class="h2 cyan">JSON + Per-User Storage</text>
  <rect x="26" y="54" width="518" height="110" rx="12" fill="#081426" stroke="#1E3A63"/>
  <text x="44" y="78" class="mono">{ "success": true, "account": "xxx888",</text>
  <text x="44" y="100" class="mono">  "balance": "0.00", "currency": "INR",</text>
  <text x="44" y="122" class="mono">  "message": "Dear Customer, Available Balance..." }</text>
  <text x="44" y="150" class="tiny">Saved under authenticated user_id in SQLite + Excel CSV</text>
  <text x="26" y="192" class="small">data/auth-tokens.db  ·  data/sbi-records.db  ·  data/sbi-records.csv</text>
  <text x="26" y="212" class="tiny">/logout revokes tokens + deletes session, payment Excel preserved</text>
</g>

<g transform="translate(640,494)">
  <rect class="card" x="0" y="0" width="588" height="228" rx="18"/>
  <text x="26" y="36" class="h2 cyan">Security &amp; Endpoints</text>
  <g class="small">
    <text x="26" y="68"><tspan fill="#35E6A2">&#10003;</tspan> 96-char opaque token (crypto.randomBytes · 384 bits)</text>
    <text x="26" y="94"><tspan fill="#35E6A2">&#10003;</tspan> Only SHA-256 hash in SQLite · JWT payload absent</text>
    <text x="26" y="120"><tspan fill="#35E6A2">&#10003;</tspan> /history and /export.csv isolated per user</text>
    <text x="26" y="146"><tspan fill="#35E6A2">&#10003;</tspan> Optional API_KEY admin bypass · HTTPS via Nginx</text>
    <text x="26" y="172"><tspan fill="#35E6A2">&#10003;</tspan> No banking passwords or PINs stored</text>
  </g>
  <text x="26" y="206" class="tiny">Public: /login, /, /api/health  ·  Protected: /checkblance, /ministatement, /history, /export.csv, /logout</text>
</g>

${footer(768, 'Repo: github.com/CyberN1LUX/SBI-balance-API  ·  Live: https://nixpay.n1lux.in  ·  MIT License  ·  Logos: Wikimedia Commons (public domain)')}
</svg>`;

const TOKEN_UI = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 640" role="img" aria-label="Opaque token authentication UI">
${COMMON}
<rect width="1280" height="640" rx="24" fill="url(#bg)"/>
${header('Opaque Login Token — Security UI', 'GET /login → inline QR + 96-char random token · SHA-256 hash-only storage · per-user isolation')}
<g transform="translate(52,140)">
  <rect class="card-hi" x="0" y="0" width="560" height="430" rx="18"/>
  <text x="28" y="42" class="h2 cyan">/login response</text>
  <rect x="28" y="60" width="504" height="270" rx="12" fill="#081426" stroke="#1E3A63"/>
  <text x="48" y="90" class="mono">{</text>
  <text x="66" y="116" class="mono">"apiKey": "9f1c...&lt;96 random hex chars&gt;",</text>
  <text x="66" y="142" class="mono">"token": "9f1c...same opaque token",</text>
  <text x="66" y="168" class="mono">"tokenType": "opaque", "tokenLength": 96,</text>
  <text x="66" y="194" class="mono">"userId": "usr_&lt;48 random hex chars&gt;",</text>
  <text x="66" y="220" class="mono">"qr": "data:image/png;base64,...",</text>
  <text x="66" y="246" class="mono">"display": "inline", "downloadable": false</text>
  <text x="48" y="278" class="mono">}</text>
  <text x="28" y="366" class="small">Not a JWT · no header.payload.signature · nothing to decode</text>
  <text x="28" y="394" class="tiny">48 bytes from crypto.randomBytes = 384 bits of entropy</text>
</g>
<g transform="translate(636,140)">
  <rect class="card" x="0" y="0" width="592" height="202" rx="18"/>
  <text x="26" y="40" class="h2 cyan">How verification works</text>
  <text x="26" y="72" class="small">1. Client sends x-api-key / Bearer / ?apiKey</text>
  <text x="26" y="102" class="small">2. Server computes SHA-256(token)</text>
  <text x="26" y="132" class="small">3. SQLite auth_tokens: match &amp; revoked = 0</text>
  <text x="26" y="162" class="small">4. req.auth.userId scopes records and revocation</text>
</g>
<g transform="translate(636,368)">
  <rect class="card" x="0" y="0" width="592" height="202" rx="18"/>
  <text x="26" y="40" class="h2 cyan">Public vs Protected</text>
  <text x="26" y="74" class="small"><tspan class="green">PUBLIC:</tspan> /login · / · /qr · /dashboard · /api/health · /docs/images/*.svg</text>
  <text x="26" y="104" class="small"><tspan class="cyan">TOKEN:</tspan> /checkblance · /ministatement · /history · /export.csv · /status · /logout</text>
  <text x="26" y="136" class="small"><tspan fill="#FF7B95">401 UNAUTHORIZED:</tspan> missing, invalid or revoked token</text>
  <text x="26" y="168" class="tiny">Optional API_KEY in .env works as admin bypass</text>
</g>
${footer(612, 'N1LUX · SBI Blance API · hash-only token storage · zero banking credentials stored')}
</svg>`;

const STATEMENT_UI = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 640" role="img" aria-label="Get Mini Statement UI preview">
${COMMON}
<rect width="1280" height="640" rx="24" fill="url(#bg)"/>
${header('Get Mini Statement &amp; Balance — Response UI', 'Get Mini Statement?? (alias 98) → exact SBI reply → parsed JSON + Excel CSV')}
<g transform="translate(52,140)">
  <rect class="card" x="0" y="0" width="280" height="426" rx="18" stroke="#2A6A4A"/>
  <rect x="0" y="0" width="280" height="5" rx="2.5" fill="#25D366"/>
  <image href="${WA}" x="106" y="26" width="68" height="68"/>
  <text x="140" y="122" text-anchor="middle" class="h2">WhatsApp send</text>
  <rect x="26" y="148" width="228" height="46" rx="10" fill="#081426" stroke="#1E3A63"/>
  <text x="140" y="176" text-anchor="middle" class="mono" fill="#8FE7FF">Get Mini Statement??</text>
  <rect x="26" y="206" width="228" height="46" rx="10" fill="#081426" stroke="#1E3A63"/>
  <text x="140" y="234" text-anchor="middle" class="mono" fill="#8FE7FF">Get Balance??</text>
  <text x="140" y="290" text-anchor="middle" class="small">SBI WhatsApp Banking</text>
  <image href="${SBI}" x="110" y="308" width="60" height="60"/>
  <text x="140" y="396" text-anchor="middle" class="tiny blue">+91 90226 90226</text>
</g>
<path d="M 336 352 L 402 352" class="line"/>
<g transform="translate(406,140)">
  <rect class="card-hi" x="0" y="0" width="440" height="426" rx="18"/>
  <text x="26" y="40" class="h2 cyan">Parsed JSON</text>
  <rect x="26" y="58" width="388" height="340" rx="12" fill="#081426" stroke="#1E3A63"/>
  <text x="44" y="86" class="mono">{ "success": true, "type": "ministatement",</text>
  <text x="44" y="110" class="mono">  "account": "xxx888", "balance": "0.00",</text>
  <text x="44" y="134" class="mono">  "message": "Dear Customer,</text>
  <text x="44" y="154" class="mono"> Available Balance in A/c xxx888: Rs. *0.00*",</text>
  <text x="44" y="184" class="mono">  "transactions": [</text>
  <text x="60" y="206" class="mono">{"date":"24/12/2026","amount":"626.03",</text>
  <text x="60" y="226" class="mono"> "type":"DR","narration":"BY TRFR"},</text>
  <text x="60" y="248" class="mono">{"date":"24/12/2026","amount":"3.00",</text>
  <text x="60" y="268" class="mono"> "type":"CR","narration":"BY TRFR"}</text>
  <text x="44" y="294" class="mono">  ],</text>
  <text x="44" y="316" class="mono">  "userId": "usr_...", "recordId": 2</text>
  <text x="44" y="338" class="mono">}</text>
  <text x="26" y="430" class="tiny">Exact SBI text preserved alongside structured fields</text>
</g>
<path d="M 850 352 L 916 352" class="line"/>
<g transform="translate(920,140)">
  <rect class="card" x="0" y="0" width="308" height="426" rx="18"/>
  <text x="24" y="40" class="h2 cyan">SQLite + Excel</text>
  <rect x="24" y="60" width="260" height="156" rx="12" fill="#081426" stroke="#1E3A63"/>
  <text x="40" y="86" class="mono" fill="#8FE7FF">sbi-records.db</text>
  <text x="40" y="110" class="tiny">id | user_id | type | status</text>
  <text x="40" y="130" class="tiny">account | balance | currency</text>
  <text x="40" y="150" class="tiny">transactions | message</text>
  <text x="40" y="170" class="tiny">statement | created_at</text>
  <text x="40" y="196" class="tiny green">Per-user scoped rows</text>
  <rect x="24" y="234" width="260" height="156" rx="12" fill="#081426" stroke="#1E3A63"/>
  <text x="40" y="260" class="mono" fill="#8FE7FF">sbi-records.csv</text>
  <text x="40" y="284" class="tiny">UTF-8 BOM → opens in Excel</text>
  <text x="40" y="304" class="tiny">Auto-appended on every call</text>
  <text x="40" y="324" class="tiny">GET /export.csv (with token)</text>
  <text x="40" y="350" class="tiny green">Preserved after /logout</text>
  <text x="24" y="430" class="tiny">/history?type=statement&amp;limit=10</text>
</g>
${footer(612, 'Repo: github.com/CyberN1LUX/SBI-balance-API · Live: https://nixpay.n1lux.in')}
</svg>`;

const VPS_UI = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 640" role="img" aria-label="VPS deployment UI preview">
${COMMON}
<rect width="1280" height="640" rx="24" fill="url(#bg)"/>
${header('VPS Hosting — Deploy UI', 'One Node.js process on your own server · Express + Baileys + token auth + SQLite + Excel')}
<g transform="translate(52,140)">
  <rect class="card-hi" x="0" y="0" width="620" height="426" rx="18"/>
  <text x="26" y="40" class="h2 cyan">Terminal · Setup</text>
  <rect x="26" y="58" width="568" height="342" rx="12" fill="#081426" stroke="#1E3A63"/>
  <text x="46" y="90" class="mono" fill="#8FE7FF">git clone https://github.com/CyberN1LUX/SBI-balance-API.git</text>
  <text x="46" y="118" class="mono">cd SBI-balance-API</text>
  <text x="46" y="146" class="mono">cp .env.example .env</text>
  <text x="46" y="174" class="mono">npm install</text>
  <text x="46" y="202" class="mono">npm start        # http://localhost:8081</text>
  <text x="46" y="230" class="mono">npm test         # 33 passing tests</text>
  <text x="46" y="268" class="mono" fill="#8FE7FF">pm2 start src/server.js --name sbi-blance-api</text>
  <text x="46" y="296" class="mono">pm2 save &amp;&amp; pm2 startup</text>
  <text x="46" y="334" class="mono" fill="#8FE7FF"># Nginx reverse proxy → nixpay.n1lux.in</text>
  <text x="46" y="362" class="mono">sudo certbot --nginx</text>
  <text x="46" y="388" class="mono">sudo ufw allow 80,443/tcp</text>
</g>
<g transform="translate(696,140)">
  <rect class="card" x="0" y="0" width="532" height="202" rx="18"/>
  <text x="24" y="40" class="h2 cyan">Runtime stack</text>
  <g class="small">
    <text x="24" y="74"><tspan fill="#35E6A2">&#10003;</tspan> Node.js &gt;= 22.13 (Node 24 recommended)</text>
    <text x="24" y="102"><tspan fill="#35E6A2">&#10003;</tspan> Express 5 + Baileys WhatsApp socket</text>
    <text x="24" y="130"><tspan fill="#35E6A2">&#10003;</tspan> SQLite (node:sqlite) + Excel CSV in data/</text>
    <text x="24" y="158"><tspan fill="#35E6A2">&#10003;</tspan> HTTPS via Nginx + Certbot, PM2 auto-restart</text>
  </g>
</g>
<g transform="translate(696,364)">
  <rect class="card" x="0" y="0" width="532" height="202" rx="18"/>
  <text x="24" y="40" class="h2 cyan">Live endpoints</text>
  <text x="24" y="72" class="mono" fill="#8FE7FF">https://nixpay.n1lux.in/            # docs only</text>
  <text x="24" y="98" class="mono" fill="#8FE7FF">https://nixpay.n1lux.in/login       # QR + token</text>
  <text x="24" y="124" class="mono">-H "x-api-key: &lt;96-char token&gt;"</text>
  <text x="24" y="150" class="mono">/checkblance · /ministatement</text>
  <text x="24" y="176" class="tiny">No Cloudflare · no serverless · full control on your VPS</text>
</g>
${footer(612, 'N1LUX · SBI Blance API · MIT License · About: description, website and topics configured on GitHub')}
</svg>`;

const OUTPUTS = {
  'api-explainer-ui.svg': EXPLAINER,
  'sbi-whatsapp-explainer.svg': EXPLAINER,
  'token-security-ui.svg': TOKEN_UI,
  'statement-ui.svg': STATEMENT_UI,
  'vps-setup-ui.svg': VPS_UI,
};

for (const [name, svg] of Object.entries(OUTPUTS)) {
  fs.writeFileSync(path.join(IMAGES, name), svg);
  console.log('wrote', name);
}
