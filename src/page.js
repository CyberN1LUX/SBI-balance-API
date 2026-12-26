import { OVERVIEW_SVG, TOKEN_SVG, STATEMENT_SVG } from './diagrams.js';

export const REPO_URL = 'https://github.com/CyberN1LUX/SBI-balance-API';
export const LIVE_URL = 'https://nixpay.n1lux.in';

const CSS = `
:root{--bg:#060B18;--bg2:#0B1730;--card:rgba(15,30,56,.72);--border:rgba(0,212,255,.22);--cyan:#00D4FF;--text:#E9F4FF;--muted:#93AACB;--green:#3BE8B0;--red:#FF6B8B}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:radial-gradient(1200px 600px at 15% -10%,rgba(0,212,255,.14),transparent),radial-gradient(900px 500px at 95% 5%,rgba(76,141,255,.12),transparent),var(--bg);color:var(--text);font:15px/1.65 "Segoe UI",Inter,system-ui,-apple-system,sans-serif}
a{color:var(--cyan);text-decoration:none}a:hover{text-decoration:underline}
.wrap{max-width:1240px;margin:0 auto;padding:0 20px}
header{position:sticky;top:0;z-index:20;background:rgba(6,11,24,.86);backdrop-filter:blur(14px);border-bottom:1px solid var(--border)}
.nav{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 0;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:12px;font-weight:800;letter-spacing:.4px;font-size:18px}
.logo{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:linear-gradient(135deg,#00D4FF,#4C8DFF);color:#06101F;font-weight:900;box-shadow:0 0 22px rgba(0,212,255,.45)}
.tag{font-size:11px;font-weight:700;color:var(--cyan);border:1px solid var(--border);padding:3px 9px;border-radius:999px;letter-spacing:.6px}
.navlinks{display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:var(--muted)}
.navlinks a{color:var(--muted)}.navlinks a:hover{color:var(--cyan)}
.btn{display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border-radius:10px;border:1px solid var(--border);background:rgba(0,212,255,.09);color:var(--cyan);font-weight:700;font-size:13px}
.btn:hover{background:rgba(0,212,255,.18);text-decoration:none}
.hero{padding:48px 0 26px}
.hero h1{font-size:clamp(28px,4vw,46px);line-height:1.15;margin:0 0 12px;letter-spacing:-.6px}
.hero h1 span{background:linear-gradient(90deg,#00D4FF,#7AB8FF);-webkit-background-clip:text;background-clip:text;color:transparent}
.sub{color:var(--muted);max-width:800px;font-size:16px;margin:0 0 22px}
.badges{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:24px}
.badge{font-size:11px;font-weight:700;padding:5px 10px;border-radius:999px;border:1px solid var(--border);background:rgba(0,212,255,.07);color:var(--cyan)}
.layout{display:grid;grid-template-columns:220px 1fr;gap:26px;align-items:start}
.side{position:sticky;top:78px;display:flex;flex-direction:column;gap:4px;padding:14px;border-radius:14px;background:var(--card);border:1px solid var(--border);backdrop-filter:blur(10px)}
.side a{padding:7px 10px;border-radius:8px;color:var(--muted);font-size:13px}
.side a:hover{background:rgba(0,212,255,.1);color:var(--cyan);text-decoration:none}
main{display:flex;flex-direction:column;gap:30px;min-width:0}
section{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:24px;backdrop-filter:blur(12px);box-shadow:0 14px 40px rgba(0,0,0,.28)}
section h2{margin:0 0 14px;font-size:21px;display:flex;align-items:center;gap:10px}
section h2 .num{color:var(--cyan);font-size:13px;border:1px solid var(--border);border-radius:8px;padding:2px 8px}
section h3{margin:20px 0 8px;font-size:15px;color:var(--cyan)}
p{margin:0 0 12px;color:var(--muted)}
strong{color:var(--text)}
.figure{margin:16px 0 4px;border-radius:12px;overflow:hidden;border:1px solid var(--border);background:#060B18}
.figure svg{display:block;width:100%;height:auto}
.figcap{font-size:12px;color:var(--muted);padding:8px 12px;border-top:1px solid var(--border)}
.links{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
.linkcard{background:rgba(6,11,24,.6);border:1px solid var(--border);border-radius:12px;padding:14px}
.linkcard small{display:block;color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.7px;margin-bottom:5px}
.linkcard a,.linkcard code{font-size:13px;word-break:break-all}
table{width:100%;border-collapse:collapse;font-size:13px;display:block;overflow-x:auto}
th,td{text-align:left;padding:9px 10px;border-bottom:1px solid rgba(147,170,203,.14);vertical-align:top;white-space:nowrap}
th{color:var(--cyan);font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:.6px}
td{color:var(--muted)}td code{color:var(--text)}
code{font-family:Consolas,"Cascadia Code",monospace;font-size:12.5px;background:rgba(0,212,255,.08);padding:2px 6px;border-radius:6px;color:var(--cyan)}
.yes{color:var(--green);font-weight:700}.no{color:var(--muted)}
pre{background:#040914;border:1px solid var(--border);border-radius:12px;padding:14px;overflow-x:auto;margin:10px 0}
pre code{background:none;padding:0;color:#D8EAFF;font-size:12.5px;line-height:1.6}
.codewrap{position:relative}.codewrap button{position:absolute;top:9px;right:9px;background:rgba(0,212,255,.12);border:1px solid var(--border);color:var(--cyan);border-radius:8px;padding:4px 10px;font-size:11px;cursor:pointer;font-weight:700}
.codewrap button:hover{background:rgba(0,212,255,.24)}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
.box{background:rgba(6,11,24,.6);border:1px solid var(--border);border-radius:12px;padding:14px}
.box h4{margin:0 0 8px;color:var(--cyan);font-size:14px}
ul{margin:0 0 12px;padding-left:20px;color:var(--muted)}li{margin-bottom:6px}
details{background:rgba(6,11,24,.6);border:1px solid var(--border);border-radius:12px;padding:10px 14px;margin:10px 0}
summary{cursor:pointer;color:var(--cyan);font-weight:700;font-size:13px}
.err{color:var(--red);font-weight:700}
footer{border-top:1px solid var(--border);padding:26px 0 40px;margin-top:20px;color:var(--muted);font-size:13px;text-align:center}
@media(max-width:860px){.layout{grid-template-columns:1fr}.side{position:static;flex-direction:row;overflow-x:auto}.side a{white-space:nowrap}}
`;

const REPO_LINKS = `
<div class="links">
  <div class="linkcard"><small>GitHub Repository (source + deploy)</small><a href="${REPO_URL}" target="_blank" rel="noopener">${REPO_URL}</a></div>
  <div class="linkcard"><small>Live API &amp; Docs</small><a href="${LIVE_URL}" target="_blank" rel="noopener">${LIVE_URL}</a></div>
  <div class="linkcard"><small>Branch / Runtime</small><code>main</code> · Cloudflare Workers + D1</div>
  <div class="linkcard"><small>WhatsApp Backend</small><code>../SBI Blance API</code> (Node + Baileys)</div>
</div>`;

const codeBlock = (title, content) => `
<div class="codewrap"><button type="button" data-copy>Copy</button><pre><code>${content}</code></pre></div>`;

export function dashboardPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="description" content="N1LUX SBI Blance API documentation: GitHub repository, opaque login tokens, endpoints, curl examples, D1 and Cloudflare Workers deployment."/>
<title>N1LUX · SBI Blance API — Documentation</title>
<style>${CSS}</style>
</head>
<body>
<header><div class="wrap nav">
  <div class="brand"><span class="logo">N</span><span>N1LUX · SBI Blance API</span><span class="tag">DOCS</span></div>
  <div class="navlinks">
    <a href="#overview">Overview</a><a href="#auth">Auth</a><a href="#quickstart">Quickstart</a>
    <a href="#endpoints">Endpoints</a><a href="#responses">Responses</a><a href="#d1">D1</a>
    <a href="#deploy">Deploy</a><a href="${REPO_URL}" target="_blank" rel="noopener">GitHub ↗</a>
  </div>
</div></header>

<div class="wrap">
  <div class="hero">
    <h1>SBI Blance API <span>Documentation</span></h1>
    <p class="sub">Check SBI balance &amp; mini-statement through WhatsApp from the Cloudflare edge. Get a unique opaque API token on <code>/login</code>, keep every user's payment records separate in D1, and export Excel-ready CSV. This homepage is documentation-only — no interactive login or QR buttons.</p>
    <div class="badges">
      <span class="badge">Live: ${LIVE_URL}</span>
      <span class="badge">Cloudflare Workers</span>
      <span class="badge">D1 Database</span>
      <span class="badge">Node + Baileys</span>
      <span class="badge">96-char opaque token</span>
      <span class="badge">14 tests passing</span>
      <span class="badge">MIT</span>
    </div>
    ${REPO_LINKS}
  </div>

  <div class="layout">
    <nav class="side">
      <a href="#overview">01 · Overview</a>
      <a href="#auth">02 · Token Auth</a>
      <a href="#quickstart">03 · Quickstart</a>
      <a href="#endpoints">04 · Endpoints</a>
      <a href="#responses">05 · JSON Responses</a>
      <a href="#statement">06 · Mini Statement</a>
      <a href="#d1">07 · D1 &amp; Excel</a>
      <a href="#deploy">08 · Deploy &amp; Config</a>
      <a href="#security">09 · Security</a>
    </nav>

    <main>
      <section id="overview">
        <h2><span class="num">01</span> Overview &amp; Architecture</h2>
        <p>Cloudflare Workers cannot open raw TCP/TLS sockets or use local SQLite, so Baileys (the WhatsApp Web client) runs on the self-hosted Node backend. The Worker exposes the <strong>exact same endpoints and JSON responses</strong> at the edge and bridges WhatsApp operations to the Node backend over <code>BACKEND_URL</code> (Cloudflare Tunnel) — both share the <strong>same WhatsApp session</strong>.</p>
        <div class="figure">${OVERVIEW_SVG}<div class="figcap">Edge Worker + D1 + opaque token auth bridged to Node/Baileys → WhatsApp → SBI (+91 90226 90226)</div></div>
        <div class="grid2" style="margin-top:14px">
          <div class="box"><h4>Source code</h4><p><a href="${REPO_URL}" target="_blank" rel="noopener">${REPO_URL}</a> — Worker (<code>src/</code>), diagrams (<code>docs/images/</code>), schema (<code>schema.sql</code>), tests (<code>tests/</code>).</p></div>
          <div class="box"><h4>What it does</h4><ul><li>Sends <code>Get Balance??</code> to SBI toll-free <code>+91 90226 90226</code></li><li>Sends <code>Get Mini Statement??</code> (alias <code>98</code>)</li><li>Returns exact SBI reply + parsed <code>transactions[]</code></li><li>Saves every result to D1 per user &amp; exports CSV</li></ul></div>
        </div>
      </section>

      <section id="auth">
        <h2><span class="num">02</span> Opaque Login Token Authentication</h2>
        <p><code>GET</code> or <code>POST /login</code> returns the <strong>inline QR PNG data URL</strong> (<code>downloadable: false</code>) and a unique <strong>96-character opaque API token</strong> (<code>apiKey</code>/<code>token</code>) plus a distinct <code>userId</code>. The token is 48 random bytes from <code>crypto.getRandomValues</code> (384 bits of entropy) — <strong>not a JWT, no encoded payload, nothing to decode</strong>. D1 stores only its <strong>SHA-256 hash</strong>.</p>
        <div class="figure">${TOKEN_SVG}<div class="figcap">Login → token → SHA-256 lookup → per-user isolated records; /logout revokes that user's tokens</div></div>
        <h3>Send the token on every protected request</h3>
        ${codeBlock('headers', `-H "x-api-key: &lt;apiKey&gt;"          # or\n-H "Authorization: Bearer &lt;apiKey&gt;"  # or\n?apiKey=&lt;apiKey&gt;`)}
        <table><thead><tr><th>Access</th><th>Routes</th></tr></thead><tbody>
          <tr><td class="no">Public (no token)</td><td><code>/login</code>, <code>/health</code>, <code>/</code> (this documentation), <code>/qr</code>, <code>/dashboard</code>, <code>/docs/images/*.svg</code></td></tr>
          <tr><td class="yes">Token required</td><td><code>/bank/api/checkblance</code>, <code>/ministatement</code>, <code>/history</code>, <code>/export.csv</code>, <code>/status</code>, <code>/docs</code>, <code>/logout</code> (and all short aliases)</td></tr>
          <tr><td class="no">401 UNAUTHORIZED</td><td>Missing, invalid or revoked token · optional <code>API_KEY</code> works as an admin bypass</td></tr>
        </tbody></table>
        <p style="margin-top:12px"><strong>User separation:</strong> each login creates <code>usr_&lt;48 hex&gt;</code>; <code>/history</code> and <code>/export.csv</code> return only that user's records. <code>/logout</code> revokes the calling user's tokens and deletes the WhatsApp session while preserving payment records; other users' tokens keep working.</p>
      </section>

      <section id="quickstart">
        <h2><span class="num">03</span> Quickstart (curl)</h2>
        <p>On Windows PowerShell, <code>curl</code> is an alias for <code>Invoke-WebRequest</code> — use <code>curl.exe</code> as shown below.</p>
        <h3>1 · Login — get inline QR + your unique token</h3>
        ${codeBlock('login', `curl.exe ${LIVE_URL}/login`)}
        <h3>2 · Save the returned apiKey and call protected endpoints</h3>
        ${codeBlock('protected', `$key = "&lt;96-character-apiKey-from-step-1&gt;"\ncurl.exe -H "x-api-key: $key" ${LIVE_URL}/bank/api/checkblance\ncurl.exe -H "x-api-key: $key" ${LIVE_URL}/bank/api/ministatement\ncurl.exe -H "x-api-key: $key" "${LIVE_URL}/bank/api/history?type=balance&amp;limit=10"\ncurl.exe -H "x-api-key: $key" -o sbi-records.csv ${LIVE_URL}/bank/api/export.csv`)}
        <h3>3 · Scan the QR in WhatsApp → Linked Devices → Link a Device</h3>
        <p>Status becomes <code>connected: true</code> on <code>/bank/api/status</code>. Call <code>/logout</code> with your token to revoke it and create a fresh session via <code>/login</code>.</p>
      </section>

      <section id="endpoints">
        <h2><span class="num">04</span> Endpoint Reference</h2>
        <p>All endpoints accept <strong>GET or POST</strong>; every path has a <code>/bank/api/*</code> canonical form and a short alias.</p>
        <table><thead><tr><th>Canonical URL</th><th>Aliases</th><th>Token</th><th>Description</th></tr></thead><tbody>
          <tr><td><code>/bank/api/login</code></td><td><code>/login</code></td><td class="no">No</td><td>New session + inline QR PNG data URL + unique opaque 96-char API token</td></tr>
          <tr><td><code>/bank/api/logout</code></td><td><code>/logout</code></td><td class="yes">Yes</td><td>Delete old WhatsApp session &amp; chat data, revoke user token(s), keep payment Excel/D1 records</td></tr>
          <tr><td><code>/bank/api/checkblance</code></td><td><code>/checkblance</code>, <code>/checkbalance</code></td><td class="yes">Yes</td><td>Send <code>Get Balance??</code> to SBI, return exact balance JSON &amp; save to D1 for this user</td></tr>
          <tr><td><code>/bank/api/ministatement</code></td><td><code>/ministatement</code>, <code>/getministatement</code>, <code>/mini-statement</code></td><td class="yes">Yes</td><td>Send <code>Get Mini Statement??</code> (<code>98</code> alias), return parsed transactions + statement &amp; save to D1</td></tr>
          <tr><td><code>/bank/api/history</code></td><td><code>/history</code></td><td class="yes">Yes</td><td>This user's D1 records — <code>?type=balance|statement&amp;limit=&amp;offset=</code></td></tr>
          <tr><td><code>/bank/api/export.csv</code></td><td><code>/export.csv</code></td><td class="yes">Yes</td><td>Excel-compatible CSV (UTF-8 BOM) of this user's payment records</td></tr>
          <tr><td><code>/bank/api/status</code></td><td><code>/status</code></td><td class="yes">Yes</td><td>WhatsApp connection status via backend</td></tr>
          <tr><td><code>/bank/api/docs</code></td><td><code>/docs</code></td><td class="yes">Yes</td><td>Machine-readable JSON endpoint reference</td></tr>
          <tr><td><code>/health</code></td><td>—</td><td class="no">No</td><td>Worker health check</td></tr>
          <tr><td><code>/</code>, <code>/qr</code>, <code>/dashboard</code></td><td>—</td><td class="no">No</td><td>This documentation-only homepage (<code>/?format=json</code> returns JSON index)</td></tr>
        </tbody></table>
        <h3>Error codes</h3>
        <table><thead><tr><th>HTTP</th><th>Code</th><th>When</th></tr></thead><tbody>
          <tr><td><span class="err">401</span></td><td><code>UNAUTHORIZED</code></td><td>Missing, invalid or revoked login token / wrong admin key</td></tr>
          <tr><td><span class="err">404</span></td><td><code>NOT_FOUND</code></td><td>Unknown route</td></tr>
          <tr><td><span class="err">502</span></td><td><code>BACKEND_UNAVAILABLE</code></td><td>Node backend offline or tunnel timeout</td></tr>
          <tr><td><span class="err">503</span></td><td><code>BACKEND_NOT_CONFIGURED</code></td><td><code>BACKEND_URL</code> secret not set</td></tr>
        </tbody></table>
      </section>

      <section id="responses">
        <h2><span class="num">05</span> Example JSON Responses</h2>
        <details open><summary>GET /login — inline QR + opaque token</summary>
${codeBlock('login-json', `{\n  "success": true,\n  "status": "qr_generated",\n  "qr": "data:image/png;base64,...",\n  "display": "inline",\n  "downloadable": false,\n  "webUrl": "${LIVE_URL}",\n  "excelPreserved": true,\n  "worker": true,\n  "apiKey": "9f1c...&lt;96 random hex chars&gt;",\n  "token": "9f1c...&lt;same token&gt;",\n  "tokenType": "opaque",\n  "tokenLength": 96,\n  "userId": "usr_&lt;48 random hex chars&gt;",\n  "authorization": "Send \\"x-api-key: &lt;apiKey&gt;\\" or \\"Authorization: Bearer &lt;apiKey&gt;\\" on every API request."\n}`)}
        </details>
        <details><summary>GET /bank/api/checkblance — exact SBI balance</summary>
${codeBlock('balance-json', `{\n  "success": true,\n  "type": "balance",\n  "account": "xxx888",\n  "balance": "0.00",\n  "currency": "INR",\n  "message": "Dear Customer,\\n\\nAvailable Balance in A/c xxx888: Rs. *0.00*",\n  "sentMessage": "Get Balance??",\n  "userId": "usr_...",\n  "recordId": 1\n}`)}
        </details>
        <details><summary>GET /bank/api/ministatement — full statement</summary>
${codeBlock('statement-json', `{\n  "success": true,\n  "type": "statement",\n  "account": "xxx888",\n  "balance": "0.00",\n  "currency": "INR",\n  "transactions": [\n    { "date": "24/12/2026", "amount": "626.03", "type": "DR", "narration": "BY TRFR" }\n  ],\n  "statement": "25/12/2026, 22:15\\nAvailable Balance in A/c xxx888: Rs. 0.00\\n24/12/2026: 626.03 DR,BY TRFR",\n  "sentMessage": "Get Mini Statement??",\n  "userId": "usr_...",\n  "recordId": 2\n}`)}
        </details>
        <details><summary>401 UNAUTHORIZED</summary>
${codeBlock('error-json', `{\n  "success": false,\n  "error": {\n    "code": "UNAUTHORIZED",\n    "message": "Missing or invalid API key. Call /login first to obtain a new token."\n  }\n}`)}
        </details>
      </section>

      <section id="statement">
        <h2><span class="num">06</span> Get Mini Statement Feature</h2>
        <p>The Worker sends <code>Get Mini Statement??</code> (short alias <code>98</code>) to SBI's WhatsApp bot and turns the raw reply into structured <code>transactions[]</code> plus the exact <code>statement</code> text.</p>
        <div class="figure">${STATEMENT_SVG}<div class="figcap">API call → WhatsApp send → SBI reply → JSON parser → per-user D1 + Excel CSV</div></div>
        <table style="margin-top:14px"><thead><tr><th>Field</th><th>Meaning</th></tr></thead><tbody>
          <tr><td><code>transactions[].date</code></td><td>Transaction date as reported by SBI (<code>DD/MM/YYYY</code>)</td></tr>
          <tr><td><code>transactions[].amount</code></td><td>Amount in INR as a string (keeps exact decimals)</td></tr>
          <tr><td><code>transactions[].type</code></td><td><code>DR</code> = debit · <code>CR</code> = credit</td></tr>
          <tr><td><code>transactions[].narration</code></td><td>Description from the bank (e.g. <code>BY TRFR</code>)</td></tr>
          <tr><td><code>statement</code></td><td>Full raw multi-line WhatsApp reply</td></tr>
          <tr><td><code>recordId</code></td><td>Row id in D1 — query via <code>/history</code> or download via <code>/export.csv</code></td></tr>
        </tbody></table>
      </section>

      <section id="d1">
        <h2><span class="num">07</span> Cloudflare D1 &amp; Excel Export</h2>
        <p>Defined in <a href="${REPO_URL}/blob/main/schema.sql" target="_blank" rel="noopener"><code>schema.sql</code></a>; auto-created on first use. <code>/history</code> and <code>/export.csv</code> are always filtered by the authenticated user's <code>user_id</code>.</p>
        <div class="grid2">
          <div class="box"><h4>auth_tokens</h4><table><tbody>
            <tr><td><code>id</code></td><td>INTEGER PK</td></tr>
            <tr><td><code>token_hash</code></td><td>SHA-256 hex (unique) — raw token never stored</td></tr>
            <tr><td><code>user_id</code></td><td><code>usr_&lt;48 hex&gt;</code></td></tr>
            <tr><td><code>created_at</code> / <code>last_used_at</code></td><td>ISO timestamps</td></tr>
            <tr><td><code>revoked</code></td><td><code>1</code> after <code>/logout</code></td></tr>
          </tbody></table></div>
          <div class="box"><h4>sbi_records</h4><table><tbody>
            <tr><td><code>id</code></td><td>INTEGER PK → <code>recordId</code></td></tr>
            <tr><td><code>user_id</code></td><td>Isolates records per login</td></tr>
            <tr><td><code>type</code></td><td><code>balance</code> | <code>statement</code></td></tr>
            <tr><td><code>account</code>, <code>balance</code>, <code>currency</code></td><td>Parsed balance fields</td></tr>
            <tr><td><code>transactions</code>, <code>message</code>, <code>statement</code></td><td>Full SBI replies</td></tr>
            <tr><td><code>created_at</code></td><td>ISO timestamp</td></tr>
          </tbody></table></div>
        </div>
        <p style="margin-top:12px">CSV export includes a <strong>UTF-8 BOM</strong> so Excel opens Indian currency/text correctly; payment records <strong>survive <code>/logout</code></strong>.</p>
      </section>

      <section id="deploy">
        <h2><span class="num">08</span> Deploy &amp; Configuration</h2>
        <p>Clone the repository, create D1, set secrets and deploy with Wrangler:</p>
        ${codeBlock('deploy', `git clone ${REPO_URL}\ncd SBI-balance-API\nnpm install\nnpx wrangler login\nnpx wrangler d1 create sbi-records\n# set database_id in wrangler.toml, then:\nnpx wrangler d1 execute sbi-records --remote --file=./schema.sql\nnpx wrangler secret put BACKEND_URL        # public Cloudflare Tunnel to Node 8081\nnpx wrangler secret put BACKEND_API_KEY    # optional\nnpx wrangler secret put API_KEY            # optional admin bypass\nnpm run deploy`)}
        <table><thead><tr><th>Variable</th><th>Required</th><th>Purpose</th></tr></thead><tbody>
          <tr><td><code>BACKEND_URL</code></td><td class="yes">Yes</td><td>Public URL of the self-hosted Node SBI Blance API (Baileys session)</td></tr>
          <tr><td><code>BACKEND_API_KEY</code></td><td class="no">Optional</td><td>Sent as <code>x-api-key</code> to the Node backend</td></tr>
          <tr><td><code>API_KEY</code></td><td class="no">Optional</td><td>Admin key that bypasses login tokens</td></tr>
          <tr><td><code>DB</code></td><td class="yes">Yes</td><td>D1 binding <code>sbi-records</code> in <code>wrangler.toml</code></td></tr>
        </tbody></table>
        <p style="margin-top:10px">Tests: <code>npm test</code> (14 tests, mocked <code>fetch</code> + mock D1, no Cloudflare account needed). Regenerate diagrams: <code>node scripts/write-diagrams.js</code>.</p>
      </section>

      <section id="security">
        <h2><span class="num">09</span> Security Notes</h2>
        <ul>
          <li><strong>CSPRNG entropy:</strong> tokens are 48 bytes from <code>crypto.getRandomValues</code> (96 hex chars, 384 bits) — unguessable and <strong>not decodable</strong> (no JWT/base64 payload).</li>
          <li><strong>Hash-only storage:</strong> D1 <code>auth_tokens</code> stores only <code>SHA-256(token)</code> via <code>crypto.subtle.digest</code>; a database leak never exposes working tokens.</li>
          <li><strong>Per-user isolation:</strong> every login has its own <code>userId</code>; history and CSV never mix users' payment data.</li>
          <li><strong>Revocation &amp; rotation:</strong> <code>/logout</code> revokes that user's tokens immediately without touching payment records.</li>
          <li><strong>Zero credential persistence:</strong> no banking PINs/passwords are stored; WhatsApp pairing state stays in the self-hosted Node backend's SQLite session.</li>
          <li><strong>Optional admin key:</strong> set <code>API_KEY</code> for maintenance access; otherwise every protected call requires a login token.</li>
        </ul>
      </section>
    </main>
  </div>
</div>

<footer>
  <div class="wrap">
    N1LUX · SBI Blance API — Documentation-only homepage ·
    <a href="${REPO_URL}" target="_blank" rel="noopener">${REPO_URL}</a> ·
    <a href="${LIVE_URL}" target="_blank" rel="noopener">${LIVE_URL}</a>
  </div>
</footer>
<script>
document.querySelectorAll('[data-copy]').forEach(function(btn){
  btn.addEventListener('click', function(){
    var code = btn.parentElement.querySelector('pre code');
    if (!code) return;
    var text = code.innerText.replace(/^\\s+|\\s+$/g, '');
    navigator.clipboard.writeText(text).then(function(){
      btn.textContent = 'Copied!';
      setTimeout(function(){ btn.textContent = 'Copy'; }, 1400);
    });
  });
});
</script>
</body>
</html>`;
}
