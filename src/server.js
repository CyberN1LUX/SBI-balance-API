import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { logger } from './log.js';
import { MessageStore } from './db/store.js';
import { EventBus } from './events/bus.js';
import { WhatsAppManager } from './whatsapp/manager.js';
import { apiKeyAuth } from './middleware/apiKey.js';
import { createApiRouter } from './routes/api.js';
import { SbiRecordStore } from './bank/store.js';
import { SbiTransport } from './bank/transport.js';
import { SbiService } from './bank/sbi.js';
import { createBankHandlers, createBankRouter } from './routes/bank.js';
import { ApiError } from './utils/errors.js';

export function createApp() {
  const bus = new EventBus();
  const store = new MessageStore(config.messagesDbPath);
  const manager = new WhatsAppManager({ store, bus });
  const sbiStore = new SbiRecordStore({
    dbPath: config.sbiRecordsDbPath,
    csvPath: config.sbiCsvPath,
  });
  const transport = new SbiTransport({ manager });
  const sbi = new SbiService({ transport, records: sbiStore });
  const bankHandlers = createBankHandlers({ sbi, records: sbiStore, transport, store });

  const app = express();
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  }));

  if (config.corsOrigin) {
    app.use(cors({
      origin: config.corsOrigin.split(',').map(origin => origin.trim()),
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    }));
  }

  app.use(express.json({ limit: '64kb' }));

  app.use('/api', (req, res, next) => {
    if (req.path === '/health') return next();
    return apiKeyAuth(req, res, next);
  });
  app.use('/api', createApiRouter({ manager, store, bus }));

  app.use('/bank/api', apiKeyAuth);
  app.use((req, res, next) => {
    if (['/login', '/logout', '/checkblance', '/ministatement', '/history', '/status', '/docs'].includes(req.path)) {
      return apiKeyAuth(req, res, next);
    }
    return next();
  });
  const bankRouter = createBankRouter({ handlers: bankHandlers });
  app.use('/bank', bankRouter);
  app.use('/', bankRouter);

  app.get('/', (_req, res) => {
    res.json({
      ok: true,
      service: config.name,
      version: config.version,
      docs: '/bank/api/docs',
      endpoints: [
        '/bank/api/login', '/bank/api/logout',
        '/bank/api/checkblance', '/bank/api/ministatement',
        '/bank/api/history', '/bank/api/export.csv', '/bank/api/status',
      ],
      aliases: ['/login', '/logout', '/checkblance', '/ministatement'],
    });
  });

  app.use((_req, _res, next) => next(new ApiError(404, 'Endpoint not found.', 'NOT_FOUND')));

  app.use((err, _req, res, _next) => {
    if (err instanceof ApiError) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
      });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ success: false, error: { code: 'INVALID_JSON', message: 'Malformed JSON body.' } });
    }
    logger.error({ err }, 'Unhandled request error');
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' },
    });
  });

  return { app, manager, store, bus, sbiStore, transport, sbi };
}

async function main() {
  const { app, manager, store, bus, sbiStore, transport } = createApp();

  const server = app.listen(config.port, config.host, () => {
    logger.info(
      { url: `http://localhost:${config.port}`, dataDir: config.dataDir },
      `${config.name} listening`,
    );
  });

  await transport.init();

  let shuttingDown = false;
  const shutdown = async signal => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down…');
    const timeout = setTimeout(() => process.exit(1), 10_000);
    timeout.unref?.();
    try {
      await new Promise(resolve => server.close(resolve));
      transport.close();
      await manager.stop();
      store.close();
      sbiStore.close();
      bus.close();
      clearTimeout(timeout);
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Error during shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(err => {
    logger.fatal({ err }, 'Failed to start server');
    process.exit(1);
  });
}
