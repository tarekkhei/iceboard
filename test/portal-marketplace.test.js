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

const HARBOUR = 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff';
const NORTHWIND = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

function jsonResponse(body, status = 200, type = 'application/json') {
  const text = type.includes('html') ? String(body) : JSON.stringify(body);
  return {
    status,
    headers: { get: () => type },
    text: async () => text
  };
}

async function start() {
  clearAuthCache();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iceboard-'));
  const config = loadConfig({
    dataMode: 'mock',
    authMode: 'mock',
    exclusionPath: path.join(dir, 'rules.json'),
    frameAncestors: 'https://partner.iristel.com',
    trustProxy: true
  });
  const app = createApp(config);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    async close() { await new Promise((resolve) => server.close(resolve)); }
  };
}

async function send(base, urlPath, { method = 'GET', token = 'mock-admin', body, accept = 'application/json' } = {}) {
  return fetch(base + urlPath, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: accept,
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
}

test('marketplace pages, charts, and admin-only actions', async () => {
  const ctx = await start();
  try {
    const adminHeaders = { Authorization: 'Bearer mock-admin', Accept: 'text/html' };
    const home = await (await send(ctx.base, '/dashboard', { accept: 'text/html' })).text();
    assert.ok(home.includes('/portal/marketplace'), 'admin nav should include the API Marketplace');

    const overview = await (await send(ctx.base, '/portal/marketplace?tab=overview', { accept: 'text/html' })).text();
    assert.match(overview, /id="chart-mkt-traffic"/);
    assert.match(overview, /role="img"/);
    assert.match(overview, /Calls and errors/);
    assert.equal(overview.includes('kpi-mini">—<'), false);
    assert.match(overview, /Numbers/);

    const access = await (await send(ctx.base, '/portal/marketplace?tab=access', { accept: 'text/html' })).text();
    assert.match(access, /data-access="approve"/);
    assert.match(access, /data-access="revoke"/);
    assert.match(access, /Grant sandbox/);
    assert.match(access, /BroadWorks enterprise/);
    assert.match(access, /Business customer/);
    assert.match(access, /Harbour App/);
    assert.match(access, /Northwind/);
    assert.match(access, /id="access-state"/);
    assert.match(access, /Past due/);

    const userAccess = await send(ctx.base, '/portal/marketplace?tab=access', { token: 'mock-user', accept: 'text/html' });
    assert.equal(userAccess.status, 403);
    assert.doesNotMatch(await userAccess.text(), /data-access="approve"/);

    const billing = await (await send(ctx.base, '/portal/marketplace?tab=billing', { accept: 'text/html' })).text();
    assert.match(billing, /id="billing-confirm"/);
    assert.match(billing, /id="billing-confirm-go"/);
    assert.match(billing, /data-bill-action="run"/);
    assert.match(billing, /This posts once/);
    assert.doesNotMatch(billing, /action="\/api\/portal\/marketplace\/billing\/run"/);

    const orders = await (await send(ctx.base, '/portal/orders', { accept: 'text/html' })).text();
    assert.match(orders, /id="chart-orders-daily"/);
    assert.match(orders, /in this result/i);
    const errors = await (await send(ctx.base, '/portal/errors', { accept: 'text/html' })).text();
    assert.match(errors, /id="chart-errors-daily"/);
    assert.match(errors, /in this result/i);
    const snow = await (await send(ctx.base, '/portal/servicenow', { accept: 'text/html' })).text();
    assert.match(snow, /id="chart-sn-volume"/);
    assert.match(snow, /id="chart-sn-aging"/);
    assert.match(snow, /id="chart-sn-teams"/);
    assert.match(snow, /Later half/);
    assert.match(snow, /snapshot/i);

    const script = fs.readFileSync(path.join(__dirname, '../public/js/portal-marketplace.js'), 'utf8');
    assert.match(script, /function postBilling/);
    assert.match(script, /confirmBtn\.addEventListener\('click', \(\) => postBilling\(pending\)\)/);
    assert.doesNotMatch(script, /setInterval|setTimeout/);

    const denied = await send(ctx.base, '/api/portal/marketplace/access', {
      method: 'POST',
      token: 'mock-user',
      body: { accountId: HARBOUR, approved: true }
    });
    assert.equal(denied.status, 403);

    const bad = await send(ctx.base, '/api/portal/marketplace/access', {
      method: 'POST',
      body: { accountId: 'not-a-guid', approved: true }
    });
    assert.equal(bad.status, 400);

    const approved = await send(ctx.base, '/api/portal/marketplace/access', {
      method: 'POST',
      body: { accountId: HARBOUR, approved: true }
    });
    assert.equal(approved.status, 200);
    assert.equal((await approved.json()).audited, true);
    const after = await (await send(ctx.base, '/api/portal/marketplace/summary')).json();
    assert.equal(after.grants.find((row) => row.accountId === HARBOUR).approved, true);
    assert.equal(after.kpis.calls.value != null, true);
    assert.equal(after.kpis.calls.current, undefined);
    assert.ok(after.series.days.length > 1);

    const revoked = await send(ctx.base, '/api/portal/marketplace/access', {
      method: 'POST',
      body: { accountId: NORTHWIND, approved: false }
    });
    assert.equal(revoked.status, 200);
    const linked = await send(ctx.base, '/api/portal/marketplace/access', {
      method: 'POST',
      body: { accountId: NORTHWIND, broadworksEnterprise: 'NorthwindEnt' }
    });
    assert.equal((await linked.json()).broadworksEnterprise, 'NorthwindEnt');

    const sandbox = await send(ctx.base, '/api/portal/marketplace/sandbox-extension', {
      method: 'POST',
      body: { accountId: NORTHWIND, extraCalls: 25 }
    });
    assert.equal(sandbox.status, 200);
    assert.equal((await sandbox.json()).sandboxExtra, 25);

    const run = await send(ctx.base, '/api/portal/marketplace/billing/run', {
      method: 'POST',
      body: { month: new Date().toISOString().slice(0, 7) }
    });
    const runBody = await run.json();
    assert.equal(run.status, 200);
    assert.equal(runBody.audited, true);
    const prairie = runBody.results.find((row) => row.email === 'prairie@example.com');
    assert.equal(prairie.status, 'paid');
    const again = await send(ctx.base, '/api/portal/marketplace/billing/run', {
      method: 'POST',
      body: { month: runBody.month }
    });
    const againPrairie = (await again.json()).results.find((row) => row.email === 'prairie@example.com');
    assert.equal(againPrairie.status, 'paid');
    assert.equal(againPrairie.cents, prairie.cents);

    const invoices = await send(ctx.base, '/api/portal/marketplace/billing/invoices', {
      method: 'POST',
      body: { month: runBody.month }
    });
    const invoiceBody = await invoices.json();
    assert.equal(invoiceBody.results.find((row) => row.email === 'harbour@example.com').status, 'sent');
    const invoicesAgain = await send(ctx.base, '/api/portal/marketplace/billing/invoices', {
      method: 'POST',
      body: { month: runBody.month }
    });
    assert.equal((await invoicesAgain.json()).results.find((row) => row.email === 'harbour@example.com').status, 'already_sent');

    const preview = await send(ctx.base, `/api/portal/marketplace/invoices/preview?email=harbour@example.com&month=${runBody.month}`, { accept: 'text/html' });
    assert.equal(preview.status, 200);
    assert.match(await preview.text(), /harbour@example.com/);
    assert.match(preview.headers.get('content-type'), /html/);

    const csv = await send(ctx.base, '/api/portal/marketplace/export.csv?view=grants', { accept: 'text/csv' });
    assert.equal(csv.status, 200);
    assert.match(await csv.text(), /Northwind/);
    const usage = await send(ctx.base, '/api/portal/marketplace/export.csv?view=usage', { accept: 'text/csv' });
    assert.match(await usage.text(), /\/v2\/numbers\/order/);
    const billingCsv = await send(ctx.base, `/api/portal/marketplace/export.csv?view=billing&month=${runBody.month}`, { accept: 'text/csv' });
    assert.match(await billingCsv.text(), /prairie@example.com/);

    const audit = await (await send(ctx.base, '/api/portal/admin/audit')).json();
    const events = audit.rows.map((row) => row.event);
    assert.ok(events.includes('admin.access_changed'));
    assert.ok(events.includes('admin.billing_run'));
    assert.ok(events.includes('admin.sandbox_extension'));
  } finally {
    await ctx.close();
  }
});

test('live marketplace access forwards the portal bearer and does not retry', async () => {
  clearAuthCache();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iceboard-'));
  const seen = [];
  const config = loadConfig({
    dataMode: 'mock',
    authMode: 'gateway',
    exclusionPath: path.join(dir, 'rules.json'),
    env: { MARKETPLACE_BASE_URL: 'https://api-marketplace-1im9.onrender.com' }
  });
  const app = createApp(config, {
    validateToken: async (token) => (token === 'live-admin' ? { ok: true, email: 'jerwin@iristel.com', isAdmin: true, staff: true } : { ok: false, reason: 'invalid' }),
    fetch: async (url, options) => {
      seen.push({ url: String(url), method: options.method, authorization: options.headers.Authorization, body: options.body || null });
      return jsonResponse({ ok: true, approved: true });
    }
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const res = await send(base, '/api/portal/marketplace/access', {
      method: 'POST',
      token: 'live-admin',
      body: { accountId: HARBOUR, approved: true }
    });
    assert.equal(res.status, 200);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].method, 'POST');
    assert.match(seen[0].url, /\/marketplace\/admin\/access$/);
    assert.equal(seen[0].authorization, 'Bearer live-admin');
    assert.match(seen[0].body, /"approved":true/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
