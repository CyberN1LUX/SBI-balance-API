// Self-contained SVG illustrations for the documentation homepage.
// Single source of truth: embedded inline by src/page.js and also saved as
// docs/images/*.svg for GitHub README rendering.

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const DEFS = `<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#060B18"/><stop offset="100%" stop-color="#0B1730"/>
  </linearGradient>
  <linearGradient id="card" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#122342" stop-opacity="0.95"/>
    <stop offset="100%" stop-color="#0A1428" stop-opacity="0.95"/>
  </linearGradient>
  <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="#00D4FF"/><stop offset="100%" stop-color="#4C8DFF"/>
  </linearGradient>
  <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
    <path d="M 0 0 L 10 5 L 0 10 z" fill="#00D4FF"/>
  </marker>
</defs>`;

const STYLE = `<style>
  text { font-family: Segoe UI, Inter, system-ui, -apple-system, sans-serif; }
  .t { fill: #E9F4FF; font-size: 15px; font-weight: 600; }
  .s { fill: #93AACB; font-size: 12px; }
  .c { fill: #00D4FF; font-size: 12px; font-weight: 600; }
  .h { fill: #F2F8FF; font-size: 20px; font-weight: 700; }
  .lbl { fill: #00D4FF; font-size: 11px; font-weight: 600; }
  .box { fill: url(#card); stroke: #1E3A63; stroke-width: 1.5; }
  .hi { stroke: #00D4FF; stroke-width: 1.7; }
  .line { stroke: #00D4FF; stroke-width: 2; fill: none; marker-end: url(#arrow); }
</style>`;

function box(x, y, w, h, title, lines, highlight = false) {
  const body = lines.map((line, i) =>
    `<text x="${x + w / 2}" y="${y + 52 + i * 20}" text-anchor="middle" class="s">${esc(line)}</text>`
  ).join('');
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" class="box ${highlight ? 'hi' : ''}"/>
    <rect x="${x}" y="${y}" width="${w}" height="4" rx="2" fill="url(#accent)"/>
    <text x="${x + w / 2}" y="${y + 30}" text-anchor="middle" class="t">${esc(title)}</text>${body}`;
}

function arrow(x1, y1, x2, y2, label, lx, ly) {
  return `<path d="M ${x1} ${y1} L ${x2} ${y2}" class="line"/>
    ${label ? `<text x="${lx}" y="${ly}" text-anchor="middle" class="lbl">${esc(label)}</text>` : ''}`;
}

export const OVERVIEW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 430" role="img" aria-label="SBI Blance API architecture diagram">
${DEFS}${STYLE}
<rect width="1200" height="430" rx="18" fill="url(#bg)"/>
<text x="36" y="44" class="h">N1LUX &#183; SBI Blance API &#8212; Edge Architecture</text>
<text x="36" y="66" class="s">Same WhatsApp session across Cloudflare Workers and the self-hosted Node/Baileys backend</text>
${box(30, 110, 170, 110, 'Browser / curl', ['GET|POST /bank/api/*', 'x-api-key token'])}
${box(260, 110, 210, 110, 'Cloudflare Worker', ['Endpoint router', 'Opaque token auth'], true)}
${box(530, 110, 210, 110, 'Node Backend', ['Express + Baileys', 'Session SQLite'], true)}
${box(800, 110, 165, 110, 'WhatsApp', ['Linked device', 'Baileys socket'])}
${box(1025, 110, 145, 110, 'SBI Bot', ['+91 90226 90226', 'Balance / Mini'], true)}
${arrow(202, 165, 256, 165, 'HTTPS', 229, 150)}
${arrow(472, 165, 526, 165, 'BACKEND_URL', 499, 150)}
${arrow(742, 165, 796, 165, 'send', 769, 150)}
${arrow(967, 165, 1021, 165, 'reply', 994, 150)}
${box(260, 285, 210, 90, 'Cloudflare D1', ['auth_tokens (SHA-256)', 'sbi_records (per user)'])}
${box(530, 285, 210, 90, 'Payments Excel', ['CSV with UTF-8 BOM', 'Preserved on /logout'])}
${arrow(365, 222, 365, 281, 'hash + save', 425, 256)}
${arrow(635, 222, 635, 281, 'export', 690, 256)}
<text x="36" y="408" class="s">Live: https://nixpay.n1lux.in   &#183;   Repo: https://github.com/CyberN1LUX/SBI-balance-API</text>
</svg>`;

export const TOKEN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 380" role="img" aria-label="Opaque login token authentication flow">
${DEFS}${STYLE}
<rect width="1200" height="380" rx="18" fill="url(#bg)"/>
<text x="36" y="44" class="h">Opaque Login Token Authentication</text>
<text x="36" y="66" class="s">96 random hex characters (384 bits) &#183; not a JWT &#183; only SHA-256 hash stored in D1</text>
${box(30, 110, 240, 130, '1 - GET /login', ['Inline QR PNG data URL', 'apiKey: 96 hex chars', 'userId: usr_<48 hex>'], true)}
${box(330, 110, 240, 130, '2 - Send token', ['x-api-key: <apiKey>', 'or Bearer <apiKey>', 'or ?apiKey=<apiKey>'])}
${box(630, 110, 240, 130, '3 - Verify in D1', ['SHA-256(token)', 'auth_tokens lookup', 'revoked = 0'], true)}
${box(930, 110, 240, 130, '4 - Isolated user', ['Records tagged userId', '/history + /export.csv', '/logout revokes token'])}
${arrow(272, 175, 326, 175, 'copy', 299, 160)}
${arrow(572, 175, 626, 175, 'hash', 599, 160)}
${arrow(872, 175, 926, 175, 'allow', 899, 160)}
<rect x="30" y="285" width="1140" height="62" rx="12" class="box"/>
<text x="52" y="312" class="c">Public (no token):</text>
<text x="200" y="312" class="s">/login &#183; /health &#183; / (this documentation) &#183; /docs/images/*.svg</text>
<text x="52" y="335" class="c">Protected (token required):</text>
<text x="255" y="335" class="s">/checkblance &#183; /ministatement &#183; /history &#183; /export.csv &#183; /status &#183; /docs &#183; /logout  &#8594;  401 UNAUTHORIZED if missing/invalid</text>
</svg>`;

export const STATEMENT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 340" role="img" aria-label="Get Mini Statement flow">
${DEFS}${STYLE}
<rect width="1200" height="340" rx="18" fill="url(#bg)"/>
<text x="36" y="44" class="h">Get Mini Statement &amp; Balance &#8212; End-to-End Flow</text>
<text x="36" y="66" class="s">Exact SBI WhatsApp replies parsed into clean JSON, then saved to D1 under the authenticated user</text>
${box(30, 105, 205, 115, 'API Call', ['/bank/api/ministatement', '/bank/api/checkblance', 'with x-api-key'], true)}
${box(295, 105, 205, 115, 'WhatsApp Send', ['Get Mini Statement??', 'alias: 98', 'Get Balance??'])}
${box(560, 105, 205, 115, 'SBI Reply', ['Last transactions', '+ Available Balance'], true)}
${box(825, 105, 175, 115, 'JSON Parser', ['transactions[]', 'statement / message'])}
${box(1060, 105, 110, 115, 'D1 + CSV', ['Per user', 'Excel BOM'])}
${arrow(237, 162, 291, 162, 'auth', 264, 147)}
${arrow(502, 162, 556, 162, 'Baileys', 529, 147)}
${arrow(767, 162, 821, 162, 'text', 794, 147)}
${arrow(1002, 162, 1056, 162, 'save', 1029, 147)}
<rect x="30" y="260" width="1140" height="50" rx="12" class="box"/>
<text x="52" y="290" class="s">Response includes exact SBI text:  Dear Customer, Available Balance in A/c xxx888: Rs. *0.00*   &#183;   Statements survive /logout (payment data is never deleted)</text>
</svg>`;

export const DIAGRAMS = {
  'docs-overview.svg': OVERVIEW_SVG,
  'docs-token-flow.svg': TOKEN_SVG,
  'docs-statement-flow.svg': STATEMENT_SVG,
};
