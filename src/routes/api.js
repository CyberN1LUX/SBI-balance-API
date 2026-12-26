import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { config, STATUS } from '../config.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export function createApiRouter({ manager, store, bus }) {
  const router = Router();

  const sendLimiter = rateLimit({
    windowMs: config.sendRateLimitWindowMs,
    limit: config.sendRateLimitMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many messages. Slow down to protect your WhatsApp account.' },
    },
  });

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: config.name,
      version: config.version,
      status: manager.status,
      uptimeSeconds: Math.floor((Date.now() - manager.startedAt) / 1000),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/status', asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await manager.getStatus() });
  }));

  router.get('/qr', (_req, res) => {
    res.json({ success: true, data: manager.getQr() });
  });

  router.get('/events', (req, res) => {
    bus.subscribe(req, res);
  });

  router.post('/connect', asyncHandler(async (req, res) => {
    const resetSession = req.body?.force === true || req.body?.reset === true;
    const data = await manager.initiateConnect({ resetSession });
    res.status(202).json({
      success: true,
      message: resetSession
        ? 'Session cleared. Connecting to WhatsApp…'
        : 'Connection initiated.',
      data,
    });
  }));

  router.post('/disconnect', asyncHandler(async (_req, res) => {
    const data = await manager.disconnect();
    res.json({ success: true, message: 'Disconnected from WhatsApp. Session kept.', data });
  }));

  router.post('/logout', asyncHandler(async (req, res) => {
    const data = await manager.logout({ clearHistory: req.body?.clearHistory === true });
    res.json({ success: true, message: 'Logged out and session deleted.', data });
  }));

  router.delete('/session', asyncHandler(async (_req, res) => {
    const data = await manager.deleteSession();
    res.json({ success: true, message: 'Local session deleted. Re-scan QR to reconnect.', data });
  }));

  router.get('/account', (_req, res) => {
    res.json({ success: true, data: manager.getAccount() });
  });

  router.post('/messages/send', sendLimiter, asyncHandler(async (req, res) => {
    const { number, jid, message, text, validate } = req.body || {};
    const data = await manager.sendMessage({
      number,
      jid,
      message: message ?? text,
      validate,
    });
    res.status(201).json({
      success: true,
      message: 'Message sent.',
      data,
    });
  }));

  router.get('/messages', (req, res) => {
    const data = store.listMessages({
      jid: req.query.jid,
      direction: req.query.direction,
      search: req.query.search,
      limit: req.query.limit,
      offset: req.query.offset,
    });
    res.json({ success: true, ...data });
  });

  router.get('/messages/incoming', (req, res) => {
    const data = store.listMessages({
      direction: 'incoming',
      jid: req.query.jid,
      search: req.query.search,
      limit: req.query.limit,
      offset: req.query.offset,
    });
    res.json({ success: true, ...data });
  });

  router.delete('/messages', (_req, res) => {
    const deleted = store.clearMessages();
    res.json({ success: true, deleted, message: 'Message history cleared.' });
  });

  router.get('/contacts', (req, res) => {
    const contacts = store.listContacts({ search: req.query.search, limit: req.query.limit });
    res.json({ success: true, total: contacts.length, data: contacts });
  });

  router.get('/stats', asyncHandler(async (_req, res) => {
    res.json({
      success: true,
      data: {
        ...store.getStats(),
        status: manager.status,
        connected: manager.status === STATUS.CONNECTED,
      },
    });
  }));

  router.get('/docs', (_req, res) => {
    res.json({
      success: true,
      data: {
        name: config.name,
        version: config.version,
        authentication: config.apiKey
          ? 'Send x-api-key header, Authorization: Bearer <key>, or ?apiKey=<key>'
          : 'No API key configured (set API_KEY env var to protect this API).',
        basePath: '/api',
        endpoints: [
          { method: 'GET', path: '/api/health', description: 'Service health check' },
          { method: 'GET', path: '/api/status', description: 'Connection status, QR data URL, account info' },
          { method: 'GET', path: '/api/qr', description: 'Current QR code and scan instructions' },
          { method: 'GET', path: '/api/events', description: 'Server-Sent Events stream (status, qr, message, message_status)' },
          { method: 'POST', path: '/api/connect', description: 'Start or reconnect WhatsApp. Body: { "force": true } to reset session', body: { force: false } },
          { method: 'POST', path: '/api/disconnect', description: 'Disconnect while keeping the saved session' },
          { method: 'POST', path: '/api/logout', description: 'Unlink device from WhatsApp and delete session. Body: { "clearHistory": false }' },
          { method: 'DELETE', path: '/api/session', description: 'Delete local session without unlinking on WhatsApp' },
          { method: 'GET', path: '/api/account', description: 'Connected account information' },
          { method: 'POST', path: '/api/messages/send', description: 'Send a text message', body: { number: '15551234567', message: 'Hello from N1LUX!', validate: false } },
          { method: 'GET', path: '/api/messages', description: 'Message history. Query: jid, direction=incoming|outgoing, search, limit, offset' },
          { method: 'GET', path: '/api/messages/incoming', description: 'Incoming messages only. Query: jid, search, limit, offset' },
          { method: 'DELETE', path: '/api/messages', description: 'Clear stored message history' },
          { method: 'GET', path: '/api/contacts', description: 'Known contacts. Query: search, limit' },
          { method: 'GET', path: '/api/stats', description: 'Message and contact counts' },
          { method: 'GET', path: '/api/docs', description: 'This endpoint reference' },
        ],
        statuses: Object.values(STATUS),
        deliveryStatuses: ['pending', 'sent', 'delivered', 'read', 'played', 'failed'],
      },
    });
  });

  router.use((_req, _res, next) => next(new ApiError(404, 'API endpoint not found.', 'NOT_FOUND')));

  return router;
}
