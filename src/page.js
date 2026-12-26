const DASHBOARD_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>N1LUX · SBI Blance API (Cloudflare Worker)</title>
  <style>
    :root { --cyan:#00D4FF; --bg:#060B18; --card:rgba(14,25,44,.78); --border:rgba(0,212,255,.22); --text:#E8F4FF; --muted:#8AA6C1; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:radial-gradient(1000px 600px at 80% -10%,#0d2b45 0%,var(--bg) 60%); color:var(--text); min-height:100vh; padding:24px; }
    .wrap { max-width:980px; margin:0 auto; }
    header { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:24px; }
    h1 { margin:0; font-size:24px; letter-spacing:.4px; }
    h1 span { color:var(--cyan); }
    .badge { padding:8px 14px; border:1px solid var(--border); border-radius:999px; background:var(--card); font-size:13px; color:var(--muted); }
    .badge.on { color:#5AF59B; border-color:rgba(90,245,155,.35); }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:18px; }
    .card { background:var(--card); border:1px solid var(--border); border-radius:18px; padding:20px; backdrop-filter:blur(14px); box-shadow:0 18px 40px rgba(0,0,0,.35); }
    h2 { margin:0 0 14px; font-size:16px; color:var(--cyan); }
    .qrbox { min-height:260px; display:grid; place-items:center; background:rgba(3,8,18,.6); border:1px dashed var(--border); border-radius:14px; }
    .qrbox img { width:240px; height:240px; border-radius:12px; background:#fff; display:block; }
    .hint { color:var(--muted); font-size:13px; margin:12px 0 0; line-height:1.5; }
    button { background:linear-gradient(135deg,#00D4FF,#0088CC); color:#04121F; border:0; border-radius:10px; padding:11px 16px; font-weight:700; font-size:14px; cursor:pointer; margin:4px 6px 4px 0; }
    button.secondary { background:transparent; color:var(--text); border:1px solid var(--border); }
    button:disabled { opacity:.5; cursor:not-allowed; }
    pre { background:rgba(2,6,14,.85); border:1px solid var(--border); border-radius:12px; padding:14px; overflow:auto; max-height:340px; font-size:12.5px; line-height:1.5; color:#BFE9FF; margin:12px 0 0; white-space:pre-wrap; word-break:break-word; }
    .row { display:flex; flex-wrap:wrap; gap:8px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>N1LUX <span>SBI Blance API</span> · Cloudflare Worker</h1>
      <div id="statusBadge" class="badge">Status: loading…</div>
    </header>
    <div class="grid">
      <section class="card">
        <h2>WhatsApp Login · New QR</h2>
        <div id="qrbox" class="qrbox"><span class="hint">Click “Generate New QR” to create a fresh session</span></div>
        <p class="hint">Scan in WhatsApp → Linked Devices → Link a Device. The QR is shown inline (not downloadable). After scanning, status becomes <b>connected</b> and a new session is created.</p>
        <div class="row">
          <button id="btnLogin">Generate New QR</button>
          <button id="btnLogout" class="secondary">Logout (keep Payments Excel)</button>
        </div>
      </section>
      <section class="card">
        <h2>SBI Balance &amp; Mini Statement</h2>
        <div class="row">
          <button id="btnBalance">Check Balance</button>
          <button id="btnStatement">Get Mini Statement</button>
          <button id="btnHistory" class="secondary">Payment History</button>
        </div>
        <pre id="output">Ready. Generate a QR or call the API directly.</pre>
      </section>
    </div>
  </div>
  <script>
    const out = document.getElementById('output');
    const badge = document.getElementById('statusBadge');
    const qrbox = document.getElementById('qrbox');
    let poll = null;

    function show(data) {
      out.textContent = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    }
    async function call(path, options = {}) {
      try {
        const res = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
        const data = await res.json().catch(() => ({ error: 'Non-JSON response' }));
        show(data);
        return data;
      } catch (err) {
        show({ success: false, error: err.message });
        return null;
      }
    }
    function setStatus(status, connected) {
      badge.textContent = 'Status: ' + status;
      badge.className = connected ? 'badge on' : 'badge';
    }
    async function refreshStatus() {
      const data = await fetch('/bank/api/status').then(r => r.json()).catch(() => null);
      const status = data?.data?.status || data?.status || 'disconnected';
      const connected = Boolean(data?.data?.connected ?? data?.connected);
      setStatus(status, connected);
      return connected;
    }
    async function startPolling() {
      if (poll) clearInterval(poll);
      poll = setInterval(async () => {
        if (await refreshStatus()) {
          clearInterval(poll);
          poll = null;
          out.textContent = 'WhatsApp connected! You can now call Check Balance / Get Mini Statement.';
        }
      }, 2000);
    }
    document.getElementById('btnLogin').onclick = async () => {
      out.textContent = 'Generating new QR…';
      const data = await call('/login', { method: 'POST', body: '{}' });
      if (data?.qr) {
        qrbox.innerHTML = '';
        const img = document.createElement('img');
        img.src = data.qr;
        img.alt = 'WhatsApp pairing QR code';
        qrbox.appendChild(img);
        setStatus(data.status, data.connected);
        startPolling();
      }
    };
    document.getElementById('btnLogout').onclick = async () => {
      const data = await call('/logout', { method: 'POST', body: '{}' });
      if (data?.success) {
        qrbox.innerHTML = '<span class="hint">Logged out. Payments Excel preserved.</span>';
        setStatus('disconnected', false);
        if (poll) { clearInterval(poll); poll = null; }
      }
    };
    document.getElementById('btnBalance').onclick = () => call('/bank/api/checkblance', { method: 'POST', body: '{}' });
    document.getElementById('btnStatement').onclick = () => call('/bank/api/ministatement', { method: 'POST', body: '{}' });
    document.getElementById('btnHistory').onclick = () => call('/bank/api/history');
    refreshStatus();
  </script>
</body>
</html>`;

export function dashboardPage() {
  return DASHBOARD_HTML;
}
