import { config } from '../config.js';
import { logger } from '../log.js';
import { ApiError } from '../utils/errors.js';
import { normalizeRecipient } from '../utils/phone.js';
import { parseBalance, parseStatement, isBalanceText, isStatementText } from './parser.js';

const PLACEHOLDER_RE = /^\[(buttonsMessage|listMessage|interactiveMessage|templateMessage|buttonsResponseMessage|listResponseMessage|protocolMessage)\]$/i;

function resolveTrigger({ type, requested }) {
  const text = String(requested).trim();
  if (type === 'balance' && /^(bal|balance|get balance)/i.test(text)) {
    return config.sbiBalanceMessage;
  }
  if (type === 'statement' && /^(98|mini|get mini statement)/i.test(text)) {
    return config.sbiStatementMessage;
  }
  return text;
}

export class SbiService {
  constructor({ transport, records }) {
    this.transport = transport;
    this.records = records;
  }

  async checkBalance(options = {}) {
    return this._execute({ type: 'balance', ...options });
  }

  async miniStatement(options = {}) {
    return this._execute({ type: 'statement', ...options });
  }

  async _execute({ type, number, message, timeoutMs, userId = null } = {}) {
    if (!(await this.transport.isConnected())) {
      throw new ApiError(503, 'WhatsApp is not connected. Scan the QR code first.', 'NOT_CONNECTED');
    }

    let target;
    try {
      target = normalizeRecipient(number || config.sbiNumber);
    } catch (err) {
      throw new ApiError(400, err.message, 'INVALID_NUMBER');
    }

    const requestedMessage = String(
      message ?? (type === 'balance' ? config.sbiBalanceMessage : config.sbiStatementMessage),
    ).trim();
    const trigger = resolveTrigger({ type, requested: requestedMessage });
    if (!trigger) {
      throw new ApiError(400, 'SBI message trigger is required.', 'INVALID_MESSAGE');
    }
    if (trigger.length > config.maxMessageLength) {
      throw new ApiError(400, `Message is too long (max ${config.maxMessageLength} characters).`, 'MESSAGE_TOO_LONG');
    }

    const limitMs = Math.min(Math.max(Number(timeoutMs) || config.sbiWaitTimeoutMs, 1000), 180_000);
    const startedAtMs = Date.now();
    const startedAtSec = Math.floor(startedAtMs / 1000) - 2;
    const targetJid = target.jid;

    const collected = [];
    const seen = new Set();

    const unsubscribe = this.transport.onMessage(msg => {
      const text = typeof msg?.text === 'string' ? msg.text.trim() : '';
      if (!text || PLACEHOLDER_RE.test(text)) return;
      const jid = msg.jid || '';
      const fromSbi = jid === targetJid || jid.includes(config.sbiSenderId);
      const looksLikeReply = isBalanceText(text) || isStatementText(text);
      if (!fromSbi && !looksLikeReply) return;
      const timestamp = Number(msg.timestamp) || Math.floor(Date.now() / 1000);
      if (timestamp < startedAtSec) return;
      const key = `${jid}:${msg.messageId || text}`;
      if (seen.has(key)) return;
      seen.add(key);
      collected.push({ jid, text, timestamp, receivedAtMs: Date.now() });
    });

    const sent = await this.transport.send({ number: target.number, message: trigger });

    try {
      const matched = await this._waitForReply({ type, collected, limitMs, startedAtMs });
      const rawMessages = collected.map(item => item.text);
      const reply = matched || collected.find(item => type === 'balance' ? isBalanceText(item.text) : isStatementText(item.text));

      if (!reply) {
        const error = `Timed out after ${limitMs} ms waiting for SBI ${type} reply on WhatsApp.`;
        const recordId = this.records.save({
          userId,
          type,
          status: 'timeout',
          recipient: targetJid,
          sender: null,
          trigger,
          message: null,
          statement: null,
          rawMessages,
          error,
        });
        throw new ApiError(504, error, 'SBI_REPLY_TIMEOUT', {
          recipient: targetJid,
          trigger,
          receivedMessages: rawMessages,
          recordId,
        });
      }

      if (type === 'balance') {
        const parsed = parseBalance(reply.text);
        const result = {
          success: true,
          service: config.name,
          type: 'balance',
          recipient: targetJid,
          from: reply.jid,
          requestedMessage,
          sentMessage: trigger,
          messageId: sent?.messageId || null,
          account: parsed?.account ?? null,
          balance: parsed?.balance ?? null,
          currency: 'INR',
          message: reply.text,
          rawMessage: reply.text,
          rawMessages,
          receivedAt: new Date(reply.receivedAtMs).toISOString(),
          durationMs: reply.receivedAtMs - startedAtMs,
        };
        result.userId = userId;
        result.recordId = this.records.save({
          userId,
          type,
          status: 'success',
          recipient: targetJid,
          sender: reply.jid,
          trigger,
          account: result.account,
          balance: result.balance,
          currency: 'INR',
          message: result.message,
          statement: null,
          rawMessages,
          error: null,
        });
        return result;
      }

      const fullStatement = collected
        .filter(item => isStatementText(item.text) || !/Please wait/i.test(item.text))
        .map(item => item.text)
        .join('\n')
        .trim() || reply.text;
      const parsed = parseStatement(fullStatement);
      const result = {
        success: true,
        service: config.name,
        type: 'ministatement',
        recipient: targetJid,
        from: reply.jid,
        requestedMessage,
        sentMessage: trigger,
        messageId: sent?.messageId || null,
        account: parsed?.account ?? null,
        balance: parsed?.balance ?? null,
        currency: 'INR',
        transactions: parsed?.transactions ?? [],
        statement: fullStatement,
        rawMessages,
        receivedAt: new Date(reply.receivedAtMs).toISOString(),
        durationMs: reply.receivedAtMs - startedAtMs,
      };
      result.userId = userId;
      result.recordId = this.records.save({
        userId,
        type,
        status: 'success',
        recipient: targetJid,
        sender: reply.jid,
        trigger,
        account: result.account,
        balance: result.balance,
        currency: 'INR',
        message: fullStatement,
        statement: fullStatement,
        transactions: result.transactions,
        rawMessages,
        error: null,
      });
      return result;
    } finally {
      unsubscribe();
    }
  }

  _waitForReply({ type, collected, limitMs, startedAtMs }) {
    const quietMs = Math.min(config.sbiQuietMs, Math.max(limitMs - 1000, 0));
    return new Promise(resolve => {
      let settled = false;
      let quietTimer = null;

      const finish = item => {
        if (settled) return;
        settled = true;
        if (quietTimer) clearInterval(quietTimer);
        resolve(item || null);
      };

      const evaluate = () => {
        if (settled) return;
        if (type === 'balance') {
          const reply = collected.find(item => isBalanceText(item.text));
          if (reply) return finish(reply);
        } else {
          const statementItems = collected.filter(item => isStatementText(item.text));
          if (statementItems.length) {
            const last = statementItems[statementItems.length - 1];
            const idleFor = Date.now() - last.receivedAtMs;
            const anyRecent = collected.some(item => Date.now() - item.receivedAtMs < quietMs);
            if (!anyRecent || idleFor >= quietMs) {
              return finish(last);
            }
          }
        }
      };

      // Poll lightly so both new messages and the quiet window are handled reliably.
      const poll = setInterval(() => {
        evaluate();
        if (Date.now() - startedAtMs >= limitMs) {
          clearInterval(poll);
          evaluate();
          finish(null);
        }
      }, 150);
      quietTimer = poll;
    });
  }

  getDocs() {
    return {
      service: config.name,
      basePath: '/bank/api',
      authentication: {
        type: 'opaque-token',
        tokenLength: 96,
        decodable: false,
        howToGet: 'GET or POST /login returns a unique 96-character random apiKey/token plus inline QR.',
        howToUse: 'Send "x-api-key: <apiKey>", "Authorization: Bearer <apiKey>" or "?apiKey=<apiKey>" on all endpoints except /login and /health.',
        userIsolation: 'Each login creates a separate userId. /history and /export.csv return only that user\'s records; /logout revokes that user\'s tokens.',
        storage: 'Only SHA-256 hashes are stored in SQLite (auth-tokens.db).',
      },
      whatsappSession: {
        mode: this.transport.activeMode,
        bridgeBaseUrl: this.transport.activeMode === 'bridge' ? config.bridgeBaseUrl : null,
        sessionDbPath: this.transport.activeMode === 'direct' ? config.sessionDbPath : null,
      },
      defaults: {
        sbiNumber: config.sbiNumber,
        sbiSenderId: config.sbiSenderId,
        balanceMessage: config.sbiBalanceMessage,
        balanceAliases: ['BAL', 'balance'],
        statementMessage: config.sbiStatementMessage,
        statementAliases: ['98', 'mini', 'Get Mini Statement📑'],
        waitTimeoutMs: config.sbiWaitTimeoutMs,
      },
      endpoints: [
        {
          method: 'GET|POST',
          path: '/bank/api/logout',
          description: 'Log out WhatsApp, delete old session and WhatsApp/message data; payments Excel stays intact.',
          alias: '/logout',
          exampleCurl: `curl.exe http://localhost:${config.port}/bank/api/logout`,
        },
        {
          method: 'GET|POST',
          path: '/bank/api/login',
          description: 'Create a fresh session and return an inline (non-downloadable) QR PNG data URL for the web page. After scanning, status becomes connected.',
          alias: '/login',
          exampleCurl: `curl.exe http://localhost:${config.port}/bank/api/login`,
        },
        {
          method: 'POST|GET',
          path: '/bank/api/checkblance',
          description: 'Send BAL to SBI WhatsApp number and return the exact Available Balance reply as JSON.',
          body: { number: config.sbiNumber, message: config.sbiBalanceMessage, timeoutMs: config.sbiWaitTimeoutMs },
          alias: '/checkblance',
          exampleCurl: `curl.exe -H "x-api-key: $key" http://localhost:${config.port}/bank/api/checkblance`,
        },
        {
          method: 'POST|GET',
          path: '/bank/api/ministatement',
          description: 'Send 98 (Get Mini Statement) to SBI WhatsApp number and return full statement JSON.',
          body: { number: config.sbiNumber, message: config.sbiStatementMessage, timeoutMs: config.sbiWaitTimeoutMs },
          alias: '/ministatement',
          exampleCurl: `curl.exe -H "x-api-key: $key" http://localhost:${config.port}/bank/api/ministatement`,
        },
        {
          method: 'GET',
          path: '/bank/api/history',
          description: 'Stored SBI balance/statement records. Query: type=balance|statement, limit, offset',
        },
        {
          method: 'GET',
          path: '/bank/api/export.csv',
          description: 'Download all stored records as Excel-compatible CSV. Query: type=balance|statement',
        },
        {
          method: 'GET',
          path: '/bank/api/status',
          description: 'WhatsApp connection status and SBI transport mode',
        },
      ],
      storage: {
        authTokensSqlite: config.authDbPath,
        sqlite: config.sbiRecordsDbPath,
        excelCsv: config.sbiCsvPath,
      },
    };
  }
}
