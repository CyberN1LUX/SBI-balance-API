import crypto from 'node:crypto';
import { config } from '../config.js';
import { ApiError } from '../utils/errors.js';

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function apiKeyAuth(req, res, next) {
  if (!config.apiKey) return next();

  const bearer = req.get('authorization')?.replace(/^Bearer\s+/i, '');
  const provided = req.get('x-api-key') || bearer || req.query?.apiKey;
  if (typeof provided === 'string' && safeEqual(provided, config.apiKey)) {
    return next();
  }
  return next(new ApiError(401, 'Invalid or missing API key.', 'UNAUTHORIZED'));
}
