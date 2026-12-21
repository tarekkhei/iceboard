'use strict';

function daysAgo(n) {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() - n);
  return dt.toISOString();
}

function includeTests(search) {
  const flag = search && (search.tests === '1' || search.tests === 1 || search.tests === true || search.tests === 'true');
  return !!flag;
}

function withoutTests(rows, search) {
  if (includeTests(search)) return rows;
  return rows.filter((row) => !row.test);
}

function mockOrders(search) {
  const payload = {
    completed: [
      {
        at: daysAgo(1),
        email: 'northwind@example.com',
        businessName: 'Northwind Voice',
        account: 'MIND-4401',
        orders: [{ orderNumber: 'SO-10021', numbers: ['6135550101', '6135550102', '6135550103'] }],
        provisionJobs: [
          { jobId: 'a1b2c3d4-e5f6-4a70-8abc-ef1234567890', status: 'done', numbers: ['6135550101'] },
          { jobId: 'b2c3d4e5-f6a7-4b81-9bcd-f12345678901', status: 'queued', numbers: ['6135550102'] }
        ],
        master: { channels: 8, accountId: 'MIND-4401', mainNumber: '6135550100', mindModel: 'master' },
        addOn: 'Unlimited NA',
        preauthorized: true,
        cardLast4: '4242',
        test: false
      },
      {
        at: daysAgo(4),
        email: 'harbour@example.com',
        businessName: 'Harbour SIP',
        account: 'MIND-4408',
        orders: [{ orderNumber: 'SO-10018', numbers: ['4165550199'] }],
        provisionJobs: [{ jobId: 'c3d4e5f6-a7b8-4c92-8cde-123456789abc', status: 'done', numbers: ['4165550199'] }],
        master: { channels: 4, accountId: 'MIND-4408', mainNumber: '4165550100' },
        addOn: null,
        preauthorized: false,
        test: false
      },
      {
        at: daysAgo(9),
        email: 'test.lab@example.com',
        businessName: 'TEST Lab',
        account: 'MIND-TEST',
        orders: [{ orderNumber: 'SO-T1', numbers: ['0005550100'] }],
        provisionJobs: [],
        master: { channels: 2 },
        test: true,
        testReason: 'name contains TEST'
      }
    ],
    open: [
      {
        updatedAt: daysAgo(0),
        status: 'active',
        email: 'prairie@example.com',
        businessName: 'Prairie Lines',
        account: 'MIND-4510',
        numbers: ['2045550144'],
        orderNumber: 'SO-10030',
        orderId: 'ord-30',
        error: 'MIND rejected the service address.',
        orders: [{ orderNumber: 'SO-10030', numbers: ['2045550144'] }],
        provisionJobs: [{ jobId: 'd4e5f6a7-b8c9-4d03-9def-23456789abcd', status: 'failed', numbers: ['2045550144'] }],
        master: { accountId: 'MIND-4510', mainNumber: '2045550100' },
        mindModel: 'service',
        services: [{ channels: 2, name: 'Voice' }, { channels: 2, name: 'Fax' }],
        test: false
      },
      {
        updatedAt: hoursAgo(5),
        status: 'ordering_numbers',
        email: 'lakeside@example.com',
        businessName: 'Lakeside Trunk',
        account: 'MIND-4522',
        orders: [{ orderNumber: 'SO-10033', numbers: ['7055550160', '7055550161'] }],
        provisionJobs: [],
        master: { channels: 6, accountId: 'MIND-4522' },
        test: false
      },
      {
        updatedAt: hoursAgo(8),
        status: 'numbers_rejected',
        email: 'harbour@example.com',
        businessName: 'Harbour SIP',
        account: 'MIND-4408',
        orders: [{ orderNumber: 'SO-10019', numbers: ['4165550188'] }],
        provisionJobs: [],
        error: 'Numbers were rejected by the carrier.',
        master: { channels: 2, accountId: 'MIND-4408' },
        test: false
      },
      {
        updatedAt: daysAgo(2),
        status: 'replaced',
        email: 'northwind@example.com',
        businessName: 'Northwind Voice',
        account: 'MIND-4401',
        orders: [{ orderNumber: 'SO-10011', numbers: ['6135550190'] }],
        provisionJobs: [],
        master: { channels: 4, accountId: 'MIND-4401' },
        test: false
      }
    ]
  };
  return {
    completed: withoutTests(payload.completed, search),
    open: withoutTests(payload.open, search)
  };
}

function hoursAgo(n) {
  return new Date(Date.now() - n * 60 * 60 * 1000).toISOString();
}

function mockErrors(search) {
  const systems = ['MIND', 'ESPRESSO', 'UBOSS', 'PAYMENT', 'CRM', 'OTHER'];
  const snags = systems.map((system, i) => ({
    id: `snag-${i + 1}`,
    at: i === 0 ? hoursAgo(2) : daysAgo(i + 1),
    system,
    severity: i % 4 === 0 ? 'warning' : 'error',
    stage: system === 'PAYMENT' ? 'payment-declined' : system === 'UBOSS' ? 'uboss-provisioning' : 'mind-service',
    email: i === 1 ? 'prairie@example.com' : `ops${i}@example.com`,
    businessName: i === 1 ? 'Prairie Lines' : `${system} Customer ${i + 1}`,
    businessPhone: `61355501${20 + i}`,
    orderNumber: `SO-20${i}`,
    orderId: `ord-20${i}`,
    account: `MIND-55${i}`,
    channels: 2 + i,
    reference: `REF-20${i}`,
    detail: `${system} step failed while provisioning the trunk.`,
    numbers: [`61355501${10 + i}`],
    provisionJobs: [{ jobId: `UB-90${i}`, status: 'failed' }],
    orderProblems: i % 2 ? ['Address not serviceable'] : ['LOA missing', 'Main number already assigned'],
    context: { step: system.toLowerCase(), attempt: i + 1 },
    source: i % 2 ? 'server' : 'client',
    test: system === 'OTHER'
  }));
  return { snags: withoutTests(snags, search) };
}

function mockSummary(search) {
  return {
    completed: { all: 128, inRange: 14, last7Days: 6, last30Days: 22 },
    inProgress: 4,
    stoppedByError: 2,
    completionRate: 88,
    testsLeftOut: includeTests(search) ? 0 : 1,
    stopped: [
      { at: hoursAgo(3), email: 'prairie@example.com', businessName: 'Prairie Lines', account: 'MIND-4510', detail: 'MIND rejected the service address.' },
      { at: daysAgo(1), email: 'ops3@example.com', businessName: 'PAYMENT Customer 4', account: 'MIND-553', detail: 'Payment was declined.' }
    ]
  };
}

function mockUbossJob(id) {
  return {
    id,
    status: 'done',
    account: 'MIND-4401',
    businessName: 'Northwind Voice',
    email: 'northwind@example.com',
    numbers: ['6135550101', '6135550102'],
    updatedAt: hoursAgo(1),
    detail: 'Provisioned the trunk and registered the numbers.'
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
    source: 'mock',
    totals: { created: 42, resolved: 31, closed: 28, open_now: 14 },
    durations_hours: {
      resolve: { median: 6, avg: 11, n: 31 },
      close: { median: 18, avg: 26, n: 28 }
    },
    series: [0, 1, 2, 3, 4].map((i) => ({
      period: daysAgo(10 - i * 2).slice(0, 10),
      created: 6 + i,
      resolved: 4 + i,
      closed: 3 + i,
      partial: i === 4
    })),
    by_reason: { Network: 12, Billing: 8, 'Number port': 7, '(none)': 4 },
    by_contact_type: { phone: 20, email: 14, web: 8 },
    customer_portal: { count: 5 },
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

function caseLink(number) {
  return `https://iristel.service-now.com/nav_to.do?uri=sn_customerservice_case.do?sysparm_query=number=${number}`;
}

function mockServiceNowList() {
  return {
    generated_at: new Date().toISOString(),
    stale: false,
    truncated: false,
    source: 'mock',
    window: { from: daysAgo(14).slice(0, 10), to: new Date().toISOString().slice(0, 10) },
    totals: { cases: 3, unassigned: 1, no_team: 1, test_excluded: 0 },
    cases: [
      {
        number: 'CS0012401',
        link: caseLink('CS0012401'),
        created_at: hoursAgo(2),
        priority: '2',
        priority_label: 'High',
        state: 'In Progress',
        source: 'phone',
        team: { id: 'team-care', name: 'Customer Care' },
        assigned_to: 'A. Chen',
        category: 'Network',
        subcategory: 'SIP',
        test: false
      },
      {
        number: 'CS0012394',
        link: caseLink('CS0012394'),
        created_at: hoursAgo(6),
        priority: '3',
        priority_label: 'Moderate',
        state: 'New',
        source: 'email',
        team: null,
        assigned_to: null,
        category: 'Inventory',
        subcategory: 'DID',
        test: false
      },
      {
        number: 'CS0012388',
        link: caseLink('CS0012388'),
        created_at: daysAgo(1),
        priority: '4',
        priority_label: 'Low',
        state: 'Waiting',
        source: 'web',
        team: { id: 'team-noc', name: 'Network Operations' },
        assigned_to: 'J. Patel',
        category: 'Billing',
        subcategory: '',
        test: false
      }
    ]
  };
}

function mockServiceNowDaily() {
  return {
    generated_at: new Date().toISOString(),
    truncated: false,
    source: 'mock',
    date: new Date().toISOString().slice(0, 10),
    tz: 'America/Toronto',
    open_source: 'snapshot',
    snapshot_at: new Date().toISOString(),
    totals: { closed: 9, resolved: 6, new: 8, open: 14, waiting_info: 4, test_excluded: 1 },
    teams: [
      {
        id: 'team-care',
        name: 'Customer Care',
        closed: 5,
        resolved: 4,
        new: 5,
        open: 9,
        waiting_info: 2,
        agents: [
          { id: 'a-chen', name: 'A. Chen', closed: 3, resolved: 2, new: 2, open: 4, waiting_info: 1 },
          { id: 'm-roy', name: 'M. Roy', closed: 2, resolved: 2, new: 3, open: 5, waiting_info: 1 }
        ]
      },
      {
        id: 'team-noc',
        name: 'Network Operations',
        closed: 4,
        resolved: 2,
        new: 3,
        open: 5,
        waiting_info: 2,
        agents: [
          { id: 'j-patel', name: 'J. Patel', closed: 4, resolved: 2, new: 3, open: 5, waiting_info: 2 }
        ]
      }
    ]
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

  function mockOrdering(pathname, search) {
    if (pathname === '/api/admin/orders') return { status: 200, json: mockOrders(search) };
    if (pathname === '/api/admin/errors' || pathname === '/api/snags') return { status: 200, json: mockErrors(search) };
    if (pathname === '/api/admin/summary') return { status: 200, json: mockSummary(search) };
    if (pathname === '/api/admin/uboss-job') return { status: 200, json: mockUbossJob(search?.id || '') };
    return null;
  }

  async function orderingFetch(token, pathname, search) {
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

  async function ordering(token, pathname, search) {
    if (config.authMode === 'mock') {
      const mocked = mockOrdering(pathname, search);
      if (mocked) return mocked;
    }
    return orderingFetch(token, pathname, search);
  }

  async function ubossJob(token, id) {
    const jobId = String(id || '').trim();
    if (!jobId) return { status: 400, json: { error: 'id is required' } };
    if (config.authMode === 'mock') return { status: 200, json: mockUbossJob(jobId) };
    return orderingFetch(token, '/api/admin/uboss-job', { id: jobId });
  }

  async function reports(pathname, search) {
    if (config.authMode === 'mock') {
      if (pathname.endsWith('/cases/list')) return { status: 200, json: mockServiceNowList(search) };
      if (pathname.endsWith('/daily')) return { status: 200, json: mockServiceNowDaily(search) };
      return { status: 200, json: mockServiceNow(search || {}) };
    }
    if (!config.reportsToken) return { status: 503, json: { error: 'not_configured', message: 'REPORTS_TOKEN is not set.' } };
    const url = new URL(pathname, config.irisReportsBaseUrl);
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

  function serviceNow(search) {
    return reports('/reports/servicenow/cases', search);
  }

  function serviceNowList(search) {
    return reports('/reports/servicenow/cases/list', search);
  }

  function serviceNowDaily(search) {
    return reports('/reports/servicenow/daily', search);
  }

  return { gateway, ordering, ubossJob, serviceNow, serviceNowList, serviceNowDaily, state };
}

module.exports = { createPortalClient };
