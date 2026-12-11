'use strict';

function daysAgo(n) {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() - n);
  return dt.toISOString();
}

function mockOrders() {
  return {
    completed: [
      { at: daysAgo(1), email: 'northwind@example.com', businessName: 'Northwind Voice', account: 'MIND-4401', orders: [{ orderNumber: 'SO-10021', numbers: ['6135550101', '6135550102'] }], provisionJobs: [{ jobId: 'UB-881', numbers: ['6135550101'] }], master: { channels: 8, accountId: 'MIND-4401', mainNumber: '6135550100' }, addOn: 'Unlimited NA', preauthorized: true, cardLast4: '4242', test: false },
      { at: daysAgo(4), email: 'harbour@example.com', businessName: 'Harbour SIP', account: 'MIND-4408', orders: [{ orderNumber: 'SO-10018', numbers: ['4165550199'] }], provisionJobs: [{ jobId: 'UB-860', numbers: ['4165550199'] }], master: { channels: 4 }, addOn: null, preauthorized: false, test: false },
      { at: daysAgo(9), email: 'test.lab@example.com', businessName: 'TEST Lab', account: 'MIND-TEST', orders: [{ orderNumber: 'SO-T1', numbers: ['0005550100'] }], provisionJobs: [], master: { channels: 2 }, test: true, testReason: 'name contains TEST' }
    ],
    open: [
      { updatedAt: daysAgo(0), status: 'active', email: 'prairie@example.com', businessName: 'Prairie Lines', account: 'MIND-4510', numbers: ['2045550144'], orderNumber: 'SO-10030', orderId: 'ord-30', error: null, test: false }
    ]
  };
}

function mockErrors() {
  const systems = ['MIND', 'ESPRESSO', 'UBOSS', 'PAYMENT', 'CRM', 'OTHER'];
  return {
    snags: systems.map((system, i) => ({
      id: `snag-${i + 1}`,
      at: daysAgo(i + 1),
      system,
      severity: i % 4 === 0 ? 'warning' : 'error',
      stage: system === 'PAYMENT' ? 'payment-declined' : system === 'UBOSS' ? 'uboss-provisioning' : 'mind-service',
      email: `ops${i}@example.com`,
      businessName: `${system} Customer ${i + 1}`,
      orderNumber: `SO-20${i}`,
      account: `MIND-55${i}`,
      detail: `${system} step failed while provisioning the trunk.`,
      numbers: [`61355501${10 + i}`],
      provisionJobs: [{ jobId: `UB-90${i}` }],
      source: i % 2 ? 'server' : 'client',
      test: false
    }))
  };
}

function mockSummary() {
  return {
    completed: { all: 128, inRange: 14, last7Days: 6, last30Days: 22 },
    inProgress: 3,
    stoppedByError: 2,
    completionRate: 88
  };
}

function mockServiceNow(query) {
  const from = query.from || daysAgo(14).slice(0, 10);
  const to = query.to || new Date().toISOString().slice(0, 10);
  return {
    generated_at: new Date().toISOString(),
    stale: false,
    truncated: false,
    window: { from, to, interval: query.interval || 'day', tz: 'America/Toronto' },
    totals: { created: 42, resolved: 31, closed: 28, open_now: 14, iris_created: 9 },
    durations_hours: {
      resolve: { median: 6, avg: 11, n: 31 },
      close: { median: 18, avg: 26, n: 28 }
    },
    series: [0, 1, 2, 3, 4].map((i) => ({
      period: daysAgo(10 - i * 2).slice(0, 10),
      created: 6 + i,
      resolved: 4 + i,
      closed: 3 + i,
      iris_created: i,
      partial: i === 4
    })),
    by_reason: { 'Network': 12, 'Billing': 8, 'Number port': 7, '(none)': 4 },
    by_contact_type: { phone: 20, email: 14, web: 8 },
    backlog: {
      by_priority: { Low: 3, Moderate: 7, High: 4 },
      by_state: { New: 4, 'In Progress': 6, 'Waiting': 4 },
      by_state_priority: [
        { state: 'New', priority: 'Moderate', count: 3 },
        { state: 'New', priority: 'High', count: 1 },
        { state: 'In Progress', priority: 'High', count: 3 },
        { state: 'In Progress', priority: 'Moderate', count: 3 },
        { state: 'Waiting', priority: 'Low', count: 3 },
        { state: 'Waiting', priority: 'Moderate', count: 1 }
      ]
    }
  };
}

function createPortalState() {
  return {
    locked: [
      { email: 'locked.user@example.com', failures: 5, lastIp: '10.8.0.14', lockedUntil: daysAgo(-1) },
      { email: 'retry.partner@example.net', failures: 5, lastIp: '10.8.0.22', lockedUntil: daysAgo(-1) }
    ],
    audit: [
      { at: daysAgo(0), event: 'login.fail', email: 'locked.user@example.com', ip: '10.8.0.14', outcome: 'denied', detail: 'wrong password', user_agent: 'Mozilla/5.0' },
      { at: daysAgo(0), event: 'session.created', email: 'jerwin@iristel.com', ip: '10.8.0.4', outcome: 'ok', detail: 'portal', user_agent: 'Mozilla/5.0' },
      { at: daysAgo(1), event: 'admin.admin_added', email: 'jerwin@iristel.com', ip: '10.8.0.4', outcome: 'ok', detail: 'oradu@iristel.com', user_agent: 'Mozilla/5.0' },
      { at: daysAgo(2), event: 'signup.credentials_created', email: 'new.partner@example.com', ip: '10.8.0.4', outcome: 'ok', detail: 'created by admin jerwin@iristel.com', user_agent: 'Mozilla/5.0' }
    ],
    admins: [
      { email: 'jerwin@iristel.com', owner: true, addedBy: null, addedAt: null },
      { email: 'jayoub@iristel.com', owner: true, addedBy: null, addedAt: null },
      { email: 'oradu@iristel.com', owner: false, addedBy: 'jerwin@iristel.com', addedAt: daysAgo(1) }
    ],
    kpis: { approvedAccounts: { value: 46 }, calls: { value: 12840, delta: 6 }, activeUsers: { value: 31 }, errors: { value: 42 } },
    grants: [
      { organization: 'Northwind', email: 'northwind@example.com', approved: true, products: ['numbers', 'sip'], requested: [], application: 'Northwind Portal', capturedOn: daysAgo(20), accountId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
      { organization: 'Harbour', email: 'harbour@example.com', approved: false, products: [], requested: ['sip'], application: 'Harbour App', capturedOn: daysAgo(2), accountId: 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff' }
    ],
    usage: [
      { at: daysAgo(0), email: 'northwind@example.com', product: 'numbers', method: 'POST', endpoint: '/v2/numbers/order', status: 201, ms: 420, billable: true, priceCents: 2.5 },
      { at: daysAgo(0), email: 'harbour@example.com', product: 'sip', method: 'GET', endpoint: '/v2/sip/trunks', status: 200, ms: 180, billable: true, priceCents: 0 },
      { at: daysAgo(1), email: 'northwind@example.com', product: 'sip', method: 'POST', endpoint: '/v2/sip/calls', status: 500, ms: 900, billable: false, priceCents: 0 }
    ]
  };
}

function marketplaceSummary(state, query) {
  const revenue = { numbers: 18450, sip: 9200 };
  return {
    range: { from: query.from || null, to: query.to || null },
    kpis: {
      approvedAccounts: { current: state.grants.filter((g) => g.approved).length, previous: state.grants.filter((g) => g.approved).length },
      calls: { current: state.usage.length, previous: 1 },
      activeUsers: { current: new Set(state.usage.map((u) => u.email)).size, previous: 1 },
      pendingRequests: { current: state.grants.filter((g) => !g.approved).length, previous: 1 },
      revenueCents: { current: 27650, previous: 24000 }
    },
    byProduct: [
      { id: 'numbers', name: 'Numbers', accounts: 20, calls: 8000, errors: 12, revenueCents: revenue.numbers },
      { id: 'sip', name: 'SIP', accounts: 16, calls: 4840, errors: 8, revenueCents: revenue.sip }
    ],
    grants: state.grants,
    usage: state.usage,
    pending: state.grants.filter((g) => !g.approved)
  };
}

function auditCsv(state) {
  const header = ['At', 'Event', 'Email', 'IP', 'Outcome', 'Detail', 'User agent'];
  const lines = [header.join(',')];
  for (const row of state.audit) {
    lines.push([row.at, row.event, row.email, row.ip, row.outcome, row.detail, row.user_agent].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  }
  return lines.join('\n');
}

function createPortalClient(config, fetchImpl = global.fetch) {
  const state = createPortalState();

  async function gateway(token, pathname, { method = 'GET', body, search, csv = false } = {}) {
    if (config.authMode === 'mock') return mockGateway(method, pathname, body, search, csv);
    const url = new URL(pathname, config.marketplaceBaseUrl);
    if (search) {
      for (const [key, value] of Object.entries(search)) {
        if (value != null && value !== '') url.searchParams.set(key, String(value));
      }
    }
    const response = await fetchImpl(url, {
      method,
      headers: {
        Accept: csv ? 'text/csv' : 'application/json',
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000)
    });
    const text = await response.text();
    if (csv || (response.headers.get('content-type') || '').includes('csv')) {
      return { status: response.status, text, csv: true };
    }
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = { error: text.slice(0, 300) }; }
    return { status: response.status, json, text };
  }

  function mockGateway(method, pathname, body, search, csv) {
    if (pathname.startsWith('/marketplace/admin/audit') && csv) return { status: 200, text: auditCsv(state), csv: true };
    if (pathname === '/marketplace/admin/audit') {
      return { status: 200, json: { rows: state.audit, total: state.audit.length, kpis: { logins24h: 4, failed24h: 1, lockedNow: state.locked.length, signups24h: 1, rateLimited24h: 0 } } };
    }
    if (pathname === '/marketplace/admin/locked') return { status: 200, json: { rows: state.locked } };
    if (pathname === '/marketplace/admin/unlock' && method === 'POST') {
      const email = String(body?.email || '').toLowerCase();
      const before = state.locked.length;
      state.locked = state.locked.filter((row) => row.email !== email);
      return { status: 200, json: { ok: true, email, wasLocked: state.locked.length !== before } };
    }
    if (pathname === '/marketplace/admin/admins' && method === 'GET') return { status: 200, json: { rows: state.admins } };
    if (pathname === '/marketplace/admin/admins' && method === 'POST') {
      const email = String(body?.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@(iristel|telehop)\.com$/i.test(email)) return { status: 400, json: { error: 'Only @iristel.com or @telehop.com emails can be admins' } };
      if (state.admins.some((row) => row.email === email)) return { status: 409, json: { error: `${email} is already an admin` } };
      state.admins.push({ email, owner: false, addedBy: 'jerwin@iristel.com', addedAt: new Date().toISOString() });
      return { status: 200, json: { ok: true, email, rows: state.admins } };
    }
    if (pathname.startsWith('/marketplace/admin/admins/') && method === 'DELETE') {
      const email = decodeURIComponent(pathname.split('/').pop() || '').toLowerCase();
      const row = state.admins.find((item) => item.email === email);
      if (!row) return { status: 404, json: { error: `${email} is not an admin` } };
      if (row.owner) return { status: 400, json: { error: `${email} is an owner and can't be removed` } };
      state.admins = state.admins.filter((item) => item.email !== email);
      return { status: 200, json: { ok: true, email, rows: state.admins } };
    }
    if (pathname === '/marketplace/admin/create-login' && method === 'POST') {
      const email = String(body?.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 400, json: { error: 'Enter a valid email address.' } };
      return { status: 200, json: { ok: true, email, emailed: body?.sendEmail !== false, bcc: [] } };
    }
    if (pathname === '/marketplace/admin/summary') return { status: 200, json: marketplaceSummary(state, search || {}) };
    if (pathname === '/marketplace/admin/export.csv') return { status: 200, text: auditCsv(state), csv: true };
    return { status: 404, json: { error: 'Not found' } };
  }

  async function ordering(token, pathname, search) {
    if (config.authMode === 'mock' || config.dataMode === 'mock') {
      if (pathname === '/api/admin/orders') return { status: 200, json: mockOrders() };
      if (pathname === '/api/admin/errors' || pathname === '/api/snags') return { status: 200, json: mockErrors() };
      if (pathname === '/api/admin/summary') return { status: 200, json: mockSummary() };
    }
    const url = new URL(pathname, config.onlineOrderingBaseUrl);
    if (search) {
      for (const [key, value] of Object.entries(search)) {
        if (value != null && value !== '') url.searchParams.set(key, String(value));
      }
    }
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (config.onlineOrderingKey) headers['x-dashboard-key'] = config.onlineOrderingKey;
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(20000) });
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = { error: text.slice(0, 300) }; }
    return { status: response.status, json };
  }

  async function serviceNow(search) {
    if (config.authMode === 'mock' || config.dataMode === 'mock') return { status: 200, json: mockServiceNow(search || {}) };
    if (!config.reportsToken) return { status: 503, json: { error: 'not_configured', message: 'REPORTS_TOKEN is not set.' } };
    const url = new URL('/reports/servicenow/cases', config.irisReportsBaseUrl);
    for (const [key, value] of Object.entries(search || {})) {
      if (value != null && value !== '') url.searchParams.set(key, String(value));
    }
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${config.reportsToken}` },
      signal: AbortSignal.timeout(20000)
    });
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = { error: text.slice(0, 300) }; }
    return { status: response.status, json };
  }

  return { gateway, ordering, serviceNow, state };
}

module.exports = { createPortalClient };
