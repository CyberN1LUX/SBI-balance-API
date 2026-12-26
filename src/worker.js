import { BackendClient } from './backend.js';
import { PaymentRecords } from './records.js';
import { TokenStore, authenticate } from './auth.js';
import { json, html, errorResponse, corsHeaders, readParams } from './http.js';
import { dashboardPage, REPO_URL, LIVE_URL } from './page.js';
import { DIAGRAMS } from './diagrams.js';

export const VERSION = '1.0.0';

function workerOrigin(request) {
  return new URL(request.url).origin;
}

async function handleLogin(request, backend, tokens) {
  const data = await backend.login();
  const issued = await tokens.issue();
  return json({
    ...data,
    success: true,
    status: data.status || 'qr_generated',
    display: 'inline',
    downloadable: false,
    webUrl: workerOrigin(request),
    excelPreserved: true,
    worker: true,
    // Opaque, non-decodable per-user API key returned once at login
    apiKey: issued.token,
    token: issued.token,
    tokenType: issued.tokenType,
    tokenLength: issued.tokenLength,
    userId: issued.userId,
    authorization: 'Send "x-api-key: <apiKey>" or "Authorization: Bearer <apiKey>" on every API request.',
    tokenNote: 'Random 96-character opaque token (384 bits). Not a JWT; cannot be decoded. Only its SHA-256 hash is stored.',
  }, 200, {}, request);
}

async function handleLogout(request, backend, tokens, auth) {
  const revokedTokens = auth.userId ? await tokens.revokeUser(auth.userId) : 0;
  const data = await backend.logout();
  return json({
    ...data,
    success: true,
    message: 'Logged out: old session and WhatsApp data deleted. Payments Excel preserved.',
    tokenRevoked: revokedTokens > 0,
    revokedTokens,
    userId: auth.userId,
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

async function handleBankQuery(request, backend, records, type, auth) {
  const params = await readParams(request);
  const data = type === 'balance'
    ? await backend.checkBalance(params)
    : await backend.miniStatement(params);

  if (data?.success) {
    const recordId = await records.save({
      ...data,
      userId: auth.userId,
      type,
      status: 'success',
      message: data.message || data.statement,
      statement: data.statement || null,
    });
    return json({
      ...data,
      ...(auth.userId ? { userId: auth.userId } : {}),
      recordId,
    }, 200, {}, request);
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
    const tokens = new TokenStore(env.DB);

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

    if (path === '/' || path === '/qr' || path === '/dashboard') {
      // Documentation-only homepage; ?format=json keeps a machine-readable index.
      if (path === '/' && url.searchParams.get('format') === 'json') {
        return json({
          ok: true,
          service: 'SBI Blance API (Cloudflare Worker)',
          version: VERSION,
          liveUrl: LIVE_URL,
          repository: REPO_URL,
          documentation: '/',
          auth: 'Call /login to receive a unique opaque API key (token). Send it as x-api-key on every other API call.',
          docs: '/bank/api/docs',
          endpoints: [
            '/login', '/logout', '/checkblance', '/ministatement', '/history', '/export.csv', '/status', '/docs',
            '/bank/api/login', '/bank/api/logout', '/bank/api/checkblance', '/bank/api/ministatement',
            '/bank/api/history', '/bank/api/export.csv', '/bank/api/status', '/bank/api/docs',
          ],
        }, 200, {}, request);
      }
      return html(dashboardPage(), 200, request);
    }

    if (path.startsWith('/docs/images/')) {
      const name = path.slice('/docs/images/'.length);
      const svg = Object.hasOwn(DIAGRAMS, name) ? DIAGRAMS[name] : null;
      if (!svg) {
        return json({ success: false, error: { code: 'NOT_FOUND', message: 'Image not found.' } }, 404, {}, request);
      }
      return new Response(svg, {
        status: 200,
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          ...corsHeaders(request),
        },
      });
    }

    // /login is the only API route that does not require a token: it issues one.
    if (['/login', '/bank/api/login'].includes(path)) {
      return handleLogin(request, backend, tokens);
    }

    const auth = await authenticate(request, env, tokens);

    if (['/logout', '/bank/api/logout'].includes(path)) {
      return handleLogout(request, backend, tokens, auth);
    }
    if (BALANCE_PATHS.has(path)) {
      return handleBankQuery(request, backend, records, 'balance', auth);
    }
    if (STATEMENT_PATHS.has(path)) {
      return handleBankQuery(request, backend, records, 'statement', auth);
    }
    if (['/history', '/bank/api/history'].includes(path)) {
      const data = await records.list({
        type: url.searchParams.get('type'),
        limit: url.searchParams.get('limit'),
        offset: url.searchParams.get('offset'),
        userId: auth.userId,
      });
      return json({ success: true, ...data }, 200, {}, request);
    }
    if (['/export.csv', '/bank/api/export.csv'].includes(path)) {
      const csv = await records.exportCsv({
        type: url.searchParams.get('type'),
        userId: auth.userId,
      });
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
          authenticatedUserId: auth.userId,
        },
      }, 200, {}, request);
    }
    if (['/docs', '/bank/api/docs'].includes(path)) {
      return json({
        success: true,
        data: {
          service: 'SBI Blance API (Cloudflare Worker)',
          version: VERSION,
          liveUrl: LIVE_URL,
          repository: REPO_URL,
          documentation: '/',
          architecture: 'Edge Worker API + D1 payment records + opaque per-login token auth, bridged to the self-hosted Node/Baileys backend via BACKEND_URL',
          authentication: {
            type: 'opaque-token',
            tokenLength: 96,
            decodable: false,
            howToGet: 'GET or POST /login returns a unique 96-character random apiKey/token plus inline QR.',
            howToUse: 'Send "x-api-key: <apiKey>" or "Authorization: Bearer <apiKey>" on all endpoints except /login and /health.',
            userIsolation: 'Each login creates a separate userId. Records and CSV export are scoped to that user; /logout revokes that user\'s tokens.',
            storage: 'Only SHA-256 hashes are stored in D1 auth_tokens.',
          },
          basePath: '/bank/api',
          aliases: ['/login', '/logout', '/checkblance', '/ministatement', '/history', '/export.csv', '/status', '/docs'],
          endpoints: [
            { method: 'GET|POST', path: '/bank/api/login', auth: false, description: 'Create a new session, return inline QR PNG data URL and a unique opaque API token.' },
            { method: 'GET|POST', path: '/bank/api/logout', auth: true, description: 'Delete old session and WhatsApp data; revoke the user\'s tokens; keep payment Excel/D1 records.' },
            { method: 'GET|POST', path: '/bank/api/checkblance', auth: true, description: 'Send Get Balance?? to SBI and return exact balance JSON; save to D1 under the authenticated user.' },
            { method: 'GET|POST', path: '/bank/api/ministatement', auth: true, description: 'Send Get Mini Statement?? (alias 98) and return full statement JSON; save to D1 under the authenticated user.' },
            { method: 'GET', path: '/bank/api/history', auth: true, description: 'Authenticated user\'s D1 payment records. Query: type=balance|statement, limit, offset' },
            { method: 'GET', path: '/bank/api/export.csv', auth: true, description: 'Download Excel-compatible CSV of the authenticated user\'s records.' },
            { method: 'GET', path: '/bank/api/status', auth: true, description: 'WhatsApp connection status through the backend.' },
            { method: 'GET', path: '/health', auth: false, description: 'Worker health check.' },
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
