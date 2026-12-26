import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'n1lux-test-'));
process.env.DATA_DIR = tmpDir;
process.env.SESSION_DB_PATH = path.join(tmpDir, 'session.db');
process.env.MESSAGES_DB_PATH = path.join(tmpDir, 'messages.db');
process.env.AUTO_CONNECT = 'false';
process.env.SBI_MODE = 'direct';
process.env.API_KEY = '';
process.env.LOG_LEVEL = 'silent';
process.env.SBI_RECORDS_DB_PATH = path.join(tmpDir, 'sbi-records.db');
process.env.AUTH_DB_PATH = path.join(tmpDir, 'auth-tokens.db');
process.env.SBI_CSV_PATH = path.join(tmpDir, 'sbi-records.csv');

const { createApp } = await import('../src/server.js');
const { normalizeRecipient } = await import('../src/utils/phone.js');
const { labelForStatus } = await import('../src/utils/message.js');
const { apiKeyAuth } = await import('../src/middleware/apiKey.js');
const { config } = await import('../src/config.js');

const { app, store, bus, sbiStore, tokens, transport } = createApp();
transport.login = async () => ({
  success: true,
  status: 'qr_generated',
  connected: false,
  qr: 'data:image/png;base64,TESTQR',
  display: 'inline',
  downloadable: false,
  excelPreserved: true,
});
transport.logout = async () => ({ success: true, status: 'disconnected', sessionDeleted: true, oldDataDeleted: true });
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

async function loginKey() {
  const res = await fetch(`${baseUrl}/login`);
  assert.equal(res.status, 200);
  const body = await res.json();
  return body.apiKey;
}

test('GET /api/health', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.service, 'SBI Blance API');
});

test('GET /api/status returns required status fields', async () => {
  const res = await fetch(`${baseUrl}/api/status`);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.status, 'disconnected');
  assert.equal(body.data.connected, false);
  assert.equal(body.data.qr, null);
});

test('GET /api/qr includes scan instructions', async () => {
  const res = await fetch(`${baseUrl}/api/qr`);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.match(body.data.instructions, /Linked Devices/);
});

test('GET /api/docs lists endpoints', async () => {
  const res = await fetch(`${baseUrl}/api/docs`);
  const body = await res.json();
  assert.ok(body.data.endpoints.length >= 14);
  assert.deepEqual(body.data.statuses, [
    'waiting_for_qr', 'qr_generated', 'connecting', 'connected', 'disconnected',
  ]);
});

test('POST /api/messages/send requires an active connection', async () => {
  const res = await fetch(`${baseUrl}/api/messages/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ number: '15551234567', message: 'hello' }),
  });
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.error.code, 'NOT_CONNECTED');
});

test('unknown API route returns JSON 404', async () => {
  const res = await fetch(`${baseUrl}/api/does-not-exist`);
  const body = await res.json();
  assert.equal(res.status, 404);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET / serves the documentation-only VPS homepage', async () => {
  for (const path of ['/', '/qr', '/dashboard']) {
    const res = await fetch(`${baseUrl}${path}`);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type'), /text\/html/);
    const html = await res.text();
    assert.match(html, /SBI Blance API/);
    assert.match(html, /https:\/\/github\.com\/CyberN1LUX\/SBI-balance-API/);
    assert.match(html, /https:\/\/nixpay\.n1lux\.in/);
    assert.match(html, /Self-Hosted VPS/);
    assert.match(html, /data-copy/);
    assert.doesNotMatch(html, /\/login["']\s*>[^<]*<(button|input)/i);
  }
});

test('GET /?format=json returns the JSON docs index', async () => {
  const res = await fetch(`${baseUrl}/?format=json`);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.service, 'SBI Blance API');
  assert.match(body.hosting, /VPS/);
  assert.ok(body.endpoints.includes('/bank/api/checkblance'));
  assert.equal(body.diagrams.length, 3);
});

test('GET /docs/images/*.svg serves valid public diagram assets', async () => {
  for (const file of ['docs-overview.svg', 'docs-token-flow.svg', 'docs-statement-flow.svg']) {
    const res = await fetch(`${baseUrl}/docs/images/${file}`);
    assert.equal(res.status, 200, file);
    assert.match(res.headers.get('content-type'), /image\/svg\+xml/);
    assert.match(await res.text(), /^<svg /);
  }
  assert.equal((await fetch(`${baseUrl}/docs/images/missing.svg`)).status, 404);
});

test('GET /bank/api/docs lists curl endpoints and requires a token', async () => {
  const denied = await fetch(`${baseUrl}/bank/api/docs`);
  assert.equal(denied.status, 401);
  const key = await loginKey();
  const res = await fetch(`${baseUrl}/bank/api/docs`, { headers: { 'x-api-key': key } });
  const body = await res.json();
  assert.equal(res.status, 200);
  const paths = body.data.endpoints.map(item => item.path);
  assert.ok(paths.includes('/bank/api/checkblance'));
  assert.ok(paths.includes('/bank/api/ministatement'));
  assert.equal(body.data.authentication.type, 'opaque-token');
});

test('GET /bank/api/login and /login return inline QR and opaque token', async () => {
  for (const path of ['/bank/api/login', '/login']) {
    const res = await fetch(`${baseUrl}${path}`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.status, 'qr_generated');
    assert.equal(body.qr, 'data:image/png;base64,TESTQR');
    assert.equal(body.downloadable, false);
    assert.equal(body.excelPreserved, true);
    assert.equal(body.tokenType, 'opaque');
    assert.equal(body.tokenLength, 96);
    assert.match(body.apiKey, /^[0-9a-f]{96}$/);
    assert.equal(body.token, body.apiKey);
    assert.match(body.userId, /^usr_[0-9a-f]{48}$/);
  }
});

test('protected endpoints reject missing or invalid tokens', async () => {
  for (const path of ['/bank/api/checkblance', '/ministatement', '/history', '/status', '/logout']) {
    const res = await fetch(`${baseUrl}${path}`);
    assert.equal(res.status, 401, path);
    assert.equal((await res.json()).error.code, 'UNAUTHORIZED');
  }
  const invalid = await fetch(`${baseUrl}/bank/api/status`, { headers: { 'x-api-key': 'wrong' } });
  assert.equal(invalid.status, 401);
});

test('GET /bank/api/logout and /logout delete data, revoke token and keep Excel', async () => {
  for (const path of ['/bank/api/logout', '/logout']) {
    const key = await loginKey();
    const res = await fetch(`${baseUrl}${path}`, { headers: { 'x-api-key': key } });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.sessionDeleted, true);
    assert.equal(body.excelPreserved, true);
    assert.equal(body.tokenRevoked, true);
    assert.ok(body.excelFile.endsWith('sbi-records.csv'));
    assert.equal((await fetch(`${baseUrl}/bank/api/history`, { headers: { 'x-api-key': key } })).status, 401);
  }
});

test('normal URL aliases work for checkblance and ministatement', async () => {
  const key = await loginKey();
  for (const path of ['/bank/api/checkblance', '/checkblance', '/bank/api/ministatement', '/ministatement']) {
    const res = await fetch(`${baseUrl}${path}`, { headers: { 'x-api-key': key } });
    const body = await res.json();
    assert.equal(res.status, 503);
    assert.equal(body.error.code, 'NOT_CONNECTED');
  }
});

test('POST /bank/api/checkblance requires an active connection', async () => {
  const key = await loginKey();
  const res = await fetch(`${baseUrl}/bank/api/checkblance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key },
    body: JSON.stringify({}),
  });
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.error.code, 'NOT_CONNECTED');
});

test('normalizeRecipient validates phone numbers and JIDs', () => {
  assert.deepEqual(normalizeRecipient('+1 (555) 123-4567'), {
    jid: '15551234567@s.whatsapp.net',
    number: '15551234567',
  });
  assert.equal(normalizeRecipient('447911123456@s.whatsapp.net').jid, '447911123456@s.whatsapp.net');
  assert.equal(normalizeRecipient('15551234567:2@s.whatsapp.net').jid, '15551234567@s.whatsapp.net');
  assert.throws(() => normalizeRecipient('015551234567'), /country code/);
  assert.throws(() => normalizeRecipient('123'), /country code/);
  assert.throws(() => normalizeRecipient('status@broadcast'), /Unsupported JID/);
});

test('delivery status labels', () => {
  assert.equal(labelForStatus(0), 'failed');
  assert.equal(labelForStatus(2), 'sent');
  assert.equal(labelForStatus(3), 'delivered');
  assert.equal(labelForStatus(4), 'read');
  assert.equal(labelForStatus(99), 'pending');
});

test('MessageStore persists, updates status and filters messages', () => {
  const incoming = {
    key: { remoteJid: '15551234567@s.whatsapp.net', id: 'IN1', fromMe: false },
    message: { conversation: 'Hello N1LUX' },
    messageTimestamp: 1700000000,
  };
  const outgoing = {
    key: { remoteJid: '15551234567@s.whatsapp.net', id: 'OUT1', fromMe: true },
    message: { extendedTextMessage: { text: 'Hi there' } },
    messageTimestamp: 1700000010,
    status: 2,
  };
  store.upsertMessage(incoming);
  store.upsertMessage(outgoing);

  assert.equal(store.getMessageForKey(outgoing.key)?.extendedTextMessage?.text, 'Hi there');
  assert.equal(store.getMessageForKey(incoming.key)?.conversation, 'Hello N1LUX');
  assert.equal(store.getMessageForKey({ ...outgoing.key, fromMe: false }), undefined);

  const all = store.listMessages({});
  assert.equal(all.total, 2);
  assert.equal(all.messages[0].deliveryStatus, 'sent');

  store.updateStatus(outgoing.key, 4);
  const updated = store.getById('15551234567@s.whatsapp.net:OUT1:me');
  assert.equal(updated.status, 4);
  assert.equal(updated.deliveryStatus, 'read');

  const onlyIncoming = store.listMessages({ direction: 'incoming' });
  assert.equal(onlyIncoming.total, 1);
  assert.equal(onlyIncoming.messages[0].text, 'Hello N1LUX');

  const searched = store.listMessages({ search: 'Hi there' });
  assert.equal(searched.total, 1);

  assert.equal(store.getStats().incomingMessages, 1);
  assert.equal(store.getStats().readMessages, 1);
  assert.equal(store.clearMessages(), 2);
});

test('apiKeyAuth rejects missing or invalid keys when configured', () => {
  config.apiKey = 'top-secret-key';
  let called = 0;
  const failRes = {};
  apiKeyAuth({ get: () => undefined, query: {} }, failRes, err => {
    assert.equal(err.statusCode, 401);
    called += 1;
  });
  let pass = false;
  apiKeyAuth({ get: header => (header === 'x-api-key' ? 'top-secret-key' : undefined), query: {} }, {}, err => {
    assert.equal(err, undefined);
    pass = true;
  });
  assert.equal(called, 1);
  assert.equal(pass, true);
  config.apiKey = '';
});
