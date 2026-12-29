'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { once } = require('events');
const { loadConfig } = require('../lib/config');
const { createApp } = require('../lib/app');
const { clearAuthCache } = require('../lib/auth');

async function start(extra = {}) {
  clearAuthCache();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iceboard-'));
  const config = loadConfig({
    dataMode: 'mock',
    authMode: 'mock',
    exclusionPath: path.join(dir, 'rules.json'),
    diagToken: 'diag-secret',
    frameAncestors: 'https://partner.iristel.com',
    trustProxy: true,
    authFailLimit: 10,
    ...extra
  });
  const app = createApp(config, extra.hooks || {});
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    async close() { await new Promise((resolve) => server.close(resolve)); }
  };
}

async function get(base, urlPath, headers = {}) {
  return fetch(base + urlPath, { headers, redirect: 'manual' });
}

test('health is open and every other route requires a portal token', async () => {
  const ctx = await start();
  try {
    const health = await get(ctx.base, '/health');
    assert.equal(health.status, 200);
    assert.equal((await health.json()).ok, true);

    const page = await get(ctx.base, '/dashboard');
    assert.equal(page.status, 401);
    const html = await page.text();
    assert.match(html, /partner portal/i);
    assert.doesNotMatch(html, /type="password"|name="password"/i);

    const api = await get(ctx.base, '/api/portal/orders');
    assert.equal(api.status, 401);
    const body = await api.json();
    assert.equal(body.error, 'portal_session_required');

    const diag = await get(ctx.base, '/diag/oracle');
    assert.equal(diag.status, 401);
  } finally {
    await ctx.close();
  }
});

test('invalid tokens are rejected and then rate limited', async () => {
  const ctx = await start();
  try {
    for (let i = 0; i < 10; i += 1) {
      const res = await get(ctx.base, '/dashboard', { Authorization: `Bearer bad-${i}` });
      assert.equal(res.status, 401);
    }
    const blocked = await get(ctx.base, '/dashboard', { Authorization: 'Bearer bad-again' });
    assert.equal(blocked.status, 429);
    const missing = await get(ctx.base, '/dashboard');
    assert.equal(missing.status, 401);
  } finally {
    await ctx.close();
  }
});

test('a valid non-admin can use the dashboard and is forbidden on admin routes', async () => {
  const ctx = await start();
  try {
    const headers = { Authorization: 'Bearer mock-user', Accept: 'text/html' };
    const home = await get(ctx.base, '/dashboard', headers);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /New Active Lines/);
    assert.doesNotMatch(html, /href="\/portal\/admin"/);
    assert.doesNotMatch(html, /href="\/portal\/marketplace"/);

    const adminPage = await get(ctx.base, '/portal/admin', headers);
    assert.equal(adminPage.status, 403);
    assert.match(await adminPage.text(), /Admins only/);

    const apiHeaders = { Authorization: 'Bearer mock-user', Accept: 'application/json' };
    const marketplacePage = await get(ctx.base, '/portal/marketplace', headers);
    assert.equal(marketplacePage.status, 403);
    assert.match(await marketplacePage.text(), /Admins only/);
    for (const path of [
      '/api/portal/admin/audit', '/api/portal/admin/locked', '/api/portal/admin/admins', '/api/portal/admin/audit.csv',
      '/api/portal/marketplace/summary', '/api/portal/marketplace/billing', '/api/portal/marketplace/export.csv'
    ]) {
      const res = await get(ctx.base, path, apiHeaders);
      assert.equal(res.status, 403, path);
    }
    const unlock = await fetch(ctx.base + '/api/portal/admin/unlock', {
      method: 'POST',
      headers: { ...apiHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'locked.user@example.com' })
    });
    assert.equal(unlock.status, 403);
    const created = await fetch(ctx.base + '/api/portal/admin/create-login', {
      method: 'POST',
      headers: { ...apiHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com' })
    });
    assert.equal(created.status, 403);
  } finally {
    await ctx.close();
  }
});

test('admin calls are server-to-server with Authorization Bearer and no cookie', async () => {
  let seen = null;
  const ctx = await start({
    authMode: 'gateway',
    dataMode: 'mock',
    hooks: {
      validateToken: async (token) => {
        if (token === 'live-admin') return { ok: true, email: 'jerwin@iristel.com', isAdmin: true, staff: true };
        return { ok: false, reason: 'invalid' };
      },
      fetch: async (url, options) => {
        seen = { url: String(url), authorization: options.headers.Authorization, cookie: options.headers.Cookie || options.headers.cookie || null };
        return {
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ rows: [{ at: 't', event: 'login.fail', email: 'a@iristel.com', ip: '10.0.0.1', outcome: 'denied', detail: 'x' }], total: 1, kpis: {} })
        };
      }
    }
  });
  try {
    const res = await get(ctx.base, '/api/portal/admin/audit', {
      Authorization: 'Bearer live-admin',
      Accept: 'application/json'
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.rows[0].event, 'login.fail');
    assert.match(seen.url, /\/marketplace\/admin\/audit/);
    assert.equal(seen.authorization, 'Bearer live-admin');
    assert.equal(seen.cookie, null);
  } finally {
    await ctx.close();
  }
});

test('embedded HTTPS responses allow the portal frame and use a Secure None cookie', async () => {
  const ctx = await start();
  try {
    const res = await get(ctx.base, '/dashboard?embed=1&mps=mock-admin', {
      Accept: 'text/html',
      'X-Forwarded-Proto': 'https'
    });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('content-security-policy'), 'frame-ancestors https://partner.iristel.com');
    assert.equal(res.headers.get('x-frame-options'), null);
    const cookie = res.headers.get('set-cookie') || '';
    assert.match(cookie, /iceboardPortal=/);
    assert.match(cookie, /SameSite=None/i);
    assert.match(cookie, /Secure/i);
    assert.match(cookie, /Partitioned/i);
    assert.doesNotMatch(res.headers.get('location'), /mps=/);
  } finally {
    await ctx.close();
  }
});

test('mock mode serves the existing pages and portal tabs for an admin', async () => {
  const ctx = await start();
  const headers = { Authorization: 'Bearer mock-admin', Accept: 'text/html' };
  const paths = [
    '/', '/dashboard', '/line-details/new-active', '/line-details/current-active',
    '/status-events/active', '/status-events/suspended', '/status-events/pending-cancellation',
    '/status-events/cancellation', '/status-events/permanently-closed', '/status-events/old', '/status-events/archived',
    '/analysis/region', '/analysis/service', '/analysis/cancellation-reason', '/analysis/activation-trends',
    '/analysis/cancellation-trends', '/analysis/net-growth', '/analysis/churn',
    '/reports/account-details', '/reports/service-details', '/reports/status-history', '/reports/export',
    '/admin/database-status', '/admin/query-diagnostics', '/admin/status-mapping', '/admin/account-exclusions', '/admin/settings',
    '/api/admin/account-exclusions',
    '/portal/orders', '/portal/errors', '/portal/servicenow',
    '/portal/marketplace?tab=overview', '/portal/marketplace?tab=access', '/portal/marketplace?tab=usage', '/portal/marketplace?tab=billing',
    '/portal/admin'
  ];
  try {
    for (const path of paths) {
      const res = await get(ctx.base, path, headers);
      assert.equal(res.status, 200, path);
    }
    const diag = await get(ctx.base, '/diag/oracle', {
      Authorization: 'Bearer mock-admin',
      'x-diag-token': 'diag-secret'
    });
    assert.equal(diag.status, 200);
    const diagBody = await diag.json();
    assert.equal(diagBody.database.mode, 'mock');
    const denied = await get(ctx.base, '/diag/oracle', { Authorization: 'Bearer mock-admin' });
    assert.equal(denied.status, 401);
    const csv = await get(ctx.base, '/reports/export/csv/new-active', headers);
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type'), /text\/csv/);
  } finally {
    await ctx.close();
  }
});
