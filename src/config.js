import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.resolve(ROOT_DIR, process.env.DATA_DIR || 'data');

function parseBoolean(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(value);
}

export const config = {
  name: 'SBI Blance API',
  version: '1.0.0',
  port: Number(process.env.PORT) || 8081,
  host: process.env.HOST || '0.0.0.0',
  apiKey: process.env.API_KEY || '',
  corsOrigin: process.env.CORS_ORIGIN || '',
  trustProxy: parseBoolean(process.env.TRUST_PROXY, false),
  logLevel: process.env.LOG_LEVEL || 'info',
  dataDir: DATA_DIR,
  // Standalone VPS: Baileys auth state lives in ./data/baileys-session.db
  sessionDbPath: process.env.SESSION_DB_PATH || path.join(DATA_DIR, 'baileys-session.db'),
  messagesDbPath: process.env.MESSAGES_DB_PATH || path.join(DATA_DIR, 'messages.db'),
  sbiRecordsDbPath: process.env.SBI_RECORDS_DB_PATH || path.join(DATA_DIR, 'sbi-records.db'),
  authDbPath: process.env.AUTH_DB_PATH || path.join(DATA_DIR, 'auth-tokens.db'),
  sbiCsvPath: process.env.SBI_CSV_PATH || path.join(DATA_DIR, 'sbi-records.csv'),
  // direct = run Baileys inside this server (default for standalone VPS hosting)
  // bridge = use a separate running N1LUX WhatsApp API at BRIDGE_BASE_URL over HTTP/SSE
  // auto   = bridge if reachable, otherwise direct
  sbiMode: (process.env.SBI_MODE || 'direct').toLowerCase(),
  bridgeBaseUrl: (process.env.BRIDGE_BASE_URL || 'http://localhost:8080').replace(/\/+$/, ''),
  bridgeApiKey: process.env.BRIDGE_API_KEY ?? process.env.API_KEY ?? '',
  sbiNumber: (process.env.SBI_NUMBER || '919022690226').replace(/\D/g, ''),
  sbiSenderId: (process.env.SBI_SENDER_ID || '98848689123351').replace(/\D/g, ''),
  sbiBalanceMessage: process.env.SBI_BALANCE_MESSAGE || 'Get Balance??',
  sbiStatementMessage: process.env.SBI_STATEMENT_MESSAGE || 'Get Mini Statement??',
  sbiWaitTimeoutMs: Number(process.env.SBI_WAIT_TIMEOUT_MS) || 45_000,
  sbiQuietMs: Number(process.env.SBI_QUIET_MS) || 2_500,
  pushName: process.env.PUSH_NAME || 'SBI Blance API',
  markOnlineOnConnect: parseBoolean(process.env.MARK_ONLINE_ON_CONNECT, false),
  syncFullHistory: parseBoolean(process.env.SYNC_FULL_HISTORY, false),
  autoConnect: parseBoolean(process.env.AUTO_CONNECT, true),
  validateNumber: parseBoolean(process.env.VALIDATE_NUMBER, false),
  maxMessageLength: Number(process.env.MAX_MESSAGE_LENGTH) || 4096,
  sendRateLimitMax: Number(process.env.SEND_RATE_LIMIT_MAX) || 20,
  sendRateLimitWindowMs: Number(process.env.SEND_RATE_LIMIT_WINDOW_MS) || 60_000,
};

export const STATUS = Object.freeze({
  WAITING_FOR_QR: 'waiting_for_qr',
  QR_GENERATED: 'qr_generated',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected',
});
