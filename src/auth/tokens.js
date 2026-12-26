import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const TOKEN_BYTES = 48; // 96 hex chars, 384 bits of entropy
const USER_BYTES = 24;  // 48 hex chars

/**
 * Issues opaque per-login API tokens and verifies them by SHA-256 hash in SQLite.
 * Raw tokens are never persisted: only their SHA-256 hex digest is stored.
 */
export class TokenStore {
  constructor(dbPath) {
    this.dbPath = dbPath;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS auth_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token_hash TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_used_at TEXT,
        revoked INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens(user_id);
    `);
  }

  static hash(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex');
  }

  issue() {
    const token = crypto.randomBytes(TOKEN_BYTES).toString('hex');
    const userId = `usr_${crypto.randomBytes(USER_BYTES).toString('hex')}`;
    const createdAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO auth_tokens (token_hash, user_id, created_at) VALUES (?, ?, ?)
    `).run(TokenStore.hash(token), userId, createdAt);
    return {
      token,
      userId,
      tokenType: 'opaque',
      tokenLength: token.length,
      createdAt,
    };
  }

  resolve(token) {
    if (!token || typeof token !== 'string') return null;
    const row = this.db.prepare(`
      SELECT id, user_id, created_at FROM auth_tokens
      WHERE token_hash = ? AND revoked = 0
    `).get(TokenStore.hash(token));
    if (!row) return null;
    this.db.prepare('UPDATE auth_tokens SET last_used_at = ? WHERE id = ?')
      .run(new Date().toISOString(), row.id);
    return { tokenId: row.id, userId: row.user_id, createdAt: row.created_at };
  }

  revokeUser(userId) {
    if (!userId) return 0;
    const result = this.db.prepare(`
      UPDATE auth_tokens SET revoked = 1 WHERE user_id = ? AND revoked = 0
    `).run(userId);
    return result.changes;
  }

  close() {
    this.db.close();
  }
}
