import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'n1lux-auth-test-'));
process.env.DATA_DIR = tmpDir;
process.env.SESSION_DB_PATH = path.join(tmpDir, 'session.db');
process.env.MESSAGES_DB_PATH = path.join(tmpDir, 'messages.db');
process.env.SBI_RECORDS_DB_PATH = path.join(tmpDir, 'sbi-records.db');
process.env.AUTH_DB_PATH = path.join(tmpDir, 'auth-tokens.db');
process.env.SBI_CSV_PATH = path.join(tmpDir, 'sbi-records.csv');
process.env.AUTO_CONNECT = 'false';
process.env.SBI_MODE = 'direct';
process.env.API_KEY = '';
process.env.LOG_LEVEL = 'silent';

const { createApp } = await import('../src/server.js');
const { config } = await import('../src/config.js');

const { app, store, bus, sbiStore, tokens, transport, sbi } = createApp();
transport.login = async () => ({
  success: true,
  status: 'qr_generated',
  connected: false,
  qr: 'data:image/png;base64,TESTQR',
});
transport.logout = async () => ({ success: true, status: 'disconnected', sessionDeleted: true, oldDataDeleted: true });
sbi.checkBalance = async ({ userId } = {}) => {
  const recordId = sbiStore.save({
    userId,
    type: 'balance',
    status: 'success',
    trigger: 'Get Balance??',
    account: 'xxx888',
    balance: '0.00',
    currency: 'INR',
    message: 'Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*',
  });
  return {
    success: true,
    type: 'balance',
    account: 'xxx888',
    balance: '0.00',
    message: 'Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*',
    userId,
    recordId,
  };
};
sbi.miniStatement = async ({ userId } = {}) => {
  const recordId = sbiStore.save({
    userId,
    type: 'statement',
    status: 'success',
    trigger: 'Get Mini Statement??',
    statement: '25/12/2026: 626.03 DR,BY TRFR',
  });
  return { success: true, type: 'statement', userId, recordId };
};

const server = await new Promise(resolve => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test.after(() => {
  server.close();
  store.close();
  sbiStore.close();
  tokens.close();
  bus.close();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // Windows may keep SQLite WAL handles briefly after close
  }
});

async function login() {
  const res = await fetch(`${baseUrl}/login`);
  assert.equal(res.status, 200);
  return res.json();
}

test('/login issues distinct opaque 96-char tokens; only SHA-256 hashes are stored', async () => {
  const a = await login();
  const b = await login();
  for (const item of [a, b]) {
    assert.equal(item.tokenType, 'opaque');
    assert.equal(item.tokenLength, 96);
    assert.match(item.apiKey, /^[0-9a-f]{96}$/);
    assert.equal(item.token, item.apiKey);
    assert.doesNotMatch(item.apiKey, /\./);
    assert.match(item.userId, /^usr_[0-9a-f]{48}$/);
    assert.equal(item.display, 'inline');
    assert.equal(item.downloadable, false);
  }
  assert.notEqual(a.apiKey, b.apiKey);
  assert.notEqual(a.userId, b.userId);
  const rows = tokens.db.prepare('SELECT token_hash FROM auth_tokens').all();
  assert.ok(rows.length >= 2);
  assert.ok(rows.every(row => row.token_hash !== a.apiKey && /^[0-9a-f]{64}$/.test(row.token_hash)));
});

test('token works via x-api-key, Bearer and query parameter', async () => {
  const { apiKey } = await login();
  assert.equal((await fetch(`${baseUrl}/bank/api/status`, { headers: { 'x-api-key': apiKey } })).status, 200);
  assert.equal((await fetch(`${baseUrl}/bank/api/status`, { headers: { Authorization: `Bearer ${apiKey}` } })).status, 200);
  assert.equal((await fetch(`${baseUrl}/bank/api/status?apiKey=${apiKey}`)).status, 200);
});

test('all protected routes require a valid token', async () => {
  for (const path of ['/bank/api/checkblance', '/ministatement', '/history', '/export.csv', '/status', '/docs', '/logout']) {
    const res = await fetch(`${baseUrl}${path}`);
    assert.equal(res.status, 401, path);
    assert.equal((await res.json()).error.code, 'UNAUTHORIZED');
  }
  assert.equal((await fetch(`${baseUrl}/bank/api/checkblance`, { headers: { 'x-api-key': 'invalid' } })).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/health`)).status, 200); // parent API health stays public
});

test('checkblance and ministatement are saved under the authenticated user', async () => {
  const a = await login();
  const b = await login();
  const balance = await (await fetch(`${baseUrl}/bank/api/checkblance`, {
    headers: { 'x-api-key': a.apiKey },
  })).json();
  const statement = await (await fetch(`${baseUrl}/bank/api/ministatement`, {
    headers: { 'x-api-key': b.apiKey },
  })).json();
  assert.equal(balance.userId, a.userId);
  assert.equal(balance.message, 'Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*');
  assert.equal(statement.userId, b.userId);
});

test('history and Excel CSV export are isolated per user', async () => {
  const a = await login();
  const b = await login();
  await sbiStore.save({ userId: a.userId, type: 'balance', status: 'success', trigger: 'Get Balance??', message: 'User A balance' });
  await sbiStore.save({ userId: b.userId, type: 'statement', status: 'success', trigger: 'Get Mini Statement??', statement: 'User B statement' });

  const historyA = await (await fetch(`${baseUrl}/bank/api/history`, { headers: { 'x-api-key': a.apiKey } })).json();
  const historyB = await (await fetch(`${baseUrl}/bank/api/history`, { headers: { 'x-api-key': b.apiKey } })).json();
  assert.ok(historyA.records.every(row => row.userId === a.userId));
  assert.ok(historyB.records.every(row => row.userId === b.userId));

  const csvRes = await fetch(`${baseUrl}/bank/api/export.csv`, { headers: { 'x-api-key': a.apiKey } });
  const bytes = new Uint8Array(await csvRes.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xEF, 0xBB, 0xBF]);
  const csv = new TextDecoder().decode(bytes);
  assert.match(csv, /^id,user_id,type,status/);
  assert.ok(csv.includes(a.userId));
  assert.ok(!csv.includes(b.userId));
});

test('logout revokes only that user tokens and preserves payment Excel', async () => {
  const a = await login();
  const b = await login();
  const csvPath = config.sbiCsvPath;
  const before = fs.readFileSync(csvPath, 'utf8');

  const logout = await (await fetch(`${baseUrl}/logout`, {
    headers: { 'x-api-key': a.apiKey },
  })).json();
  assert.equal(logout.tokenRevoked, true);
  assert.equal(logout.excelPreserved, true);
  assert.equal(fs.readFileSync(csvPath, 'utf8'), before);

  assert.equal((await fetch(`${baseUrl}/bank/api/history`, { headers: { 'x-api-key': a.apiKey } })).status, 401);
  assert.equal((await fetch(`${baseUrl}/bank/api/history`, { headers: { 'x-api-key': b.apiKey } })).status, 200);
});

test('configured admin API_KEY bypasses login tokens', async () => {
  config.apiKey = 'admin-secret-key';
  try {
    assert.equal((await fetch(`${baseUrl}/bank/api/checkblance`)).status, 401);
    const res = await fetch(`${baseUrl}/bank/api/checkblance`, { headers: { 'x-api-key': 'admin-secret-key' } });
    assert.equal(res.status, 200);
  } finally {
    config.apiKey = '';
  }
});
