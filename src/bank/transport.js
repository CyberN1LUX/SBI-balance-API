import { config, STATUS } from '../config.js';
import { logger } from '../log.js';
import { ApiError } from '../utils/errors.js';

/**
 * Gives the SBI API access to the same WhatsApp session in two ways:
 *  - bridge: talk to the already-running parent WhatsApp API over HTTP + SSE
 *            (both servers can stay online with one Baileys socket)
 *  - direct: run the copied Baileys backend itself using SESSION_DB_PATH
 *            (stop the parent server first when sharing its session DB)
 */
export class SbiTransport {
  constructor({
    manager,
    mode = config.sbiMode,
    bridgeBaseUrl = config.bridgeBaseUrl,
    bridgeApiKey = config.bridgeApiKey,
  } = {}) {
    this.manager = manager;
    this.configuredMode = ['auto', 'bridge', 'direct'].includes(mode) ? mode : 'auto';
    this.bridgeBaseUrl = bridgeBaseUrl.replace(/\/+$/, '');
    this.bridgeApiKey = bridgeApiKey || '';
    this.activeMode = null;
    this.listeners = new Set();
    this._sseController = null;
    this._stopped = false;
    this._reconnectTimer = null;
  }

  async init() {
    if (this.configuredMode === 'auto') {
      this.activeMode = (await this._probeBridge()) ? 'bridge' : 'direct';
    } else {
      this.activeMode = this.configuredMode;
    }

    if (this.activeMode === 'bridge') {
      this._startSse();
    } else {
      await this.manager.start();
      this.manager.on('message', msg => this._emit(msg));
    }
    logger.info(
      { mode: this.activeMode, bridgeBaseUrl: this.activeMode === 'bridge' ? this.bridgeBaseUrl : undefined },
      'SBI WhatsApp transport ready',
    );
  }

  _headers() {
    return {
      ...(this.bridgeApiKey ? { 'x-api-key': this.bridgeApiKey } : {}),
    };
  }

  async _probeBridge() {
    try {
      const res = await fetch(`${this.bridgeBaseUrl}/api/health`, {
        headers: this._headers(),
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) return false;
      const body = await res.json();
      return body?.ok === true;
    } catch {
      return false;
    }
  }

  async isConnected() {
    if (this.activeMode === 'bridge') {
      try {
        const res = await fetch(`${this.bridgeBaseUrl}/api/status`, {
          headers: this._headers(),
          signal: AbortSignal.timeout(3000),
        });
        if (!res.ok) return false;
        const body = await res.json();
        return body?.data?.connected === true;
      } catch {
        return false;
      }
    }
    return this.manager.status === STATUS.CONNECTED;
  }

  async getBridgeStatus() {
    if (this.activeMode !== 'bridge') return this.manager.snapshot();
    try {
      const res = await fetch(`${this.bridgeBaseUrl}/api/status`, {
        headers: this._headers(),
        signal: AbortSignal.timeout(3000),
      });
      const body = await res.json();
      return body?.data || null;
    } catch {
      return null;
    }
  }

  async logout() {
    if (this.activeMode === 'bridge') {
      let res;
      try {
        res = await fetch(`${this.bridgeBaseUrl}/api/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...this._headers() },
          body: JSON.stringify({ clearHistory: true }),
          signal: AbortSignal.timeout(20_000),
        });
      } catch (err) {
        throw new ApiError(502, `WhatsApp bridge is unreachable: ${err.message}`, 'BRIDGE_UNAVAILABLE');
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new ApiError(
          res.status,
          body?.error?.message || 'Failed to log out from WhatsApp.',
          body?.error?.code || 'LOGOUT_FAILED',
        );
      }
    } else {
      await this.manager.logout({ clearHistory: true });
    }
    return {
      success: true,
      status: 'disconnected',
      connected: false,
      sessionDeleted: true,
      oldDataDeleted: true,
    };
  }

  async login({ waitMs = 8000 } = {}) {
    const deadline = Date.now() + Math.min(Math.max(Number(waitMs) || 8000, 1000), 30_000);
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    if (this.activeMode === 'bridge') {
      let res;
      try {
        res = await fetch(`${this.bridgeBaseUrl}/api/connect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...this._headers() },
          body: JSON.stringify({ force: true }),
          signal: AbortSignal.timeout(20_000),
        });
      } catch (err) {
        throw new ApiError(502, `WhatsApp bridge is unreachable: ${err.message}`, 'BRIDGE_UNAVAILABLE');
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new ApiError(
          res.status,
          body?.error?.message || 'Failed to start a new WhatsApp login.',
          body?.error?.code || 'LOGIN_FAILED',
        );
      }

      let status = await this.getBridgeStatus();
      while (Date.now() < deadline && !status?.qr && status?.status !== 'connected') {
        await sleep(250);
        status = await this.getBridgeStatus();
      }
      return this._loginResponse(status);
    }

    await this.manager.initiateConnect({ resetSession: true });
    let status = this.manager.getQr();
    while (Date.now() < deadline && !status.qr && this.manager.status !== 'connected') {
      await sleep(250);
      status = this.manager.getQr();
    }
    return this._loginResponse({
      status: this.manager.status,
      connected: this.manager.status === 'connected',
      qr: status.qr || this.manager.qr,
      qrGeneratedAt: status.generatedAt || this.manager.qrGeneratedAt,
      qrExpiresAt: status.expiresAt || this.manager.qrExpiresAt,
      account: this.manager.account,
    });
  }

  _loginResponse(status) {
    const connected = status?.connected === true || status?.status === 'connected';
    return {
      success: true,
      message: connected
        ? 'WhatsApp is already connected with a new session.'
        : 'New login started. Scan the inline QR below to link a new WhatsApp session.',
      status: status?.status || (connected ? 'connected' : 'qr_generated'),
      connected,
      qr: status?.qr || null,
      qrGeneratedAt: status?.qrGeneratedAt || null,
      qrExpiresAt: status?.qrExpiresAt || null,
      instructions: 'Open WhatsApp on your phone → Settings → Linked Devices → Link a Device, then scan this QR code.',
      display: 'inline',
      downloadable: false,
      webUrl: this.activeMode === 'bridge' ? this.bridgeBaseUrl : `http://localhost:${config.port}`,
      sessionCreated: true,
      excelPreserved: true,
      account: status?.account || null,
    };
  }

  async send({ number, message }) {
    if (this.activeMode === 'bridge') {
      let res;
      try {
        res = await fetch(`${this.bridgeBaseUrl}/api/messages/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...this._headers() },
          body: JSON.stringify({ number, message, validate: false }),
          signal: AbortSignal.timeout(20_000),
        });
      } catch (err) {
        throw new ApiError(502, `WhatsApp bridge is unreachable: ${err.message}`, 'BRIDGE_UNAVAILABLE');
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new ApiError(
          res.status,
          body?.error?.message || 'Failed to send message through WhatsApp bridge.',
          body?.error?.code || 'SEND_FAILED',
        );
      }
      return body?.data || null;
    }
    return this.manager.sendMessage({ number, message, validate: false });
  }

  onMessage(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  _emit(msg) {
    if (!msg || msg.fromMe) return;
    for (const listener of this.listeners) {
      try {
        listener(msg);
      } catch (err) {
        logger.warn({ err }, 'SBI message listener failed');
      }
    }
  }

  _startSse() {
    if (this._stopped) return;
    const controller = new AbortController();
    this._sseController = controller;

    (async () => {
      try {
        const res = await fetch(`${this.bridgeBaseUrl}/api/events`, {
          headers: { Accept: 'text/event-stream', ...this._headers() },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) throw new Error(`SSE HTTP ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!this._stopped) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';
          for (const block of blocks) {
            const event = this._parseSseBlock(block);
            if (event?.event === 'message' && event.data) this._emit(event.data);
          }
        }
      } catch (err) {
        if (!this._stopped) {
          logger.debug({ err: err.message }, 'WhatsApp bridge SSE disconnected');
        }
      } finally {
        if (!this._stopped) {
          this._reconnectTimer = setTimeout(() => this._startSse(), 2000);
          this._reconnectTimer.unref?.();
        }
      }
    })();
  }

  _parseSseBlock(block) {
    let event = '';
    const dataLines = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return null;
    try {
      return { event, data: JSON.parse(dataLines.join('\n')) };
    } catch {
      return null;
    }
  }

  close() {
    this._stopped = true;
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    this._sseController?.abort();
    this.listeners.clear();
  }
}
