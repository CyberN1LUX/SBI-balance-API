import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { handleRequest } from '../src/worker.js';

class D1Stub {
  constructor() {
    this.rows = [];
    this.nextId = 1;
  }

  prepare(sql) {
    const db = this;
    return {
      bind: (...params) => ({
        async run() {
          if (/CREATE TABLE|DELETE FROM/.test(sql)) return { meta: { changes: 0 } };
          if (/INSERT INTO/.test(sql)) {
            const row = {
              id: db.nextId++,
              type: params[0], status: params[1], recipient: params[2], sender: params[3],
              trigger: params[4], account: params[5], balance: params[6], currency: params[7],
              transactions: params[8], message: params[9], statement: params[10],
              raw_messages: params[11], error: params[12], created_at: params[13],
            };
            db.rows.push(row);
            return { meta: { changes: 1, last_row_id: row.id } };
          }
          return { meta: { changes: 0 } };
        },
        async all() {
          return { results: db._select(sql, params) };
        },
        async first() {
          return { count: db._select(sql, params).length };
        },
      }),
      async run() {
        return { meta: { changes: 0 } };
      },
    };
  }

  _select(sql, params) {
    let rows = [...this.rows].reverse();
    if (/WHERE type = \?/.test(sql)) rows = rows.filter(row => row.type === params[0]);
    if (/LIMIT \? OFFSET \?/.test(sql)) {
      const limit = Number(params[params.length - 2]) || 100;
      const offset = Number(params[params.length - 1]) || 0;
      return rows.slice(offset, offset + limit);
    }
    return rows;
  }
}

const calls = [];
const fetchImpl = async (url, init = {}) => {
  const parsed = new URL(url);
  calls.push({ path: parsed.pathname, method: init.method || 'GET', body: init.body });
  const json = (data, status = 200) => new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

  switch (parsed.pathname) {
    case '/bank/api/login':
      return json({ status: 'qr_generated', connected: false, qr: 'data:image/png;base64,QRDATA', instructions: 'Scan QR' });
    case '/bank/api/logout':
      return json({ status: 'disconnected', connected: false, sessionDeleted: true, oldDataDeleted: true });
    case '/bank/api/checkblance':
      return json({
        success: true,
        type: 'balance',
        account: 'xxx888',
        balance: '0.00',
        message: 'Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*',
        sentMessage: 'Get Balance??',
      });
    case '/bank/api/ministatement':
      return json({
        success: true,
        type: 'ministatement',
        account: 'xxx888',
        balance: '0.00',
        transactions: [{ date: '24/12/2026', amount: '626.03', type: 'DR', narration: 'BY TRFR' }],
        statement: '25/12/2026, 22:15\nAvailable Balance in A/c xxx888: Rs. 0.00\n24/12/2026: 626.03 DR,BY TRFR',
        sentMessage: 'Get Mini Statement??',
      });
    case '/bank/api/status':
      return json({ success: true, data: { status: 'connected', connected: true, account: { jid: '919334120372:4@s.whatsapp.net' } } });
    default:
      return json({ success: false, error: { code: 'NOT_FOUND', message: 'Backend route not found' } }, 404);
  }
};

const db = new D1Stub();
const env = { BACKEND_URL: 'http://localhost:8081', DB: db };
const request = (path, options = {}) => new Request(`https://sbi.example.workers.dev${path}`, options);
const call = (path, options = {}) => handleRequest(request(path, options), env, { fetchImpl });

test('GET /health reports Worker status', async () => {
  const res = await call('/health');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.status, 'connected');
});

test('GET / returns JSON for API calls and HTML dashboard for browsers', async () => {
  const apiRes = await call('/');
  const apiBody = await apiRes.json();
  assert.equal(apiBody.service, 'SBI Blance API (Cloudflare Worker)');
  assert.ok(apiBody.endpoints.includes('/bank/api/checkblance'));

  const htmlRes = await call('/', { headers: { Accept: 'text/html' } });
  const text = await htmlRes.text();
  assert.match(text, /<title>N1LUX · SBI Blance API/);
  assert.match(text, /Generate New QR/);
});

test('GET /qr serves the inline QR web page', async () => {
  const res = await call('/qr');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /img\.src = data\.qr/);
});

test('GET /login returns new inline QR and forwards to backend', async () => {
  const res = await call('/login');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.status, 'qr_generated');
  assert.equal(body.qr, 'data:image/png;base64,QRDATA');
  assert.equal(body.display, 'inline');
  assert.equal(body.downloadable, false);
  assert.equal(body.webUrl, 'https://sbi.example.workers.dev');
  assert.equal(calls.at(-1).path, '/bank/api/login');
});

test('GET /logout deletes WhatsApp session but preserves payment records', async () => {
  await call('/bank/api/checkblance');
  const before = (await (await call('/bank/api/history')).json()).total;
  assert.equal(before, 1);

  const res = await call('/logout');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.sessionDeleted, true);
  assert.equal(body.excelPreserved, true);
  assert.equal(calls.at(-1).path, '/bank/api/logout');

  const after = (await (await call('/bank/api/history')).json()).total;
  assert.equal(after, 1);
});

test('GET /bank/api/checkblance returns exact balance and saves to D1', async () => {
  const res = await call('/bank/api/checkblance');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.account, 'xxx888');
  assert.equal(body.balance, '0.00');
  assert.equal(body.message, 'Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*');
  assert.ok(body.recordId > 0);
});

test('GET /ministatement alias returns full statement JSON', async () => {
  const res = await call('/ministatement');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.transactions.length, 1);
  assert.equal(body.transactions[0].amount, '626.03');
  assert.match(body.statement, /626\.03 DR,BY TRFR/);
});

test('GET /bank/api/history filters stored payment records', async () => {
  const res = await call('/bank/api/history?type=statement');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.ok(body.total >= 1);
  assert.ok(body.records.every(row => row.type === 'statement'));
});

test('GET /bank/api/export.csv returns Excel-compatible CSV', async () => {
  const res = await call('/bank/api/export.csv');
  const bytes = new Uint8Array(await res.arrayBuffer());
  const csv = new TextDecoder().decode(bytes);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type'), /text\/csv/);
  assert.deepEqual([...bytes.slice(0, 3)], [0xEF, 0xBB, 0xBF]); // UTF-8 BOM for Excel
  assert.match(csv, /^id,type,status,recipient/);
  assert.match(csv, /Available Balance in A\/c xxx888: Rs\. \*0\.00\*/);
});

test('GET /bank/api/status and /bank/api/docs work', async () => {
  const status = await (await call('/bank/api/status')).json();
  assert.equal(status.data.connected, true);
  assert.equal(status.data.mode, 'cloudflare-worker');

  const docs = await (await call('/bank/api/docs')).json();
  const paths = docs.data.endpoints.map(item => item.path);
  assert.ok(paths.includes('/bank/api/checkblance'));
  assert.ok(paths.includes('/bank/api/login'));
});

test('API_KEY protects API routes when configured', async () => {
  const securedEnv = { ...env, API_KEY: 'secret-key' };
  const denied = await handleRequest(request('/bank/api/checkblance'), securedEnv, { fetchImpl });
  assert.equal(denied.status, 401);
  assert.equal((await denied.json()).error.code, 'UNAUTHORIZED');

  const allowed = await handleRequest(
    request('/bank/api/checkblance', { headers: { 'x-api-key': 'secret-key' } }),
    securedEnv,
    { fetchImpl },
  );
  assert.equal(allowed.status, 200);
});

test('OPTIONS returns CORS headers and unknown routes return JSON 404', async () => {
  const opt = await call('/bank/api/checkblance', { method: 'OPTIONS' });
  assert.equal(opt.status, 204);
  assert.ok(opt.headers.get('Access-Control-Allow-Origin'));

  const missing = await call('/bank/api/unknown');
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error.code, 'NOT_FOUND');
});

test('default Worker export delegates to handleRequest', async () => {
  const res = await worker.fetch(request('/health'), env);
  assert.equal(res.status, 200);
});
