import { ApiError } from './backend.js';

// 48 random bytes = 96 hex characters = 384 bits of entropy.
// Pure random hex: no embedded user data, no JWT, nothing decodable.
const TOKEN_BYTES = 48;
const USER_BYTES = 24;

const CREATE_AUTH_SQL = `
  CREATE TABLE IF NOT EXISTS auth_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT,
    revoked INTEGER NOT NULL DEFAULT 0
  )
`;

function randomHex(bytes) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Issues and resolves opaque per-login API tokens backed by D1. */
export class TokenStore {
  constructor(db) {
    this.db = db;
    this._ready = false;
  }

  async _ensureTable() {
    if (this._ready || !this.db) return;
    await this.db.prepare(CREATE_AUTH_SQL).run();
    this._ready = true;
  }

  async issue() {
    await this._ensureTable();
    const token = randomHex(TOKEN_BYTES);
    const userId = `usr_${randomHex(USER_BYTES)}`;
    const tokenHash = await sha256Hex(token);
    const createdAt = new Date().toISOString();
    await this.db.prepare(`
      INSERT INTO auth_tokens (token_hash, user_id, created_at) VALUES (?, ?, ?)
    `).bind(tokenHash, userId, createdAt).run();
    return {
      token,
      userId,
      tokenType: 'opaque',
      tokenLength: token.length,
      createdAt,
    };
  }

  async resolve(token) {
    if (!token || !this.db) return null;
    const tokenHash = await sha256Hex(token);
    const row = await this.db.prepare(`
      SELECT id, user_id, created_at FROM auth_tokens
      WHERE token_hash = ? AND revoked = 0
    `).bind(tokenHash).first();
    if (!row) return null;
    await this.db.prepare('UPDATE auth_tokens SET last_used_at = ? WHERE id = ?')
      .bind(new Date().toISOString(), row.id).run();
    return { userId: row.user_id, tokenId: row.id, createdAt: row.created_at };
  }

  async revokeUser(userId) {
    if (!userId || !this.db) return 0;
    await this._ensureTable();
    const result = await this.db.prepare(`
      UPDATE auth_tokens SET revoked = 1 WHERE user_id = ? AND revoked = 0
    `).bind(userId).run();
    return Number(result?.meta?.changes ?? 0);
  }
}

export function extractToken(request) {
  const header = request.headers.get('x-api-key') || '';
  const authorization = request.headers.get('authorization') || '';
  const bearer = /^Bearer\s+(.+)$/i.exec(authorization)?.[1] || '';
  const url = new URL(request.url);
  return header || bearer || url.searchParams.get('apiKey') || url.searchParams.get('token') || '';
}

export async function authenticate(request, env, tokens) {
  const provided = extractToken(request);
  if (env?.API_KEY && provided === env.API_KEY) {
    return { admin: true, userId: null, tokenId: null, via: 'admin-key' };
  }
  const resolved = await tokens.resolve(provided);
  if (!resolved) {
    throw new ApiError(401, 'Missing or invalid API key. Call /login first to obtain a new token.', 'UNAUTHORIZED');
  }
  return { admin: false, ...resolved, via: 'login-token' };
}
