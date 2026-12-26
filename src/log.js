import pino from 'pino';
import { config } from './config.js';

export const logger = pino({
  name: 'n1lux-whatsapp-api',
  level: config.logLevel,
  redact: {
    paths: ['req.headers.authorization', 'req.headers["x-api-key"]', '*.apiKey', '*.qrRaw'],
    censor: '[REDACTED]',
  },
});
