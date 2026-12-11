'use strict';

const fs = require('fs');
const path = require('path');

function loadEnvFile(file = path.join(process.cwd(), '.env')) {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function parseTrustProxy(value) {
  if (value == null || value === '') return false;
  const text = String(value).trim().toLowerCase();
  if (text === 'false' || text === '0' || text === 'off') return false;
  if (text === 'true' || text === 'on') return true;
  if (text === 'loopback') return 'loopback';
  if (/^\d+$/.test(text)) return Number(text);
  return false;
}

function splitList(value) {
  return String(value || '')
    .split(/[,\s]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function loadConfig(overrides = {}) {
  const env = { ...process.env, ...overrides.env };
  const dataMode = String(overrides.dataMode || env.DATA_MODE || 'mock').trim().toLowerCase();
  const authMode = String(overrides.authMode || env.AUTH_MODE || (dataMode === 'mock' ? 'mock' : 'gateway')).trim().toLowerCase();
  return {
    host: overrides.host || env.HOST || '127.0.0.1',
    port: Number(overrides.port || env.PORT || 5088),
    dataMode,
    authMode,
    trustProxy: overrides.trustProxy !== undefined ? overrides.trustProxy : parseTrustProxy(env.TRUST_PROXY),
    baseUrl: (overrides.baseUrl || env.BASE_URL || '').replace(/\/+$/, ''),
    frameAncestors: overrides.frameAncestors || env.ALLOWED_FRAME_ANCESTORS || "'self'",
    allowedOrigins: overrides.allowedOrigins || splitList(env.ALLOWED_ORIGINS),
    diagToken: overrides.diagToken !== undefined ? overrides.diagToken : (env.DIAG_TOKEN || ''),
    oracleUser: env.ORACLE_USER || '',
    oraclePassword: env.ORACLE_PASSWORD || '',
    oracleConnectString: env.ORACLE_CONNECT_STRING || '',
    providerCode: env.PROVIDER_CODE || 'ICENP',
    providerCodes: splitList(env.PROVIDER_CODES || 'ICENP,IRISWV'),
    pageSize: Number(env.PAGE_SIZE || 50),
    commandTimeoutSeconds: Number(env.COMMAND_TIMEOUT_SECONDS || 120),
    applicationName: env.APPLICATION_NAME || 'Wireless Dashboard',
    exclusionPath: overrides.exclusionPath || env.ACCOUNT_EXCLUSION_RULES_PATH
      || path.join(process.cwd(), 'data', 'account-exclusion-rules.json'),
    marketplaceBaseUrl: (env.MARKETPLACE_BASE_URL || 'https://api-marketplace-1im9.onrender.com').replace(/\/+$/, ''),
    onlineOrderingBaseUrl: (env.ONLINE_ORDERING_BASE_URL || 'https://onlineorderingweb.onrender.com').replace(/\/+$/, ''),
    onlineOrderingKey: env.ONLINE_ORDERING_DASHBOARD_KEY || '',
    irisReportsBaseUrl: (env.IRIS_REPORTS_BASE_URL || 'https://iris-liveavatar.onrender.com').replace(/\/+$/, ''),
    reportsToken: env.REPORTS_TOKEN || '',
    authFailLimit: Number(env.AUTH_FAIL_LIMIT || 10),
    authFailWindowMs: Number(env.AUTH_FAIL_WINDOW_MS || 15 * 60 * 1000),
    sessionTtlMs: Number(env.SESSION_TTL_MS || 8 * 60 * 60 * 1000)
  };
}

function resolveProvider(config, requested) {
  const allowed = config.providerCodes.length ? config.providerCodes : ['ICENP', 'IRISWV'];
  const fallback = (config.providerCode || 'ICENP').trim();
  if (!requested || !String(requested).trim()) {
    return allowed.find((code) => code.toLowerCase() === fallback.toLowerCase()) || allowed[0];
  }
  return allowed.find((code) => code.toLowerCase() === String(requested).trim().toLowerCase())
    || allowed.find((code) => code.toLowerCase() === fallback.toLowerCase())
    || allowed[0];
}

function providerDisplayName(code) {
  return String(code || '').trim().toLowerCase() === 'iriswv' ? 'Iristel Wireless' : 'Ice Wireless';
}

module.exports = { loadEnvFile, loadConfig, resolveProvider, providerDisplayName, parseTrustProxy };
