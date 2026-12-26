import { logger } from '../log.js';

/** Minimal Server-Sent Events broadcaster for live dashboard updates. */
export class EventBus {
  constructor() {
    this.clients = new Set();
    this.heartbeat = setInterval(() => this.broadcast('ping', { ts: Date.now() }), 25_000);
    this.heartbeat.unref?.();
  }

  subscribe(req, res) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    this.clients.add(res);
    this.send(res, 'connected', { ts: Date.now() });

    req.on('close', () => {
      this.clients.delete(res);
    });
  }

  broadcast(event, payload) {
    const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of this.clients) {
      try {
        res.write(data);
      } catch (error) {
        logger.debug({ err: error }, 'SSE client write failed');
        this.clients.delete(res);
      }
    }
  }

  send(res, event, payload) {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      this.clients.delete(res);
    }
  }

  close() {
    clearInterval(this.heartbeat);
    for (const res of this.clients) {
      try {
        res.end();
      } catch {
        // client already gone
      }
    }
    this.clients.clear();
  }
}
