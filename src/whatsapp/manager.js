import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  isJidBroadcast,
  isJidNewsletter,
  jidDecode,
  makeCacheableSignalKeyStore,
  useSqliteAuthState,
} from 'baileys';
import QRCode from 'qrcode';
import { config, STATUS } from '../config.js';
import { logger } from '../log.js';
import { getBoomStatusCode, ApiError } from '../utils/errors.js';
import { normalizeRecipient } from '../utils/phone.js';
import { labelForStatus } from '../utils/message.js';

const TERMINAL_CODES = new Set([
  DisconnectReason.loggedOut,
  DisconnectReason.forbidden,
  DisconnectReason.multideviceMismatch,
  DisconnectReason.connectionReplaced,
]);

const DISCONNECT_MESSAGES = {
  [DisconnectReason.loggedOut]: 'This device was removed from your WhatsApp account. Reconnect to pair again.',
  [DisconnectReason.connectionReplaced]: 'Another client connected using this session. Disconnect it or create a new session.',
  [DisconnectReason.forbidden]: 'WhatsApp refused access to this session (403).',
  [DisconnectReason.multideviceMismatch]: 'Multi-device mismatch (411). Delete the session and pair again.',
  [DisconnectReason.restartRequired]: 'Pairing complete — restarting connection.',
};

const GROUP_CACHE_TTL_MS = 5 * 60 * 1000;

export class WhatsAppManager extends EventEmitter {
  constructor({ store, bus }) {
    super();
    this.store = store;
    this.bus = bus;

    this.status = STATUS.DISCONNECTED;
    this.statusSince = new Date().toISOString();
    this.startedAt = Date.now();
    this.connectedAt = null;
    this.sessionCreatedAt = null;

    this.qr = null;
    this.qrRaw = null;
    this.qrGeneratedAt = null;
    this.qrExpiresAt = null;
    this.account = null;
    this.lastError = null;
    this.lastDisconnect = null;

    this.hasCredentials = false;
    this.sessionInvalid = false;
    this.socket = null;
    this.authHandle = null;
    this._connectInFlight = null;
    this._reconnectTimer = null;
    this._manualDisconnect = false;
    this._stopping = false;
    this._groups = new Map();
  }

  async start() {
    await fsp.mkdir(config.dataDir, { recursive: true });
    await this._loadSessionMetadata();
    if (config.autoConnect) {
      this.initiateConnect();
    } else {
      this._setStatus(STATUS.DISCONNECTED);
    }
  }

  async _loadSessionMetadata() {
    try {
      const stat = await fsp.stat(config.sessionDbPath);
      this.sessionCreatedAt = stat.birthtime.toISOString();
      this.hasCredentials = await this._dbHasCredentials();
    } catch {
      this.sessionCreatedAt = null;
      this.hasCredentials = false;
    }
  }

  async _dbHasCredentials() {
    try {
      const db = new (await import('node:sqlite')).DatabaseSync(config.sessionDbPath, { readOnly: true });
      try {
        const row = db.prepare("SELECT value FROM auth WHERE type = 'creds' AND id = 'creds'").get();
        if (!row?.value) return false;
        const creds = JSON.parse(row.value);
        return Boolean(creds?.me);
      } finally {
        db.close();
      }
    } catch {
      return false;
    }
  }

  snapshot() {
    return {
      service: config.name,
      version: config.version,
      status: this.status,
      connected: this.status === STATUS.CONNECTED,
      qr: this.qr,
      qrGeneratedAt: this.qrGeneratedAt,
      qrExpiresAt: this.qrExpiresAt,
      account: this.account,
      sessionExists: this.hasCredentials && !this.sessionInvalid,
      sessionCreatedAt: this.sessionCreatedAt,
      connectedAt: this.connectedAt,
      statusSince: this.statusSince,
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      lastError: this.lastError,
      lastDisconnect: this.lastDisconnect,
    };
  }

  async getStatus() {
    const snapshot = this.snapshot();
    if (!snapshot.sessionCreatedAt) {
      try {
        const stat = await fsp.stat(config.sessionDbPath);
        snapshot.sessionCreatedAt = stat.birthtime.toISOString();
      } catch {
        // no session yet
      }
    }
    return snapshot;
  }

  getQr() {
    return {
      status: this.status,
      qr: this.qr,
      generatedAt: this.qrGeneratedAt,
      expiresAt: this.qrExpiresAt,
      instructions: 'Open WhatsApp on your phone → Settings → Linked Devices → Link a Device, then scan this QR code.',
    };
  }

  getAccount() {
    if (this.status !== STATUS.CONNECTED || !this.account) {
      throw new ApiError(409, 'WhatsApp is not connected.', 'NOT_CONNECTED');
    }
    return this.account;
  }

  _setStatus(status) {
    if (this.status !== status) {
      this.status = status;
      this.statusSince = new Date().toISOString();
    }
    const snapshot = this.snapshot();
    this.emit('status', snapshot);
    this.bus?.broadcast('status', snapshot);
  }

  _clearReconnectTimer() {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
  }

  _scheduleReconnect(delayMs, { resetSocket = false } = {}) {
    if (this._stopping || this._manualDisconnect || this._reconnectTimer) return;
    this._reconnectTimer = setTimeout(async () => {
      this._reconnectTimer = null;
      if (this._stopping || this._manualDisconnect) return;
      if (resetSocket) await this._closeSocketAndAuth();
      await this._connect().catch(err => logger.error({ err }, 'Scheduled reconnect failed'));
    }, delayMs);
    this._reconnectTimer.unref?.();
  }

  /**
   * Starts the connection without blocking the HTTP response (connect() waits for login/QR scan).
   */
  async initiateConnect({ resetSession = false } = {}) {
    if (this._stopping) {
      throw new ApiError(503, 'Service is shutting down.', 'SHUTTING_DOWN');
    }
    this._manualDisconnect = false;
    this._clearReconnectTimer();

    if (resetSession || this.sessionInvalid) {
      await this.deleteSession();
      this._manualDisconnect = false;
    }

    if (this.status === STATUS.CONNECTED && this.socket?.user) {
      return this.snapshot();
    }

    if (this._connectInFlight) {
      return this.snapshot();
    }

    this._setStatus(this.hasCredentials ? STATUS.CONNECTING : STATUS.WAITING_FOR_QR);
    this._connectInFlight = this._connect()
      .catch(err => {
        logger.error({ err }, 'WhatsApp connect failed');
      })
      .finally(() => {
        this._connectInFlight = null;
      });

    return this.snapshot();
  }

  async _connect() {
    if (this._stopping || this._manualDisconnect) return;

    await this._closeSocketAndAuth();
    await fsp.mkdir(config.dataDir, { recursive: true });

    const auth = await useSqliteAuthState({
      dbPath: config.sessionDbPath,
      driver: 'node:sqlite',
    });
    this.authHandle = auth;
    try {
      fs.chmodSync(config.sessionDbPath, 0o600);
    } catch {
      // Windows / filesystem may not support POSIX permissions
    }

    this.hasCredentials = Boolean(auth.state.creds?.me);
    this.sessionInvalid = false;
    this.lastError = null;
    this.lastDisconnect = null;
    this.qr = null;
    this.qrRaw = null;
    this.qrGeneratedAt = null;
    this.qrExpiresAt = null;

    try {
      const stat = await fsp.stat(config.sessionDbPath);
      this.sessionCreatedAt = stat.birthtime.toISOString();
    } catch {
      // ignore
    }

    this._setStatus(this.hasCredentials ? STATUS.CONNECTING : STATUS.WAITING_FOR_QR);

    const sock = makeWASocket({
      logger: logger.child({ class: 'baileys' }),
      auth: {
        creds: auth.state.creds,
        keys: makeCacheableSignalKeyStore(auth.state.keys, logger),
      },
      autoConnect: false,
      browser: Browsers.macOS('Chrome'),
      markOnlineOnConnect: config.markOnlineOnConnect,
      syncFullHistory: config.syncFullHistory,
      ...(config.syncFullHistory ? { shouldSyncHistoryMessage: () => true } : {}),
      pushName: config.pushName,
      shouldIgnoreJid: jid => isJidBroadcast(jid) || isJidNewsletter(jid),
      getMessage: async key => this.store.getMessageForKey(key),
      cachedGroupMetadata: async jid => this._getCachedGroup(jid),
    });

    this.socket = sock;

    sock.ev.on('creds.update', () => {
      if (this.socket !== sock || this.authHandle !== auth) return;
      this.hasCredentials = true;
      Promise.resolve(auth.saveCreds()).catch(err => {
        logger.error({ err }, 'Failed to persist Baileys credentials');
      });
    });

    sock.ev.process(events => {
      if (this.socket !== sock) return;
      this._handleEvents(events).catch(err => {
        logger.error({ err }, 'Baileys event processing failed');
      });
    });

    try {
      await sock.connect();
    } catch (error) {
      if (this.socket !== sock || this._manualDisconnect || this._stopping) return;
      const code = getBoomStatusCode(error);
      logger.warn({ code, message: error?.message }, 'connect() rejected');

      if (TERMINAL_CODES.has(code)) {
        this._handleTerminalDisconnect(code, error);
        return;
      }

      // Typically means the QR codes expired before being scanned; retry to get fresh ones.
      this.lastError = { code, message: error?.message || 'Could not establish connection.' };
      this.qr = null;
      this._setStatus(STATUS.WAITING_FOR_QR);
      this._scheduleReconnect(3000, { resetSocket: true });
    }
  }

  _getCachedGroup(jid) {
    const entry = this._groups.get(jid);
    if (!entry) return undefined;
    if (Date.now() - entry.cachedAt > GROUP_CACHE_TTL_MS) {
      this._groups.delete(jid);
      return undefined;
    }
    return entry.metadata;
  }

  _cacheGroup(metadata) {
    if (!metadata?.id) return;
    this._groups.set(metadata.id, { metadata, cachedAt: Date.now() });
  }

  async _handleEvents(events) {
    const conn = events['connection.update'];
    if (conn) this._handleConnectionUpdate(conn);

    const history = events['messaging-history.set'];
    if (history) {
      for (const msg of history.messages || []) this.store.upsertMessage(msg);
      for (const contact of history.contacts || []) this.store.upsertContact(contact);
      for (const group of history.groups || []) this._cacheGroup(group);
      logger.debug(
        { chats: history.chats?.length, messages: history.messages?.length, progress: history.progress },
        'History sync received',
      );
      this.bus?.broadcast('history', {
        messages: history.messages?.length || 0,
        chats: history.chats?.length || 0,
        progress: history.progress,
      });
    }

    const upsert = events['messages.upsert'];
    if (upsert) {
      for (const msg of upsert.messages || []) {
        const saved = this.store.upsertMessage(msg);
        if (saved && (upsert.type === 'notify' || !msg.key?.fromMe)) {
          this.emit('message', saved);
          this.bus?.broadcast('message', saved);
        }
      }
    }

    const updates = events['messages.update'];
    if (updates) {
      for (const { key, update } of updates || []) {
        if (!key) continue;
        if (update?.status !== undefined && update?.status !== null) {
          this.store.updateStatus(key, update.status);
          const record = this.store.getById(`${key.remoteJid || ''}:${key.id || ''}:${key.fromMe ? 'me' : 'them'}`);
          if (record) {
            this.bus?.broadcast('message_status', {
              id: record.id,
              messageId: record.messageId,
              jid: record.jid,
              status: record.status,
              deliveryStatus: record.deliveryStatus,
            });
          }
        }
        if (update?.message) {
          this.store.upsertMessage({
            key,
            message: update.message,
            messageTimestamp: update.messageTimestamp,
            status: update.status,
          });
        }
      }
    }

    const receipts = events['message-receipt.update'];
    if (receipts) {
      for (const { key, receipt } of receipts || []) {
        if (!key || !receipt) continue;
        const status = receipt.readTimestamp
          ? 4
          : receipt.playedTimestamp
            ? 5
            : receipt.deliveryTimestamp
              ? 3
              : undefined;
        if (status !== undefined) {
          this.store.updateStatus(key, status);
          this.bus?.broadcast('message_status', {
            id: `${key.remoteJid || ''}:${key.id || ''}:${key.fromMe ? 'me' : 'them'}`,
            messageId: key.id,
            jid: key.remoteJid,
            status,
            deliveryStatus: labelForStatus(status),
          });
        }
      }
    }

    for (const contact of events['contacts.upsert'] || []) this.store.upsertContact(contact);
    for (const contact of events['contacts.update'] || []) this.store.upsertContact(contact);
    for (const group of events['groups.upsert'] || []) this._cacheGroup(group);
    for (const group of events['groups.update'] || []) {
      if (group.id) this._cacheGroup({ ...(this._getCachedGroup(group.id) || {}), ...group });
    }
  }

  _handleConnectionUpdate(update) {
    if (update.qr) {
      const rawQr = update.qr;
      QRCode.toDataURL(rawQr, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 320,
        color: { dark: '#0A1B2A', light: '#FFFFFF' },
      }).then(url => {
        if (this._stopping || this.status === STATUS.CONNECTED) return;
        this.qr = url;
        this.qrRaw = rawQr;
        this.qrGeneratedAt = new Date().toISOString();
        this.qrExpiresAt = new Date(Date.now() + 60_000).toISOString();
        this.lastError = null;
        this._setStatus(STATUS.QR_GENERATED);
        this.emit('qr', this.getQr());
        this.bus?.broadcast('qr', this.getQr());
      }).catch(err => {
        logger.error({ err }, 'Failed to render QR code');
      });
    }

    if (update.passkeyRequired) {
      this.lastError = {
        code: 'PASSKEY_REQUIRED',
        message: 'WhatsApp asked for passkey confirmation on your phone. Complete or cancel it in WhatsApp, then reconnect.',
      };
      this._setStatus(STATUS.DISCONNECTED);
      return;
    }

    if (update.loginFailure) {
      const failure = update.loginFailure;
      this.lastError = {
        code: failure.kind || failure.reason || 'LOGIN_FAILURE',
        message: failure.message || `WhatsApp refused the login (${failure.reason ?? 'unknown'}).`,
        expiresAt: failure.expiresAt,
      };
      logger.warn({ failure }, 'WhatsApp login failure');
      if (['banned', 'locked', 'logged-out', 'client-outdated', 'bad-client'].includes(failure.kind)) {
        this._setStatus(STATUS.DISCONNECTED);
        return;
      }
    }

    if (update.connection === 'connecting') {
      if (this.status !== STATUS.QR_GENERATED && this.status !== STATUS.WAITING_FOR_QR) {
        this._setStatus(STATUS.CONNECTING);
      }
    }

    if (update.connection === 'open') {
      this.qr = null;
      this.qrRaw = null;
      this.qrGeneratedAt = null;
      this.qrExpiresAt = null;
      this.hasCredentials = true;
      this.sessionInvalid = false;
      this.account = this._extractAccount(this.socket?.user);
      this.connectedAt = new Date().toISOString();
      this.lastError = null;
      this.lastDisconnect = null;
      this._setStatus(STATUS.CONNECTED);
      this.emit('ready', this.account);
      logger.info({ account: this.account?.jid }, 'WhatsApp connected');
    }

    if (update.connection === 'close') {
      const error = update.lastDisconnect?.error;
      const code = getBoomStatusCode(error);
      this.lastDisconnect = {
        code,
        reason: error?.message || DISCONNECT_MESSAGES[code] || 'Connection closed.',
        date: update.lastDisconnect?.date?.toISOString?.() || new Date().toISOString(),
        initiatedBy: update.lastDisconnect?.initiatedBy || undefined,
      };
      logger.warn({ code, reason: this.lastDisconnect.reason }, 'WhatsApp disconnected');

      if (TERMINAL_CODES.has(code)) {
        this._handleTerminalDisconnect(code, error);
        return;
      }

      if (this._manualDisconnect || this._stopping) {
        this._setStatus(STATUS.DISCONNECTED);
        return;
      }

      if (code === DisconnectReason.restartRequired) {
        // Expected immediately after QR pairing; Baileys reconnects automatically.
        this.qr = null;
        this.qrRaw = null;
        this._setStatus(STATUS.CONNECTING);
        return;
      }

      const socketStatus = this.socket?.status;
      if (socketStatus === 'reconnecting' || socketStatus === 'connecting') {
        this._setStatus(STATUS.CONNECTING);
      } else {
        this._setStatus(this.hasCredentials ? STATUS.CONNECTING : STATUS.WAITING_FOR_QR);
        this._scheduleReconnect(code ? 3000 : 5000, { resetSocket: true });
      }
    }
  }

  _handleTerminalDisconnect(code, error) {
    this.qr = null;
    this.qrRaw = null;
    this.qrGeneratedAt = null;
    this.qrExpiresAt = null;
    this.account = null;
    this.connectedAt = null;
    this.lastError = {
      code,
      message: DISCONNECT_MESSAGES[code] || error?.message || 'Session is no longer valid.',
    };
    if ([DisconnectReason.loggedOut, DisconnectReason.forbidden, DisconnectReason.multideviceMismatch].includes(code)) {
      this.sessionInvalid = true;
      this.hasCredentials = false;
    }
    this._clearReconnectTimer();
    this._setStatus(STATUS.DISCONNECTED);
  }

  _extractAccount(user) {
    if (!user?.id) return null;
    const decoded = jidDecode(user.id);
    return {
      jid: user.id,
      phoneNumber: decoded?.user || null,
      name: user.name || null,
      pushName: user.pushName || null,
      deviceId: decoded?.device ?? null,
      connectedAt: this.connectedAt,
    };
  }

  async sendMessage({ number, jid, message, validate } = {}) {
    if (this.status !== STATUS.CONNECTED || !this.socket?.user) {
      throw new ApiError(503, 'WhatsApp is not connected. Scan the QR code first.', 'NOT_CONNECTED');
    }
    if (typeof message !== 'string' || !message.trim()) {
      throw new ApiError(400, 'Message content is required.', 'INVALID_MESSAGE');
    }
    if (message.length > config.maxMessageLength) {
      throw new ApiError(
        400,
        `Message is too long (max ${config.maxMessageLength} characters).`,
        'MESSAGE_TOO_LONG',
      );
    }

    let target = normalizeRecipient(jid || number);

    if ((validate === true || (validate !== false && config.validateNumber)) && target.number) {
      try {
        const [result] = (await this.socket.onWhatsApp(target.jid)) || [];
        if (!result?.exists) {
          throw new ApiError(404, 'This number is not registered on WhatsApp.', 'NUMBER_NOT_ON_WHATSAPP');
        }
        target = { jid: result.jid || target.jid, number: target.number };
      } catch (error) {
        if (error instanceof ApiError) throw error;
        logger.warn({ err: error }, 'onWhatsApp lookup failed');
      }
    }

    try {
      const sent = await this.socket.sendMessage(target.jid, { text: message.trim() }, { linkPreview: null });
      const status = sent?.status ?? 2; // SERVER_ACK by default once sendMessage resolves
      const saved = this.store.upsertMessage(sent, { status });
      const record = saved || {
        id: `${target.jid}:${sent?.key?.id}:me`,
        jid: target.jid,
        messageId: sent?.key?.id,
        fromMe: true,
        text: message.trim(),
        status,
        deliveryStatus: labelForStatus(status),
        timestamp: Math.floor(Date.now() / 1000),
      };
      this.emit('message', record);
      this.bus?.broadcast('message', record);
      return {
        messageId: sent?.key?.id || record.messageId,
        jid: target.jid,
        number: target.number,
        deliveryStatus: labelForStatus(status),
        status,
        timestamp: record.timestamp,
        sentAt: new Date().toISOString(),
      };
    } catch (error) {
      logger.error({ err: error, jid: target.jid }, 'Failed to send WhatsApp message');
      throw new ApiError(
        502,
        `Failed to send message: ${error?.message || 'Unknown WhatsApp error'}`,
        'SEND_FAILED',
      );
    }
  }

  async disconnect() {
    this._manualDisconnect = true;
    this._clearReconnectTimer();
    if (this.socket) {
      try {
        await this.socket.disconnect();
      } catch (err) {
        logger.debug({ err }, 'socket.disconnect error');
      }
    }
    await this._closeSocketAndAuth();
    this.qr = null;
    this.qrRaw = null;
    this.account = null;
    this.connectedAt = null;
    this._setStatus(STATUS.DISCONNECTED);
    return this.snapshot();
  }

  async logout({ clearHistory = false } = {}) {
    this._manualDisconnect = true;
    this._clearReconnectTimer();
    if (this.socket && this.status === STATUS.CONNECTED) {
      try {
        await this.socket.logout();
      } catch (err) {
        logger.warn({ err }, 'sock.logout failed; removing local session anyway');
      }
    }
    await this._closeSocketAndAuth();
    await this._deleteSessionFiles();
    this.hasCredentials = false;
    this.sessionInvalid = false;
    this.sessionCreatedAt = null;
    this.account = null;
    this.qr = null;
    this.qrRaw = null;
    this.qrGeneratedAt = null;
    this.qrExpiresAt = null;
    this.connectedAt = null;
    this.lastError = null;
    this.lastDisconnect = null;
    if (clearHistory) this.store.clearMessages();
    this._setStatus(STATUS.DISCONNECTED);
    return this.snapshot();
  }

  async deleteSession() {
    this._manualDisconnect = true;
    this._clearReconnectTimer();
    await this._closeSocketAndAuth();
    await this._deleteSessionFiles();
    this.hasCredentials = false;
    this.sessionInvalid = false;
    this.sessionCreatedAt = null;
    this.account = null;
    this.qr = null;
    this.qrRaw = null;
    this.qrGeneratedAt = null;
    this.qrExpiresAt = null;
    this.connectedAt = null;
    this.lastError = null;
    this.lastDisconnect = null;
    this._setStatus(STATUS.DISCONNECTED);
    return this.snapshot();
  }

  async _closeSocketAndAuth() {
    const sock = this.socket;
    const auth = this.authHandle;
    this.socket = null;
    this.authHandle = null;

    if (sock) {
      try {
        if (sock.status !== 'destroyed') await sock.destroy();
      } catch (err) {
        logger.debug({ err }, 'socket.destroy error');
      }
    }
    if (auth) {
      try {
        auth.close();
      } catch (err) {
        logger.debug({ err }, 'auth.close error');
      }
    }
    // Give Windows a brief moment to release SQLite file handles.
    await new Promise(resolve => setTimeout(resolve, 50));
  }

  async _deleteSessionFiles() {
    const targets = [
      config.sessionDbPath,
      `${config.sessionDbPath}-wal`,
      `${config.sessionDbPath}-shm`,
    ];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      let remaining = false;
      for (const target of targets) {
        try {
          await fsp.unlink(target);
        } catch (err) {
          if (err.code !== 'ENOENT') remaining = true;
        }
      }
      if (!remaining) return;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    logger.warn('Some session files could not be deleted; check file locks.');
  }

  async stop() {
    this._stopping = true;
    this._manualDisconnect = true;
    this._clearReconnectTimer();
    await this._closeSocketAndAuth();
  }
}
