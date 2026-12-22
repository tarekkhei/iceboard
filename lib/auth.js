'use strict';

const COOKIE = 'iceboardPortal';
const EMBED_COOKIE = 'iceboardEmbed';

function readCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const key = part.slice(0, i).trim();
    try { out[key] = decodeURIComponent(part.slice(i + 1).trim()); }
    catch { out[key] = part.slice(i + 1).trim(); }
  }
  return out;
}

function extractToken(req) {
  const header = String(req.get('authorization') || '');
  const bearer = header.match(/^Bearer\s+(\S+)/i);
  if (bearer) return { token: bearer[1], source: 'header' };
  const cookies = req.cookies || readCookies(req);
  if (cookies[COOKIE]) return { token: cookies[COOKIE], source: 'cookie' };
  const mps = req.query && (req.query.mps || req.query.MPS);
  if (mps) return { token: String(mps), source: 'query' };
  return { token: '', source: 'none' };
}

function createRateLimiter(limit, windowMs) {
  const hits = new Map();
  function prune(key, now) {
    const kept = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    hits.set(key, kept);
    return kept;
  }
  return {
    count(key) { return prune(key, Date.now()).length; },
    record(key) {
      const kept = prune(key, Date.now());
      kept.push(Date.now());
      hits.set(key, kept);
      return kept.length;
    },
    reset() { hits.clear(); }
  };
}

async function validatePortalToken(token, config, fetchImpl = global.fetch) {
  if (!token) return { ok: false, reason: 'missing' };
  if (config.authMode === 'mock') {
    if (token === 'mock-admin') return { ok: true, email: 'jerwin@iristel.com', isAdmin: true, staff: true };
    if (token === 'mock-user') return { ok: true, email: 'partner@example.com', isAdmin: false, staff: true };
    return { ok: false, reason: 'invalid' };
  }
  const url = `${config.marketplaceBaseUrl}/portal/staff`;
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000)
    });
  } catch (err) {
    return { ok: false, reason: 'unavailable', message: 'The partner portal could not be reached.' };
  }
  if (response.status === 401 || response.status === 403) return { ok: false, reason: 'invalid' };
  if (!response.ok) return { ok: false, reason: 'unavailable', message: 'The partner portal could not be reached.' };
  let body = {};
  try { body = await response.json(); } catch { body = {}; }
  return { ok: true, email: body.email || null, isAdmin: body.admin === true, staff: body.staff !== false };
}

function cookieOptions(req, config) {
  const embedded = req.query.embed === '1' || (req.cookies && req.cookies[EMBED_COOKIE] === '1');
  const https = req.secure === true;
  if (embedded && https) {
    // Partitioned (CHIPS) keeps the iframe session when Chrome blocks third-party cookies.
    // The installed `cookie` serializer emits it when `partitioned` is set.
    return {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      path: '/',
      maxAge: config.sessionTtlMs
    };
  }
  return { httpOnly: true, secure: https, sameSite: 'lax', path: '/', maxAge: config.sessionTtlMs };
}

function stripMps(originalUrl) {
  const q = originalUrl.indexOf('?');
  const pathname = q < 0 ? originalUrl : originalUrl.slice(0, q);
  const params = new URLSearchParams(q < 0 ? '' : originalUrl.slice(q + 1));
  params.delete('mps');
  params.delete('MPS');
  const search = params.toString();
  if (!pathname.startsWith('/')) return '/';
  return pathname + (search ? `?${search}` : '');
}

const cache = new Map();

function sessionFromCache(token) {
  const hit = cache.get(token);
  if (!hit) return null;
  if (hit.exp < Date.now()) {
    cache.delete(token);
    return null;
  }
  return hit.session;
}

function remember(token, session) {
  cache.set(token, { exp: Date.now() + 60 * 1000, session });
}

function clearAuthCache() {
  cache.clear();
}

module.exports = {
  COOKIE,
  EMBED_COOKIE,
  readCookies,
  extractToken,
  createRateLimiter,
  validatePortalToken,
  cookieOptions,
  stripMps,
  sessionFromCache,
  remember,
  clearAuthCache
};
