import {
  isJidGroup,
  isJidNewsletter,
  isLidUser,
  isPnUser,
  jidDecode,
  jidNormalizedUser,
} from 'baileys';
import { ApiError } from './errors.js';

/**
 * Accepts either an international phone number (with country code) or a WhatsApp JID.
 * Returns a canonical JID suitable for sock.sendMessage.
 */
export function normalizeRecipient(input, { allowJid = true } = {}) {
  if (typeof input !== 'string') {
    throw new ApiError(400, 'Recipient is required and must be a string.', 'INVALID_RECIPIENT');
  }

  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 128) {
    throw new ApiError(400, 'Recipient must be between 1 and 128 characters.', 'INVALID_RECIPIENT');
  }

  if (trimmed.includes('@')) {
    if (!allowJid) {
      throw new ApiError(400, 'JID recipients are not allowed here. Provide a phone number.', 'INVALID_RECIPIENT');
    }

    const jid = jidNormalizedUser(trimmed.toLowerCase());
    const allowed = isPnUser(jid) || isLidUser(jid) || isJidGroup(jid) || isJidNewsletter(jid);
    if (!allowed) {
      throw new ApiError(
        400,
        'Unsupported JID. Use a user (@s.whatsapp.net / @lid), group (@g.us) or channel (@newsletter) JID.',
        'INVALID_RECIPIENT',
      );
    }
    return { jid, number: isPnUser(jid) ? jidDecode(jid)?.user || null : null };
  }

  const digits = trimmed.replace(/[\s+\-().]/g, '');
  if (!/^\d{8,15}$/.test(digits)) {
    throw new ApiError(
      400,
      'Invalid phone number. Include the country code and use 8 to 15 digits (e.g. 15551234567).',
      'INVALID_RECIPIENT',
    );
  }
  if (digits.startsWith('0')) {
    throw new ApiError(
      400,
      'Phone number must start with the country code, not 0 (e.g. 15551234567).',
      'INVALID_RECIPIENT',
    );
  }

  return { jid: `${digits}@s.whatsapp.net`, number: digits };
}
