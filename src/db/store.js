import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BufferJSON } from 'baileys';
import { extractMessage, labelForStatus } from '../utils/message.js';

export function messageRecordId(key) {
  return `${key.remoteJid || ''}:${key.id || ''}:${key.fromMe ? 'me' : 'them'}`;
}

export class MessageStore {
  constructor(dbPath) {
    this.dbPath = dbPath;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this._migrate();
  }

  _migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        jid TEXT NOT NULL,
        message_id TEXT NOT NULL,
        participant TEXT,
        from_me INTEGER NOT NULL,
        type TEXT NOT NULL,
        text TEXT NOT NULL DEFAULT '',
        status INTEGER NOT NULL DEFAULT 1,
        status_label TEXT NOT NULL DEFAULT 'pending',
        timestamp INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        raw_message TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_jid ON messages(jid, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_from_me ON messages(from_me, timestamp DESC);

      CREATE TABLE IF NOT EXISTS contacts (
        jid TEXT PRIMARY KEY,
        name TEXT,
        phone_number TEXT,
        lid TEXT,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(name);
    `);
  }

  /**
   * Persists a WAMessage for history and for Baileys' getMessage (retry receipts).
   * Higher delivery status never gets downgraded by a stale upsert.
   */
  upsertMessage(message, { status } = {}) {
    if (!message?.key?.id || !message.key.remoteJid) return null;

    const id = messageRecordId(message.key);
    const { text, type } = extractMessage(message);
    const now = Date.now();
    const timestamp = Number(message.messageTimestamp) || Math.floor(now / 1000);
    const existing = this.db.prepare('SELECT status FROM messages WHERE id = ?').get(id);
    const resolvedStatus = Math.max(
      status ?? message.status ?? 1,
      existing?.status ?? 0,
    );
    const raw = message.message
      ? JSON.stringify(message.message, BufferJSON.replacer)
      : null;

    this.db.prepare(`
      INSERT INTO messages
        (id, jid, message_id, participant, from_me, type, text, status, status_label, timestamp, created_at, raw_message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        type = excluded.type,
        text = CASE WHEN excluded.text <> '' THEN excluded.text ELSE messages.text END,
        status = MAX(messages.status, excluded.status),
        status_label = excluded.status_label,
        timestamp = excluded.timestamp,
        raw_message = COALESCE(excluded.raw_message, messages.raw_message)
    `).run(
      id,
      message.key.remoteJid,
      message.key.id,
      message.key.participant || null,
      message.key.fromMe ? 1 : 0,
      type,
      text,
      resolvedStatus,
      labelForStatus(resolvedStatus),
      timestamp,
      now,
      raw,
    );

    return this.getById(id);
  }

  getById(id) {
    return this._rowToMessage(this.db.prepare('SELECT * FROM messages WHERE id = ?').get(id));
  }

  getMessageForKey(key) {
    const row = this.db
      .prepare('SELECT raw_message, from_me FROM messages WHERE id = ?')
      .get(messageRecordId(key));
    if (!row?.raw_message) return undefined;
    if (Boolean(key.fromMe) !== Boolean(row.from_me)) return undefined;
    try {
      return JSON.parse(row.raw_message, BufferJSON.reviver);
    } catch {
      return undefined;
    }
  }

  updateStatus(key, status) {
    if (status === undefined || status === null) return false;
    const id = messageRecordId(key);
    const label = labelForStatus(status);
    const result = this.db.prepare(`
      UPDATE messages
      SET status = MAX(status, ?), status_label = ?
      WHERE id = ? OR (jid = ? AND message_id = ? AND from_me = ?)
    `).run(status, label, id, key.remoteJid || '', key.id || '', key.fromMe ? 1 : 0);

    // If status increased, make sure the label matches the new MAX status.
    if (result.changes > 0) {
      this.db.prepare(`
        UPDATE messages SET status_label = ?
        WHERE (id = ? OR (jid = ? AND message_id = ? AND from_me = ?)) AND status = ?
      `).run(label, id, key.remoteJid || '', key.id || '', key.fromMe ? 1 : 0, status);
    }
    return result.changes > 0;
  }

  listMessages({ jid, direction, search, limit = 50, offset = 0 } = {}) {
    const where = [];
    const params = [];

    if (jid) {
      where.push('jid = ?');
      params.push(jid);
    }
    if (direction === 'incoming' || direction === 'outgoing') {
      where.push('from_me = ?');
      params.push(direction === 'outgoing' ? 1 : 0);
    }
    if (search) {
      where.push('text LIKE ?');
      params.push(`%${search}%`);
    }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    const rows = this.db.prepare(`
      SELECT * FROM messages ${clause}
      ORDER BY timestamp DESC, created_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, safeLimit, safeOffset);

    const total = this.db.prepare(`SELECT COUNT(*) AS count FROM messages ${clause}`).get(...params).count;
    return {
      messages: rows.map(row => this._rowToMessage(row)),
      total,
      limit: safeLimit,
      offset: safeOffset,
    };
  }

  getStats() {
    const totals = this.db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN from_me = 0 THEN 1 ELSE 0 END) AS incoming,
        SUM(CASE WHEN from_me = 1 THEN 1 ELSE 0 END) AS outgoing,
        SUM(CASE WHEN from_me = 1 AND status >= 3 THEN 1 ELSE 0 END) AS delivered,
        SUM(CASE WHEN from_me = 1 AND status >= 4 THEN 1 ELSE 0 END) AS read
      FROM messages
    `).get();
    const contacts = this.db.prepare('SELECT COUNT(*) AS count FROM contacts').get().count;
    return {
      totalMessages: totals.total || 0,
      incomingMessages: totals.incoming || 0,
      outgoingMessages: totals.outgoing || 0,
      deliveredMessages: totals.delivered || 0,
      readMessages: totals.read || 0,
      contacts,
    };
  }

  clearMessages() {
    const result = this.db.prepare('DELETE FROM messages').run();
    return result.changes;
  }

  upsertContact(contact) {
    if (!contact?.id) return;
    const name = contact.name || contact.notify || null;
    if (!name && !contact.phoneNumber && !contact.lid) return;
    this.db.prepare(`
      INSERT INTO contacts (jid, name, phone_number, lid, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(jid) DO UPDATE SET
        name = COALESCE(excluded.name, contacts.name),
        phone_number = COALESCE(excluded.phone_number, contacts.phone_number),
        lid = COALESCE(excluded.lid, contacts.lid),
        updated_at = excluded.updated_at
    `).run(contact.id, name, contact.phoneNumber || null, contact.lid || null, Date.now());
  }

  listContacts({ search, limit = 100 } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    if (search) {
      return this.db.prepare(`
        SELECT * FROM contacts WHERE name LIKE ? OR jid LIKE ? OR phone_number LIKE ?
        ORDER BY updated_at DESC LIMIT ?
      `).all(`%${search}%`, `%${search}%`, `%${search}%`, safeLimit).map(row => this._rowToContact(row));
    }
    return this.db.prepare('SELECT * FROM contacts ORDER BY updated_at DESC LIMIT ?')
      .all(safeLimit).map(row => this._rowToContact(row));
  }

  _rowToMessage(row) {
    if (!row) return null;
    return {
      id: row.id,
      jid: row.jid,
      messageId: row.message_id,
      participant: row.participant,
      fromMe: Boolean(row.from_me),
      direction: row.from_me ? 'outgoing' : 'incoming',
      type: row.type,
      text: row.text,
      status: row.status,
      deliveryStatus: row.status_label,
      timestamp: row.timestamp,
      createdAt: row.created_at,
    };
  }

  _rowToContact(row) {
    return {
      jid: row.jid,
      name: row.name,
      phoneNumber: row.phone_number,
      lid: row.lid,
      updatedAt: row.updated_at,
    };
  }

  close() {
    this.db.close();
  }
}
