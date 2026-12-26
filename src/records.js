const CSV_COLUMNS = [
  'id',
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

const CREATE_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS sbi_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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
  )
`;

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/\r?\n/g, ' | ').replace(/"/g, '""')}"`;
}

/** Cloudflare D1 backed payment/bank record store (Excel-compatible CSV export). */
export class PaymentRecords {
  constructor(db) {
    this.db = db;
    this._ready = false;
  }

  async _ensureTable() {
    if (this._ready || !this.db) return;
    await this.db.prepare(CREATE_TABLE_SQL).run();
    this._ready = true;
  }

  async save(record) {
    await this._ensureTable();
    const createdAt = new Date().toISOString();
    const result = await this.db.prepare(`
      INSERT INTO sbi_records
        (type, status, recipient, sender, trigger, account, balance, currency,
         transactions, message, statement, raw_messages, error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      record.type,
      record.status || 'success',
      record.recipient || null,
      record.sender || null,
      String(record.requestedMessage ?? record.sentMessage ?? ''),
      record.account || null,
      record.balance ?? null,
      record.currency || 'INR',
      record.transactions ? JSON.stringify(record.transactions) : null,
      record.message || record.statement || null,
      record.statement || null,
      record.rawMessages ? JSON.stringify(record.rawMessages) : null,
      record.error || null,
      createdAt,
    ).run();
    return Number(result?.meta?.last_row_id ?? 0) || null;
  }

  async list({ type, limit = 100, offset = 0 } = {}) {
    await this._ensureTable();
    const where = [];
    const params = [];
    if (type === 'balance' || type === 'statement') {
      where.push('type = ?');
      params.push(type);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    const rows = await this.db.prepare(`
      SELECT * FROM sbi_records ${clause} ORDER BY id DESC LIMIT ? OFFSET ?
    `).bind(...params, safeLimit, safeOffset).all();
    const totalRow = await this.db.prepare(`
      SELECT COUNT(*) AS count FROM sbi_records ${clause}
    `).bind(...params).first();

    return {
      total: Number(totalRow?.count ?? 0),
      limit: safeLimit,
      offset: safeOffset,
      records: (rows.results || []).map(row => this._toRecord(row)),
    };
  }

  async exportCsv({ type } = {}) {
    await this._ensureTable();
    const where = type === 'balance' || type === 'statement' ? 'WHERE type = ?' : '';
    const params = where ? [type, 500, 0] : [500, 0];
    const result = await this.db.prepare(`
      SELECT * FROM sbi_records ${where} ORDER BY id DESC LIMIT ? OFFSET ?
    `).bind(...params).all();
    const header = CSV_COLUMNS.join(',');
    const lines = (result.results || []).map(row => CSV_COLUMNS.map(col => csvCell(row[col])).join(','));
    return `\uFEFF${[header, ...lines].join('\n')}\n`;
  }

  /** Used only by explicit admin cleanup; /logout intentionally preserves payment records. */
  async clear() {
    await this._ensureTable();
    const result = await this.db.prepare('DELETE FROM sbi_records').run();
    return Number(result?.meta?.changes ?? 0);
  }

  _toRecord(row) {
    let transactions = null;
    let rawMessages = [];
    try {
      if (row.transactions) transactions = JSON.parse(row.transactions);
    } catch {
      // ignore malformed row
    }
    try {
      if (row.raw_messages) rawMessages = JSON.parse(row.raw_messages);
    } catch {
      // ignore malformed row
    }
    return {
      id: row.id,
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
}
