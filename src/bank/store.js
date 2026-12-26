import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { logger } from '../log.js';

const CSV_COLUMNS = [
  'id',
  'user_id',
  'type',
  'status',
  'recipient',
  'sender',
  'trigger',
  'account',
  'balance',
  'currency',
  'transactions',
  'message',
  'statement',
  'error',
  'created_at',
];

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/\r?\n/g, ' | ').replace(/"/g, '""')}"`;
}

export class SbiRecordStore {
  constructor({ dbPath, csvPath }) {
    this.dbPath = dbPath;
    this.csvPath = csvPath;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.mkdirSync(path.dirname(csvPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this._migrate();
    this._ensureCsvHeader();
    this._syncFromCsv();
  }

  _migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sbi_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT,
        type TEXT NOT NULL,
        status TEXT NOT NULL,
        recipient TEXT,
        sender TEXT,
        trigger TEXT NOT NULL,
        account TEXT,
        balance TEXT,
        currency TEXT,
        transactions TEXT,
        message TEXT,
        statement TEXT,
        raw_messages TEXT,
        error TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sbi_records_type ON sbi_records(type, id DESC);
      CREATE INDEX IF NOT EXISTS idx_sbi_records_user ON sbi_records(user_id, id DESC);
    `);
    try {
      this.db.exec('ALTER TABLE sbi_records ADD COLUMN user_id TEXT;');
    } catch {
      // column already exists
    }
  }

  _ensureCsvHeader() {
    if (!fs.existsSync(this.csvPath) || fs.statSync(this.csvPath).size === 0) {
      fs.writeFileSync(this.csvPath, `\uFEFF${CSV_COLUMNS.join(',')}\n`, 'utf8');
    }
  }

  _parseCsvLine(line) {
    const cells = [];
    let cell = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(cell);
        cell = '';
      } else {
        cell += ch;
      }
    }
    cells.push(cell);
    return cells;
  }

  /** Restores payment records from the preserved Excel/CSV after a logout cleared SQLite. */
  _syncFromCsv() {
    if (!fs.existsSync(this.csvPath)) return;
    const count = this.db.prepare('SELECT COUNT(*) AS count FROM sbi_records').get().count;
    if (count > 0) return;

    const content = fs.readFileSync(this.csvPath, 'utf8').replace(/^\uFEFF/, '').trim();
    if (!content) return;
    const lines = content.split(/\r?\n/).filter(Boolean);
    if (lines.length <= 1) return;

    const header = this._parseCsvLine(lines[0]);
    const index = Object.fromEntries(header.map((col, i) => [col, i]));
    const rows = lines.slice(1).map(line => this._parseCsvLine(line));
    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO sbi_records
        (id, user_id, type, status, recipient, sender, trigger, account, balance, currency,
         transactions, message, statement, raw_messages, error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.db.exec('BEGIN');
    try {
      for (const cells of rows.reverse()) {
        const get = col => cells[index[col]] || null;
        const transactions = get('transactions');
        insert.run(
          Number(get('id')) || null,
          get('user_id'),
          get('type') || 'statement',
          get('status') || 'success',
          get('recipient'),
          get('sender'),
          get('trigger'),
          get('account'),
          get('balance'),
          get('currency'),
          transactions && transactions !== '[]' ? transactions : null,
          get('message'),
          get('statement'),
          null,
          get('error'),
          get('created_at') || new Date().toISOString(),
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      logger.warn({ err }, 'Could not restore SBI records from CSV');
    }
  }

  /** Clears SQLite records while leaving the payment Excel/CSV file intact. */
  clearRecords() {
    const result = this.db.prepare('DELETE FROM sbi_records').run();
    this._ensureCsvHeader();
    return result.changes;
  }

  save(record) {
    this._syncFromCsv();
    const createdAt = new Date().toISOString();
    const result = this.db.prepare(`
      INSERT INTO sbi_records
        (user_id, type, status, recipient, sender, trigger, account, balance, currency,
         transactions, message, statement, raw_messages, error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      record.userId || null,
      record.type,
      record.status,
      record.recipient || null,
      record.sender || null,
      record.trigger || null,
      record.account || null,
      record.balance || null,
      record.currency || null,
      record.transactions ? JSON.stringify(record.transactions) : null,
      record.message || null,
      record.statement || null,
      record.rawMessages ? JSON.stringify(record.rawMessages) : null,
      record.error || null,
      createdAt,
    );
    const id = Number(result.lastInsertRowid);
    this._appendCsv({ ...record, id, created_at: createdAt });
    return id;
  }

  _appendCsv(record) {
    const row = {
      id: record.id,
      user_id: record.userId || null,
      type: record.type,
      status: record.status,
      recipient: record.recipient,
      sender: record.sender,
      trigger: record.trigger,
      account: record.account,
      balance: record.balance,
      currency: record.currency,
      transactions: record.transactions ? JSON.stringify(record.transactions) : '',
      message: record.message || '',
      statement: record.statement || '',
      error: record.error || '',
      created_at: record.created_at,
    };
    fs.appendFileSync(this.csvPath, `${CSV_COLUMNS.map(col => csvCell(row[col])).join(',')}\n`, 'utf8');
  }

  list({ type, limit = 100, offset = 0, userId = null } = {}) {
    this._syncFromCsv();
    const where = [];
    const params = [];
    if (userId) {
      where.push('user_id = ?');
      params.push(userId);
    }
    if (type === 'balance' || type === 'statement') {
      where.push('type = ?');
      params.push(type);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const safeOffset = Math.max(Number(offset) || 0, 0);
    const rows = this.db.prepare(`
      SELECT * FROM sbi_records ${clause} ORDER BY id DESC LIMIT ? OFFSET ?
    `).all(...params, safeLimit, safeOffset);
    const total = this.db.prepare(`SELECT COUNT(*) AS count FROM sbi_records ${clause}`).get(...params).count;
    return {
      total,
      limit: safeLimit,
      offset: safeOffset,
      records: rows.map(row => this._rowToRecord(row)),
    };
  }

  exportCsv({ type, userId = null } = {}) {
    const data = this.list({ type, limit: 500, userId });
    const header = CSV_COLUMNS.join(',');
    const lines = data.records.map(row => CSV_COLUMNS.map(col => csvCell(row[col] ?? '')).join(','));
    return `\uFEFF${[header, ...lines].join('\n')}\n`;
  }

  _rowToRecord(row) {
    let transactions = null;
    let rawMessages = [];
    try {
      if (row.transactions) transactions = JSON.parse(row.transactions);
    } catch {
      // ignore malformed legacy row
    }
    try {
      if (row.raw_messages) rawMessages = JSON.parse(row.raw_messages);
    } catch {
      // ignore malformed legacy row
    }
    return {
      id: row.id,
      user_id: row.user_id || null,
      userId: row.user_id || null,
      type: row.type,
      status: row.status,
      recipient: row.recipient,
      sender: row.sender,
      trigger: row.trigger,
      account: row.account,
      balance: row.balance,
      currency: row.currency,
      transactions,
      message: row.message,
      statement: row.statement,
      rawMessages,
      error: row.error,
      createdAt: row.created_at,
    };
  }

  close() {
    this.db.close();
  }
}
