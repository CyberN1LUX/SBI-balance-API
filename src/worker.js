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

async function handleLogout(_request, env, backend, records) {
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
  const params = readParams(request);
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
          '/login', '/logout', '/checkblance', '/ministatement',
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
