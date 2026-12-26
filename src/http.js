import { ApiError } from './backend.js';

export function corsHeaders(request) {
  const origin = request?.headers?.get('Origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-api-key, Authorization',
    'Vary': 'Origin',
  };
}

export function json(data, status = 200, extraHeaders = {}, request = null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(request),
      ...extraHeaders,
    },
  });
}

export function html(body, status = 200, request = null) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(request),
    },
  });
}

export function errorResponse(err, request = null) {
  if (err instanceof ApiError) {
    return json({
      success: false,
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    }, err.statusCode, {}, request);
  }
  return json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: err?.message || 'An unexpected error occurred.' },
  }, 500, {}, request);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function requireApiKey(request, env) {
  const expected = env?.API_KEY || '';
  if (!expected) return;
  const provided = request.headers.get('x-api-key')
    || request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
    || new URL(request.url).searchParams.get('apiKey')
    || '';
  if (!timingSafeEqual(provided, expected)) {
    throw new ApiError(401, 'Invalid or missing API key.', 'UNAUTHORIZED');
  }
}

export async function readParams(request) {
  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams.entries());
  if (request.method === 'POST') {
    try {
      const body = await request.json();
      if (body && typeof body === 'object') Object.assign(params, body);
    } catch {
      // empty or non-JSON POST body is fine; query params still work
    }
  }
  return params;
}
