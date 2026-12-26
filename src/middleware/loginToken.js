import crypto from 'node:crypto';
import { config } from '../config.js';
import { ApiError } from '../utils/errors.js';

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function extractToken(req) {
  const bearer = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '')?.[1] || '';
  return req.get('x-api-key') || bearer || req.query?.apiKey || req.query?.token || '';
}

/**
 * Requires the opaque token issued by /login on every protected endpoint.
 * An optional configured API_KEY acts as an admin bypass key.
 */
export function createLoginTokenAuth(tokens) {
  return (req, _res, next) => {
    const provided = extractToken(req);
    if (config.apiKey && safeEqual(provided, config.apiKey)) {
      req.auth = { admin: true, userId: null, via: 'admin-key' };
      return next();
    }
    const resolved = tokens.resolve(provided);
    if (!resolved) {
      return next(new ApiError(
        401,
        'Missing or invalid API key. Call /login first to obtain a new token.',
        'UNAUTHORIZED',
      ));
    }
    req.auth = { admin: false, ...resolved, via: 'login-token' };
    return next();
  };
}
