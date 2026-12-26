export class ApiError extends Error {
  constructor(statusCode, message, code = 'API_ERROR', details = undefined) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * HTTP bridge to the self-hosted Node backend that owns the Baileys WhatsApp socket.
 * Baileys requires raw TCP/TLS sockets and local SQLite, which Cloudflare Workers
 * do not provide, so all WhatsApp operations are proxied to BACKEND_URL.
 */
export class BackendClient {
  constructor({ baseUrl, apiKey = '', fetchImpl = fetch } = {}) {
    this.baseUrl = (baseUrl || '').replace(/\/+$/, '');
    this.apiKey = apiKey || '';
    this.fetchImpl = fetchImpl;
  }

  get configured() {
    return Boolean(this.baseUrl);
  }

  _url(path, params = {}) {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(params || {})) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  async request(path, { method = 'GET', params, body, timeoutMs = 60_000 } = {}) {
    if (!this.configured) {
      throw new ApiError(503, 'BACKEND_URL is not configured. Set it with `wrangler secret put BACKEND_URL`.', 'BACKEND_NOT_CONFIGURED');
    }
    const headers = {
      Accept: 'application/json',
      ...(this.apiKey ? { 'x-api-key': this.apiKey } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    };
    let res;
    try {
      res = await this.fetchImpl(this._url(path, params), {
        method,
        headers,
        ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new ApiError(502, `WhatsApp backend is unreachable: ${err.message}`, 'BACKEND_UNAVAILABLE');
    }

    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      throw new ApiError(
        res.status,
        parsed?.error?.message || `WhatsApp backend returned HTTP ${res.status}.`,
        parsed?.error?.code || 'BACKEND_ERROR',
        parsed?.error?.details,
      );
    }
    return parsed || {};
  }

  login() {
    return this.request('/bank/api/login', { method: 'POST', body: {}, timeoutMs: 25_000 });
  }

  logout() {
    return this.request('/bank/api/logout', { method: 'POST', body: {}, timeoutMs: 25_000 });
  }

  checkBalance(params = {}) {
    return this.request('/bank/api/checkblance', { method: 'POST', body: params, timeoutMs: 60_000 });
  }

  miniStatement(params = {}) {
    return this.request('/bank/api/ministatement', { method: 'POST', body: params, timeoutMs: 60_000 });
  }

  status() {
    return this.request('/bank/api/status', { timeoutMs: 10_000 });
  }
}
