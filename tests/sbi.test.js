import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbi-test-'));
process.env.SBI_MODE = 'direct';
process.env.AUTO_CONNECT = 'false';
process.env.LOG_LEVEL = 'silent';
process.env.SBI_RECORDS_DB_PATH = path.join(tmpDir, 'sbi-records.db');
process.env.SBI_CSV_PATH = path.join(tmpDir, 'sbi-records.csv');

const { config } = await import('../src/config.js');
const { parseBalance, parseStatement } = await import('../src/bank/parser.js');
const { SbiRecordStore } = await import('../src/bank/store.js');
const { SbiService } = await import('../src/bank/sbi.js');

config.sbiWaitTimeoutMs = 1500;
config.sbiQuietMs = 60;

const records = new SbiRecordStore({
  dbPath: config.sbiRecordsDbPath,
  csvPath: config.sbiCsvPath,
});

function fakeTransport(replies) {
  let listener = null;
  return {
    activeMode: 'direct',
    async isConnected() {
      return true;
    },
    async send({ message }) {
      const now = Math.floor(Date.now() / 1000);
      const items = Array.isArray(replies) ? replies : [replies];
      items.forEach((text, idx) => {
        setTimeout(() => {
          listener?.({
            jid: '919022690226@s.whatsapp.net',
            messageId: `R${idx}`,
            text,
            timestamp: now,
            fromMe: false,
          });
        }, 20 + idx * 25);
      });
      return { messageId: 'OUT1' };
    },
    onMessage(fn) {
      listener = fn;
      return () => {
        listener = null;
      };
    },
  };
}

test.after(() => {
  records.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('parseBalance handles the exact SBI balance message', () => {
  const text = 'Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*';
  const parsed = parseBalance(text);
  assert.deepEqual(parsed, {
    account: 'xxx888',
    balance: '0.00',
    rawLine: 'Available Balance in A/c xxx888: Rs. *0.00*',
  });
});

test('parseStatement parses full SBI mini statement', () => {
  const text = [
    '25/12/2026, 21:44',
    'Available Balance in A/c xxx888: Rs. 0.00',
    '24/12/2026: 626.03 DR,BY TRFR',
    '24/12/2026: 3.00 CR,BY TRFR',
    '23/12/2026: 10.00 DR,BY TRFR',
    '23/12/2026: 350.90 DR,BY TRFR',
    '23/12/2026: 40.00 CR,BY TRFR',
  ].join('\n');
  const parsed = parseStatement(text);
  assert.equal(parsed.account, 'xxx888');
  assert.equal(parsed.balance, '0.00');
  assert.equal(parsed.transactions.length, 5);
  assert.deepEqual(parsed.transactions[0], {
    date: '24/12/2026',
    amount: '626.03',
    type: 'DR',
    narration: 'BY TRFR',
  });
  assert.equal(parsed.transactions[1].type, 'CR');
  assert.equal(parsed.statement, text);
});

test('checkBalance sends BAL and returns exact reply plus parsed balance', async () => {
  const sbi = new SbiService({
    transport: fakeTransport('Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*'),
    records,
  });
  const result = await sbi.checkBalance({});
  assert.equal(result.success, true);
  assert.equal(result.requestedMessage, 'Get Balance??');
  assert.equal(result.sentMessage, 'Get Balance??');
  assert.equal(result.account, 'xxx888');
  assert.equal(result.balance, '0.00');
  assert.equal(result.message, 'Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*');
  assert.equal(result.recipient, '919022690226@s.whatsapp.net');
  assert.ok(result.recordId > 0);
});

test('miniStatement sends 98 and returns full statement JSON', async () => {
  const statement = [
    '25/12/2026, 21:44',
    'Available Balance in A/c xxx888: Rs. 0.00',
    '24/12/2026: 626.03 DR,BY TRFR',
    '24/12/2026: 3.00 CR,BY TRFR',
  ].join('\n');
  const sbi = new SbiService({
    transport: fakeTransport([
      'Please wait while we fetch your mini statement.... ⏳',
      statement,
      '[buttonsMessage]',
    ]),
    records,
  });
  const result = await sbi.miniStatement({ message: '98' });
  assert.equal(result.success, true);
  assert.equal(result.requestedMessage, '98');
  assert.equal(result.sentMessage, 'Get Mini Statement??');
  assert.equal(result.account, 'xxx888');
  assert.equal(result.balance, '0.00');
  assert.equal(result.transactions.length, 2);
  assert.match(result.statement, /626\.03 DR,BY TRFR/);
  assert.equal(result.rawMessages.length, 2);
  assert.ok(!result.statement.includes('[buttonsMessage]'));
});

test('records are stored in SQLite and Excel-compatible CSV', () => {
  const history = records.list({});
  assert.ok(history.total >= 2);
  const balanceRows = records.list({ type: 'balance' });
  assert.ok(balanceRows.total >= 1);
  assert.equal(balanceRows.records[0].balance, '0.00');

  const csv = fs.readFileSync(config.sbiCsvPath, 'utf8');
  assert.match(csv, /^\uFEFFid,user_id,type,status,recipient/);
  assert.match(csv, /Available Balance in A\/c xxx888: Rs\. \*0\.00\*/);
  assert.match(csv, /24\/12\/2026: 626\.03 DR,BY TRFR/);
});

test('clearRecords deletes SQLite rows but preserves and restores payment Excel', () => {
  const before = records.list({});
  assert.ok(before.total >= 2);
  const csvBefore = fs.readFileSync(config.sbiCsvPath, 'utf8');

  const deleted = records.clearRecords();
  assert.equal(deleted, before.total);
  assert.equal(fs.readFileSync(config.sbiCsvPath, 'utf8'), csvBefore);
  assert.equal(records.list({}).total, before.total); // restored from preserved Excel
});

test('timeout is recorded and returns received messages', async () => {
  const sbi = new SbiService({
    transport: fakeTransport(['Please wait while we fetch your mini statement.... ⏳']),
    records,
  });
  await assert.rejects(
    () => sbi.checkBalance({ timeoutMs: 400 }),
    err => err.statusCode === 504 && err.code === 'SBI_REPLY_TIMEOUT',
  );
  const failed = records.list({ type: 'balance' }).records[0];
  assert.equal(failed.status, 'timeout');
  assert.match(failed.error, /Timed out/);
});
