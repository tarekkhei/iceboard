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
const present = require('../lib/portal-present');

function jsonResponse(body, status = 200) {
  const text = JSON.stringify(body);
  return {
    status,
    headers: { get: () => 'application/json' },
    text: async () => text
  };
}

async function start(extra = {}) {
  clearAuthCache();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iceboard-'));
  const config = loadConfig({
    dataMode: 'mock',
    authMode: 'mock',
    exclusionPath: path.join(dir, 'rules.json'),
    frameAncestors: 'https://partner.iristel.com',
    trustProxy: true,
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

test('phone numbers, channels, and voice plan follow the ordering rules', () => {
  assert.equal(present.formatNanp('6135550101'), '613-555-0101');
  assert.equal(present.formatNanp('+1 (613) 555-0101'), '613-555-0101');
  assert.equal(present.channels({ master: { channels: 8 }, mindModel: 'service', services: [{ channels: 1 }] }), 8);
  assert.equal(present.channels({ master: {}, mindModel: 'service', services: [{ channels: 2 }, { channels: 3 }] }), 5);
  assert.equal(present.voicePlan({ status: 'completed', addOn: null }).label, 'Missing');
  assert.equal(present.voicePlan({ status: 'active', addOn: '' }).label, 'Pending');
  assert.equal(present.voicePlan({ status: 'completed', addOn: 'Unlimited NA' }).label, 'Added');
  assert.equal(present.preauth({}).text, '--');
  assert.equal(present.preauth({ preauthorized: true, cardLast4: '4242' }).card, 'Card ••4242');
  assert.equal(present.stageLabel('uboss-provisioning'), 'UBoss provisioning');
  assert.equal(present.isUuid('a1b2c3d4-e5f6-4a70-8abc-ef1234567890'), true);
});

test('mock auth serves orders and servicenow without calling live services', async () => {
  let called = false;
  const ctx = await start({
    hooks: {
      fetch: async () => {
        called = true;
        throw new Error('live portal should not be called');
      }
    }
  });
  try {
    const headers = { Authorization: 'Bearer mock-admin', Accept: 'application/json' };
    const orders = await get(ctx.base, '/api/portal/orders', headers);
    assert.equal(orders.status, 200);
    const ordersBody = await orders.json();
    assert.ok(ordersBody.open.some((row) => row.businessName === 'Prairie Lines'));
    assert.equal(ordersBody.completed.some((row) => row.test), false);

    const withTests = await get(ctx.base, '/api/portal/orders?tests=1', headers);
    const withTestsBody = await withTests.json();
    assert.equal(withTestsBody.completed.some((row) => row.test), true);

    const csv = await get(ctx.base, '/api/portal/orders.csv', { Authorization: 'Bearer mock-admin', Accept: 'text/csv' });
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type'), /text\/csv/);
    const csvText = await csv.text();
    assert.match(csvText, /Northwind Voice/);
    assert.match(csvText, /613-555-0101/);

    const job = await get(ctx.base, '/api/portal/uboss-job?id=a1b2c3d4-e5f6-4a70-8abc-ef1234567890', headers);
    assert.equal(job.status, 200);
    assert.equal((await job.json()).status, 'done');
    const missing = await get(ctx.base, '/api/portal/uboss-job', headers);
    assert.equal(missing.status, 400);

    const report = await get(ctx.base, '/api/portal/servicenow', headers);
    const reportBody = await report.json();
    assert.equal(reportBody.series[0].iris_created, undefined);
    assert.equal(reportBody.totals.iris_created, undefined);
    assert.ok(reportBody.by_contact_type);
    assert.equal(reportBody.customer_portal.count, 5);
    assert.ok(reportBody.backlog.by_state_priority.length);

    const list = await get(ctx.base, '/api/portal/servicenow/list', headers);
    const listBody = await list.json();
    assert.equal(listBody.cases[0].number, 'CS0012401');
    assert.match(listBody.cases[0].link, /^https:\/\//);
    assert.equal(listBody.cases[0].team.name, 'Customer Care');
    assert.equal(listBody.cases[0].created_at != null, true);
    assert.equal(listBody.totals.cases, 3);
    assert.equal(listBody.totals.unassigned, 1);
    assert.equal(listBody.totals.no_team, 1);
    const daily = await get(ctx.base, '/api/portal/servicenow/daily', headers);
    const dailyBody = await daily.json();
    assert.equal(dailyBody.totals.open, 14);
    assert.equal(dailyBody.totals.waiting_info, 4);
    assert.equal(dailyBody.teams.length, 2);
    assert.equal(dailyBody.teams[0].agents[0].name, 'A. Chen');
    assert.equal(dailyBody.agents, undefined);
    assert.equal(called, false);

    const pageHeaders = { Authorization: 'Bearer mock-admin', Accept: 'text/html' };
    const ordersPage = await get(ctx.base, '/portal/orders', pageHeaders);
    const ordersHtml = await ordersPage.text();
    assert.match(ordersHtml, /Prairie Lines/);
    assert.match(ordersHtml, /Stopped by an error/);
    assert.match(ordersHtml, /All time/);
    assert.match(ordersHtml, /test order/);
    assert.doesNotMatch(ordersHtml, /TEST Lab/);

    const errorsPage = await get(ctx.base, '/portal/errors', pageHeaders);
    const errorsHtml = await errorsPage.text();
    assert.match(errorsHtml, /Last 24 hours/);
    assert.match(errorsHtml, /Top failing system/);
    assert.match(errorsHtml, /UBoss provisioning/);
    assert.match(errorsHtml, /Include test orders/);

    const snowPage = await get(ctx.base, '/portal/servicenow', pageHeaders);
    const snowHtml = await snowPage.text();
    assert.doesNotMatch(snowHtml, /Opened by Iris/);
    assert.match(snowHtml, /By contact type/);
    assert.match(snowHtml, /Backlog by priority/);
    assert.match(snowHtml, /Backlog by state/);
    assert.match(snowHtml, /Recent cases queue/);
    assert.match(snowHtml, /Daily team and agent status/);
    assert.match(snowHtml, /target="_blank"/);
    assert.match(snowHtml, /Customer Care/);
    assert.match(snowHtml, /Waiting info/);
    assert.match(snowHtml, /Unassigned/);
    assert.match(snowHtml, /href="#sn-queue"/);
    assert.match(snowHtml, /href="#sn-daily"/);
    assert.match(snowHtml, /Avg 11h/);
  } finally {
    await ctx.close();
  }
});

test('mixed mock data and gateway auth labels wireless pages as sample and portal pages as live', async () => {
  const ctx = await start({
    authMode: 'gateway',
    dataMode: 'mock',
    env: { REPORTS_TOKEN: 'reports-secret' },
    hooks: {
      validateToken: async (token) => {
        if (token === 'live-admin') return { ok: true, email: 'jerwin@iristel.com', isAdmin: true, staff: true };
        return { ok: false, reason: 'invalid' };
      },
      fetch: async (url) => {
        const href = String(url);
        if (href.includes('/api/admin/orders')) return jsonResponse({ completed: [], open: [] });
        if (href.includes('/api/admin/summary')) return jsonResponse({ completed: { all: 0, inRange: 0, last7Days: 0, last30Days: 0 }, inProgress: 0, stoppedByError: 0, completionRate: 0, stopped: [] });
        if (href.includes('/reports/servicenow/cases/list')) return jsonResponse({ cases: [] });
        if (href.includes('/reports/servicenow/daily')) return jsonResponse({ agents: [], team: {} });
        if (href.includes('/reports/servicenow/cases')) return jsonResponse({ series: [], totals: {}, durations_hours: {}, backlog: {} });
        return jsonResponse({});
      }
    }
  });
  try {
    const headers = { Authorization: 'Bearer live-admin', Accept: 'text/html' };
    const home = await (await get(ctx.base, '/', headers)).text();
    const orders = await (await get(ctx.base, '/portal/orders', headers)).text();
    const errors = await (await get(ctx.base, '/portal/errors', headers)).text();
    const snow = await (await get(ctx.base, '/portal/servicenow', headers)).text();
    const admin = await (await get(ctx.base, '/admin/settings', headers)).text();
    assert.match(home, /class="sample-pill">SAMPLE DATA</);
    assert.doesNotMatch(home, /mode-pill-live">LIVE</);
    for (const html of [orders, errors, snow, admin]) {
      assert.match(html, /mode-pill-live">LIVE</);
      assert.doesNotMatch(html, /sample-pill/);
      assert.match(html, /Live · Wireless sample/);
    }
    assert.match(home, /Live · Wireless sample/);
  } finally {
    await ctx.close();
  }
});

test('DATA_MODE=mock still calls live ordering and ServiceNow when auth is gateway', async () => {
  const calls = [];
  const ctx = await start({
    authMode: 'gateway',
    dataMode: 'mock',
    env: { REPORTS_TOKEN: 'reports-secret' },
    hooks: {
      validateToken: async (token) => {
        if (token === 'live-admin') return { ok: true, email: 'jerwin@iristel.com', isAdmin: true, staff: true };
        return { ok: false, reason: 'invalid' };
      },
      fetch: async (url, options) => {
        calls.push({
          url: String(url),
          authorization: options.headers.Authorization,
          cookie: options.headers.Cookie || options.headers.cookie || null
        });
        const href = String(url);
        if (href.includes('/api/admin/orders')) return jsonResponse({ completed: [], open: [] });
        if (href.includes('/api/admin/summary')) return jsonResponse({ completed: { all: 1, inRange: 1, last7Days: 1, last30Days: 1 }, inProgress: 0, stoppedByError: 0, completionRate: 100, testsLeftOut: 0, stopped: [] });
        if (href.includes('/api/admin/uboss-job')) return jsonResponse({ id: '11111111-2222-4333-8444-555555555555', status: 'queued' });
        if (href.includes('/reports/servicenow/cases/list')) return jsonResponse({ cases: [] });
        if (href.includes('/reports/servicenow/daily')) return jsonResponse({ agents: [], team: {} });
        if (href.includes('/reports/servicenow/cases')) return jsonResponse({ stale: true, truncated: true, series: [], totals: {}, durations_hours: { resolve: { median: 1, avg: 2, n: 3 }, close: {} }, by_contact_type: {}, customer_portal: { count: 0 }, backlog: {} });
        return jsonResponse({ error: 'unexpected' }, 404);
      }
    }
  });
  try {
    const headers = { Authorization: 'Bearer live-admin', Accept: 'application/json' };
    const orders = await get(ctx.base, '/portal/orders', { Authorization: 'Bearer live-admin', Accept: 'text/html' });
    assert.equal(orders.status, 200);
    const orderCall = calls.find((call) => call.url.includes('/api/admin/orders') && !call.url.includes('orders.csv'));
    assert.ok(orderCall);
    assert.match(orderCall.url, /onlineorderingweb\.onrender\.com\/api\/admin\/orders/);
    assert.match(orderCall.url, /tests=0/);
    assert.doesNotMatch(orderCall.url, /status=completed/);
    assert.equal(orderCall.authorization, 'Bearer live-admin');
    assert.equal(orderCall.cookie, null);
    const summaryCall = calls.find((call) => call.url.includes('/api/admin/summary'));
    assert.match(summaryCall.url, /tests=0/);

    const job = await get(ctx.base, '/api/portal/uboss-job?id=11111111-2222-4333-8444-555555555555', headers);
    assert.equal(job.status, 200);
    const jobCall = calls.find((call) => call.url.includes('/api/admin/uboss-job'));
    assert.match(jobCall.url, /id=11111111-2222-4333-8444-555555555555/);
    assert.equal(jobCall.authorization, 'Bearer live-admin');

    const snow = await get(ctx.base, '/portal/servicenow', { Authorization: 'Bearer live-admin', Accept: 'text/html' });
    assert.equal(snow.status, 200);
    const html = await snow.text();
    assert.match(html, /snapshot is stale/);
    assert.match(html, /truncated/);
    const caseCall = calls.find((call) => /\/reports\/servicenow\/cases(\?|$)/.test(call.url));
    const listCall = calls.find((call) => call.url.includes('/reports/servicenow/cases/list'));
    const dailyCall = calls.find((call) => call.url.includes('/reports/servicenow/daily'));
    assert.ok(caseCall && listCall && dailyCall);
    for (const call of [caseCall, listCall, dailyCall]) {
      assert.match(call.url, /iris-liveavatar\.onrender\.com/);
      assert.equal(call.authorization, 'Bearer reports-secret');
    }
  } finally {
    await ctx.close();
  }
});
