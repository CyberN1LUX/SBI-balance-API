import { getContentType, normalizeMessageContent } from 'baileys';

export const DELIVERY_STATUS = Object.freeze({
  0: 'failed',
  1: 'pending',
  2: 'sent',
  3: 'delivered',
  4: 'read',
  5: 'played',
});

export function labelForStatus(status) {
  return DELIVERY_STATUS[status] || 'pending';
}

/**
 * Extracts readable text and the message content type from a Baileys WAMessage.
 */
export function extractMessage(message) {
  const content = normalizeMessageContent(message?.message);
  const type = getContentType(content) || 'unknown';
  let text = '';

  if (content) {
    if (content.conversation) {
      text = content.conversation;
    } else if (content.extendedTextMessage?.text) {
      text = content.extendedTextMessage.text;
    } else {
      const captioned = ['imageMessage', 'videoMessage', 'documentMessage'];
      if (captioned.includes(type)) {
        text = content[type]?.caption || '';
      } else if (type === 'pollCreationMessage' || type === 'pollCreationMessageV2' || type === 'pollCreationMessageV3') {
        text = `[Poll] ${content[type]?.name || ''}`;
      } else if (type !== 'unknown') {
        text = `[${type}]`;
      }
    }
  }

  if (!text && message?.messageStubType) {
    text = `[System: ${message.messageStubType}]`;
  }

  return { text, type };
}
