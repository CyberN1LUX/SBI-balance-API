import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { handleRequest } from '../src/worker.js';

class D1Stub {
  constructor() {
    this.rows = [];
    this.tokens = [];
    this.nextId = 1;
    this.nextTokenId = 1;
  }

  prepare(sql) {
    const db = this;
    return {
      bind: (...params) => ({
        async run() {
          if (/INSERT INTO auth_tokens/.test(sql)) {
            db.tokens.push({
              id: db.nextTokenId++,
              token_hash: params[0],
              user_id: params[1],
              created_at: params[2],
              last_used_at: null,
              revoked: 0,
            });
            return { meta: { changes: 1 } };
          }
          if (/UPDATE auth_tokens SET revoked/.test(sql)) {
            let changes = 0;
            for (const token of db.tokens) {
              if (token.user_id === params[0] && token.revoked === 0) {
                token.revoked = 1;
                changes += 1;
              }
            }
            return { meta: { changes } };
          }
          if (/UPDATE auth_tokens SET last_used_at/.test(sql)) {
            const token = db.tokens.find(item => item.id === params[1]);
            if (token) token.last_used_at = params[0];
            return { meta: { changes: token ? 1 : 0 } };
          }
          if (/INSERT INTO sbi_records/.test(sql)) {
            const row = {
              id: db.nextId++,
              user_id: params[0],
              type: params[1], status: params[2], recipient: params[3], sender: params[4],
              trigger: params[5], account: params[6], balance: params[7], currency: params[8],
              transactions: params[9], message: params[10], statement: params[11],
              raw_messages: params[12], error: params[13], created_at: params[14],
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
          if (/FROM auth_tokens/.test(sql)) {
            return db.tokens.find(item => item.token_hash === params[0] && item.revoked === 0) || null;
          }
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
    const hasLimit = /LIMIT \? OFFSET \?/.test(sql);
    const byUser = /user_id = \?/.test(sql);
    const byType = /type = \?/.test(sql);
    let idx = 0;
    if (byUser) {
      const userId = params[idx++];
      rows = rows.filter(row => row.user_id === userId);
    }
    if (byType) {
      const type = params[idx++];
      rows = rows.filter(row => row.type === type);
    }
    if (hasLimit) {
      const limit = Number(params[idx]) || 100;
      const offset = Number(params[idx + 1]) || 0;
      return rows.slice(offset, offset + limit);
    }
    return rows;
  }
}

const fetchImpl = async url => {
  const parsed = new URL(url);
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

async function login() {
  const res = await call('/login');
  assert.equal(res.status, 200);
  return res.json();
}

test('GET /health reports Worker status', async () => {
  const res = await call('/health');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.status, 'connected');
});

test('GET / serves documentation-only homepage with repo URL and diagrams', async () => {
  const htmlRes = await call('/');
  assert.equal(htmlRes.status, 200);
  assert.match(htmlRes.headers.get('Content-Type'), /text\/html/);
  const text = await htmlRes.text();
  assert.match(text, /<title>N1LUX · SBI Blance API — Documentation<\/title>/);
  assert.match(text, /https:\/\/github\.com\/CyberN1LUX\/SBI-balance-API/);
  assert.match(text, /https:\/\/nixpay\.n1lux\.in/);
  assert.match(text, /96-character opaque API token/);
  assert.match(text, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.doesNotMatch(text, /btnLogin|btnBalance|btnStatement/); // docs only, no interactive API buttons

  const jsonRes = await call('/?format=json');
  const apiBody = await jsonRes.json();
  assert.equal(apiBody.repository, 'https://github.com/CyberN1LUX/SBI-balance-API');
  assert.match(apiBody.auth, /opaque API key/);
});

test('GET /qr and /dashboard serve the documentation homepage', async () => {
  for (const path of ['/qr', '/dashboard']) {
    const res = await call(path);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /N1LUX · SBI Blance API — Documentation/);
  }
});

test('GET /docs/images/*.svg serves diagram assets', async () => {
  const res = await call('/docs/images/docs-overview.svg');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type'), /image\/svg\+xml/);
  assert.match(await res.text(), /Edge Architecture/);

  const missing = await call('/docs/images/not-found.svg');
  assert.equal(missing.status, 404);
});

test('POST /login issues unique opaque 96-char tokens and inline QR', async () => {
  const a = await login();
  const b = await login();
  for (const item of [a, b]) {
    assert.equal(item.status, 'qr_generated');
    assert.equal(item.qr, 'data:image/png;base64,QRDATA');
    assert.equal(item.display, 'inline');
    assert.equal(item.downloadable, false);
    assert.equal(item.tokenType, 'opaque');
    assert.equal(item.tokenLength, 96);
    assert.match(item.apiKey, /^[0-9a-f]{96}$/);
    assert.equal(item.token, item.apiKey);
    assert.doesNotMatch(item.apiKey, /\./); // no JWT segments, nothing decodable
    assert.match(item.userId, /^usr_[0-9a-f]{48}$/);
  }
  assert.notEqual(a.apiKey, b.apiKey);
  assert.notEqual(a.userId, b.userId);
  assert.ok(db.tokens.every(token => token.token_hash !== a.apiKey)); // only SHA-256 hashes stored
});

test('all protected API routes reject missing or invalid tokens', async () => {
  const protectedPaths = [
    '/bank/api/checkblance', '/ministatement', '/bank/api/history',
    '/bank/api/export.csv', '/bank/api/status', '/bank/api/docs', '/logout',
  ];
  for (const path of protectedPaths) {
    const missing = await call(path);
    assert.equal(missing.status, 401, path);
    assert.equal((await missing.json()).error.code, 'UNAUTHORIZED');
  }
  const invalid = await call('/bank/api/checkblance', { headers: { 'x-api-key': 'wrong-token' } });
  assert.equal(invalid.status, 401);
});

test('token works via x-api-key, Bearer header and query parameter', async () => {
  const { apiKey } = await login();
  const auth = { 'x-api-key': apiKey };
  const bearer = { Authorization: `Bearer ${apiKey}` };

  assert.equal((await call('/bank/api/checkblance', { headers: auth })).status, 200);
  assert.equal((await call('/bank/api/status', { headers: bearer })).status, 200);
  assert.equal((await call(`/bank/api/history?apiKey=${apiKey}`)).status, 200);
});

test('checkblance returns exact balance and stores record under the authenticated user', async () => {
  const { apiKey, userId } = await login();
  const res = await call('/bank/api/checkblance', { headers: { 'x-api-key': apiKey } });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.account, 'xxx888');
  assert.equal(body.balance, '0.00');
  assert.equal(body.message, 'Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*');
  assert.equal(body.userId, userId);
  assert.ok(body.recordId > 0);
});

test('ministatement alias returns full statement JSON', async () => {
  const { apiKey } = await login();
  const res = await call('/ministatement', { headers: { 'x-api-key': apiKey } });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.transactions.length, 1);
  assert.equal(body.transactions[0].amount, '626.03');
  assert.match(body.statement, /626\.03 DR,BY TRFR/);
});

test('users are isolated in history and Excel CSV export', async () => {
  const userA = await login();
  const userB = await login();
  await call('/bank/api/checkblance', { headers: { 'x-api-key': userA.apiKey } });
  await call('/bank/api/ministatement', { headers: { 'x-api-key': userB.apiKey } });

  const historyA = await (await call('/bank/api/history', { headers: { 'x-api-key': userA.apiKey } })).json();
  const historyB = await (await call('/bank/api/history', { headers: { 'x-api-key': userB.apiKey } })).json();
  assert.ok(historyA.records.every(row => row.userId === userA.userId && row.type === 'balance'));
  assert.ok(historyB.records.every(row => row.userId === userB.userId && row.type === 'statement'));

  const csvARes = await call('/bank/api/export.csv', { headers: { 'x-api-key': userA.apiKey } });
  const bytes = new Uint8Array(await csvARes.arrayBuffer());
  const csvA = new TextDecoder().decode(bytes);
  assert.deepEqual([...bytes.slice(0, 3)], [0xEF, 0xBB, 0xBF]); // UTF-8 BOM for Excel
  assert.match(csvA, /^id,user_id,type,status/);
  assert.ok(csvA.includes(userA.userId));
  assert.ok(!csvA.includes(userB.userId));
  assert.match(csvA, /Available Balance in A\/c xxx888: Rs\. \*0\.00\*/);
});

test('logout revokes only that user tokens and keeps payment records', async () => {
  const userA = await login();
  const userB = await login();
  await call('/bank/api/checkblance', { headers: { 'x-api-key': userA.apiKey } });
  await call('/bank/api/checkblance', { headers: { 'x-api-key': userB.apiKey } });

  const logoutRes = await call('/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': userA.apiKey },
    body: '{}',
  });
  const logout = await logoutRes.json();
  assert.equal(logoutRes.status, 200);
  assert.equal(logout.sessionDeleted, true);
  assert.equal(logout.tokenRevoked, true);
  assert.equal(logout.excelPreserved, true);

  assert.equal((await call('/bank/api/history', { headers: { 'x-api-key': userA.apiKey } })).status, 401);
  assert.equal((await call('/bank/api/history', { headers: { 'x-api-key': userB.apiKey } })).status, 200);
  const historyB = await (await call('/bank/api/history', { headers: { 'x-api-key': userB.apiKey } })).json();
  assert.equal(historyB.total, 1); // payment Excel preserved
});

test('optional admin API_KEY bypasses login tokens', async () => {
  const securedEnv = { ...env, API_KEY: 'admin-secret-key' };
  const denied = await handleRequest(request('/bank/api/checkblance'), securedEnv, { fetchImpl });
  assert.equal(denied.status, 401);
  const allowed = await handleRequest(
    request('/bank/api/checkblance', { headers: { 'x-api-key': 'admin-secret-key' } }),
    securedEnv,
    { fetchImpl },
  );
  assert.equal(allowed.status, 200);
});

test('GET /bank/api/status and /bank/api/docs describe token auth', async () => {
  const { apiKey } = await login();
  const headers = { 'x-api-key': apiKey };
  const status = await (await call('/bank/api/status', { headers })).json();
  assert.equal(status.data.connected, true);
  assert.equal(status.data.mode, 'cloudflare-worker');

  const docs = await (await call('/bank/api/docs', { headers })).json();
  assert.equal(docs.data.authentication.type, 'opaque-token');
  assert.equal(docs.data.authentication.decodable, false);
});

test('OPTIONS returns CORS headers and unknown routes return JSON 404', async () => {
  const { apiKey } = await login();
  const opt = await call('/bank/api/checkblance', { method: 'OPTIONS' });
  assert.equal(opt.status, 204);
  assert.ok(opt.headers.get('Access-Control-Allow-Origin'));

  const missing = await call('/bank/api/unknown', { headers: { 'x-api-key': apiKey } });
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error.code, 'NOT_FOUND');
});

test('default Worker export delegates to handleRequest', async () => {
  const res = await worker.fetch(request('/health'), env);
  assert.equal(res.status, 200);
});
