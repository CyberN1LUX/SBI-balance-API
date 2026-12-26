import { Router } from 'express';
import { config } from '../config.js';
import { asyncHandler } from '../utils/errors.js';

export function createBankHandlers({ sbi, records, transport, store }) {
  const handle = method => asyncHandler(async (req, res) => {
    const params = { ...(req.query || {}), ...(req.body || {}) };
    const data = await sbi[method](params);
    res.json(data);
  });

  return {
    login: asyncHandler(async (req, res) => {
      const data = await transport.login({ waitMs: req.query?.waitMs });
      res.json(data);
    }),
    logout: asyncHandler(async (_req, res) => {
      const session = await transport.logout();
      const deletedMessages = store.clearMessages();
      const deletedRecords = records.clearRecords();
      res.json({
        ...session,
        message: 'Logged out: old session and WhatsApp data deleted. Payments Excel preserved.',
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
      });
      res.json({ success: true, ...data });
    },
    exportCsv: (req, res) => {
      const csv = records.exportCsv({ type: req.query.type });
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
        },
      });
    }),
    docs: (_req, res) => {
      res.json({ success: true, data: sbi.getDocs() });
    },
  };
}

export function createBankRouter({ handlers }) {
  const router = Router();

  // Login / logout (GET works directly in the browser or plain URL, POST also supported)
  for (const method of ['get', 'post']) {
    router[method]('/api/login', handlers.login);
    router[method]('/login', handlers.login);
    router[method]('/api/logout', handlers.logout);
    router[method]('/logout', handlers.logout);

    // Balance & mini statement (normal URL format + curl POST JSON)
    router[method]('/api/checkblance', handlers.checkBalance);
    router[method]('/checkblance', handlers.checkBalance);
    router[method]('/api/checkbalance', handlers.checkBalance);
    router[method]('/checkbalance', handlers.checkBalance);

    router[method]('/api/ministatement', handlers.miniStatement);
    router[method]('/ministatement', handlers.miniStatement);
    router[method]('/api/getministatement', handlers.miniStatement);
    router[method]('/getministatement', handlers.miniStatement);
    router[method]('/api/mini-statement', handlers.miniStatement);
    router[method]('/mini-statement', handlers.miniStatement);
  }

  router.get('/api/status', handlers.status);
  router.get('/status', handlers.status);
  router.get('/api/docs', handlers.docs);
  router.get('/docs', handlers.docs);
  router.get('/api/history', handlers.history);
  router.get('/history', handlers.history);
  router.get('/api/export.csv', handlers.exportCsv);
  router.get('/export.csv', handlers.exportCsv);

  return router;
}
