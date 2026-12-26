import { BackendClient, ApiError } from './backend.js';
import { PaymentRecords } from './records.js';
import { json, html, errorResponse, requireApiKey, corsHeaders, readParams } from './http.js';
import { dashboardPage } from './page.js';

export const VERSION = '1.0.0';

function workerOrigin(request) {
  return new URL(request.url).origin;
}

async function handleLogin(request, env, backend, records) {
  const data = await backend.login();
  return json({
    ...data,
    success: true,
    status: data.status || 'qr_generated',
    display: 'inline',
    downloadable: false,
    webUrl: workerOrigin(request),
    excelPreserved: true,
    worker: true,
  }, 200, {}, request);
}

async function handleLogout(request, env, backend, records) {
  const data = await backend.logout();
  return json({
    ...data,
    success: true,
    message: 'Logged out: old session and WhatsApp data deleted. Payments Excel preserved.',
    excelPreserved: true,
    loginUrl: '/login',
    worker: true,
  }, 200, {}, request);
}

const BALANCE_PATHS = new Set(['/checkblance', '/checkbalance', '/bank/api/checkblance', '/bank/api/checkbalance']);
const STATEMENT_PATHS = new Set([
  '/ministatement', '/getministatement', '/mini-statement',
  '/bank/api/ministatement', '/bank/api/getministatement', '/bank/api/mini-statement',
]);

async function handleBankQuery(request, backend, records, type) {
  const params = await readParams(request);
  const data = type === 'balance'
    ? await backend.checkBalance(params)
    : await backend.miniStatement(params);

  if (data?.success) {
    const recordId = await records.save({
      ...data,
      type,
      status: 'success',
      message: data.message || data.statement,
      statement: data.statement || null,
    });
    return json({ ...data, recordId }, 200, {}, request);
  }
  return json(data, 200, {}, request);
}

/**
 * Main Cloudflare Worker request handler.
 * Exported separately from the default Worker object for unit/integration tests.
 */
export async function handleRequest(request, env = {}, { fetchImpl = fetch } = {}) {
  try {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const backend = new BackendClient({
      baseUrl: env.BACKEND_URL,
      apiKey: env.BACKEND_API_KEY,
      fetchImpl,
    });
    const records = new PaymentRecords(env.DB);

    if (path === '/health') {
      let status = 'unknown';
      try {
        const state = await backend.status();
        status = state?.data?.status || status;
      } catch {
        // backend may be offline; health still reports Worker liveness
      }
      return json({
        ok: true,
        service: 'SBI Blance API (Cloudflare Worker)',
        version: VERSION,
        status,
        timestamp: new Date().toISOString(),
      }, 200, {}, request);
    }

    if (path === '/') {
      const wantsHtml = /\btext\/html\b/.test(request.headers.get('Accept') || '');
      if (wantsHtml) return html(dashboardPage(), 200, request);
      return json({
        ok: true,
        service: 'SBI Blance API (Cloudflare Worker)',
        version: VERSION,
        dashboard: '/',
        docs: '/bank/api/docs',
        endpoints: [
          '/login', '/logout', '/checkblance', '/ministatement', '/history', '/export.csv', '/status', '/docs',
          '/bank/api/login', '/bank/api/logout', '/bank/api/checkblance', '/bank/api/ministatement',
          '/bank/api/history', '/bank/api/export.csv', '/bank/api/status', '/bank/api/docs',
        ],
      }, 200, {}, request);
    }

    if (path === '/qr' || path === '/dashboard') {
      return html(dashboardPage(), 200, request);
    }

    requireApiKey(request, env);

    if (['/login', '/bank/api/login'].includes(path)) {
      return handleLogin(request, env, backend, records);
    }
    if (['/logout', '/bank/api/logout'].includes(path)) {
      return handleLogout(request, env, backend, records);
    }
    if (BALANCE_PATHS.has(path)) {
      return handleBankQuery(request, backend, records, 'balance');
    }
    if (STATEMENT_PATHS.has(path)) {
      return handleBankQuery(request, backend, records, 'statement');
    }
    if (['/history', '/bank/api/history'].includes(path)) {
      const data = await records.list({
        type: url.searchParams.get('type'),
        limit: url.searchParams.get('limit'),
        offset: url.searchParams.get('offset'),
      });
      return json({ success: true, ...data }, 200, {}, request);
    }
    if (['/export.csv', '/bank/api/export.csv'].includes(path)) {
      const csv = await records.exportCsv({ type: url.searchParams.get('type') });
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="sbi-records.csv"',
          'Cache-Control': 'no-store',
          ...corsHeaders(request),
        },
      });
    }
    if (['/status', '/bank/api/status'].includes(path)) {
      const data = await backend.status();
      return json({
        success: true,
        data: {
          ...(data?.data || {}),
          mode: 'cloudflare-worker',
          connected: Boolean(data?.data?.connected),
          worker: true,
          d1: true,
        },
      }, 200, {}, request);
    }
    if (['/docs', '/bank/api/docs'].includes(path)) {
      return json({
        success: true,
        data: {
          service: 'SBI Blance API (Cloudflare Worker)',
          version: VERSION,
          architecture: 'Edge Worker API + D1 payment records, bridged to the self-hosted Node/Baileys backend via BACKEND_URL',
          basePath: '/bank/api',
          aliases: ['/login', '/logout', '/checkblance', '/ministatement', '/history', '/export.csv', '/status', '/docs'],
          endpoints: [
            { method: 'GET|POST', path: '/bank/api/login', description: 'Create a new WhatsApp session and return an inline QR PNG data URL (not downloadable).' },
            { method: 'GET|POST', path: '/bank/api/logout', description: 'Delete old session and WhatsApp data; keep payment Excel/D1 records.' },
            { method: 'GET|POST', path: '/bank/api/checkblance', description: 'Send Get Balance?? to SBI and return exact balance JSON; save to D1.' },
            { method: 'GET|POST', path: '/bank/api/ministatement', description: 'Send Get Mini Statement?? (alias 98) and return full statement JSON; save to D1.' },
            { method: 'GET', path: '/bank/api/history', description: 'D1 payment records. Query: type=balance|statement, limit, offset' },
            { method: 'GET', path: '/bank/api/export.csv', description: 'Download Excel-compatible CSV of D1 payment records.' },
            { method: 'GET', path: '/bank/api/status', description: 'WhatsApp connection status through the backend.' },
            { method: 'GET', path: '/health', description: 'Worker health check (no API key required).' },
          ],
          dashboard: '/',
        },
      }, 200, {}, request);
    }
    return json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Endpoint not found.' },
    }, 404, {}, request);
  } catch (err) {
    return errorResponse(err, request);
  }
}

export default {
  fetch: (request, env) => handleRequest(request, env),
};
