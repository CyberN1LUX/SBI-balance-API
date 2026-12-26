import { Router } from 'express';
import { config } from '../config.js';
import { asyncHandler } from '../utils/errors.js';

export function createBankHandlers({ sbi, records, transport, store, tokens }) {
  const handle = method => asyncHandler(async (req, res) => {
    const params = { ...(req.query || {}), ...(req.body || {}), userId: req.auth?.userId || null };
    const data = await sbi[method](params);
    res.json(data);
  });

  return {
    login: asyncHandler(async (req, res) => {
      const data = await transport.login({ waitMs: req.query?.waitMs });
      const issued = tokens.issue();
      res.json({
        ...data,
        success: true,
        status: data.status || 'qr_generated',
        display: 'inline',
        downloadable: false,
        // Opaque, non-decodable per-user API key returned once at login
        apiKey: issued.token,
        token: issued.token,
        tokenType: issued.tokenType,
        tokenLength: issued.tokenLength,
        userId: issued.userId,
        authorization: 'Send "x-api-key: <apiKey>" or "Authorization: Bearer <apiKey>" on every API request.',
        tokenNote: 'Random 96-character opaque token (384 bits). Not a JWT; cannot be decoded. Only its SHA-256 hash is stored.',
      });
    }),
    logout: asyncHandler(async (req, res) => {
      const revokedTokens = req.auth?.userId ? tokens.revokeUser(req.auth.userId) : 0;
      const session = await transport.logout();
      const deletedMessages = store.clearMessages();
      const deletedRecords = records.clearRecords();
      res.json({
        ...session,
        message: 'Logged out: old session and WhatsApp data deleted. Payments Excel preserved.',
        tokenRevoked: revokedTokens > 0,
        revokedTokens,
        userId: req.auth?.userId || null,
        deletedMessages,
        deletedRecords,
        excelFile: config.sbiCsvPath,
        excelPreserved: true,
        loginUrl: '/bank/api/login',
      });
    }),
    checkBalance: handle('checkBalance'),
    miniStatement: handle('miniStatement'),
    history: (req, res) => {
      const data = records.list({
        type: req.query.type,
        limit: req.query.limit,
        offset: req.query.offset,
        userId: req.auth?.userId || null,
      });
      res.json({ success: true, ...data });
    },
    exportCsv: (req, res) => {
      const csv = records.exportCsv({
        type: req.query.type,
        userId: req.auth?.userId || null,
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="sbi-records.csv"');
      res.send(csv);
    },
    status: asyncHandler(async (_req, res) => {
      res.json({
        success: true,
        data: {
          mode: transport.activeMode,
          connected: await transport.isConnected(),
          whatsapp: await transport.getBridgeStatus(),
          authenticatedUserId: _req.auth?.userId || null,
        },
      });
    }),
    docs: (req, res) => {
      res.json({ success: true, data: sbi.getDocs(), userId: req.auth?.userId || null });
    },
  };
}

export function createBankRouter({ handlers, loginToken }) {
  const router = Router();

  // Public: login issues the opaque token + inline QR (GET works directly in a browser)
  for (const method of ['get', 'post']) {
    router[method]('/api/login', handlers.login);
    router[method]('/login', handlers.login);
  }

  // Every other bank endpoint requires the login token (or optional admin API_KEY)
  const protect = handler => [loginToken, handler];

  for (const method of ['get', 'post']) {
    router[method]('/api/logout', ...protect(handlers.logout));
    router[method]('/logout', ...protect(handlers.logout));

    // Balance & mini statement (normal URL format + curl POST JSON)
    router[method]('/api/checkblance', ...protect(handlers.checkBalance));
    router[method]('/checkblance', ...protect(handlers.checkBalance));
    router[method]('/api/checkbalance', ...protect(handlers.checkBalance));
    router[method]('/checkbalance', ...protect(handlers.checkBalance));

    router[method]('/api/ministatement', ...protect(handlers.miniStatement));
    router[method]('/ministatement', ...protect(handlers.miniStatement));
    router[method]('/api/getministatement', ...protect(handlers.miniStatement));
    router[method]('/getministatement', ...protect(handlers.miniStatement));
    router[method]('/api/mini-statement', ...protect(handlers.miniStatement));
    router[method]('/mini-statement', ...protect(handlers.miniStatement));
  }

  router.get('/api/status', ...protect(handlers.status));
  router.get('/status', ...protect(handlers.status));
  router.get('/api/docs', ...protect(handlers.docs));
  router.get('/docs', ...protect(handlers.docs));
  router.get('/api/history', ...protect(handlers.history));
  router.get('/history', ...protect(handlers.history));
  router.get('/api/export.csv', ...protect(handlers.exportCsv));
  router.get('/export.csv', ...protect(handlers.exportCsv));

  return router;
}
