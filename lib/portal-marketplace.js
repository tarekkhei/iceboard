'use strict';

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRODUCT_NAMES = { numbers: 'Numbers', sip: 'SIP', broadworks: 'BroadWorks' };

function daysAgo(n) {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() - n);
  return dt.toISOString();
}

function monthKey(date = new Date()) {
  return date.toISOString().slice(0, 10).slice(0, 7);
}

function day(iso) {
  return String(iso || '').slice(0, 10);
}

function daysBetween(from, to) {
  const out = [];
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return out;
  for (let cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    out.push(cursor.toISOString().slice(0, 10));
  }
  return out;
}

function rangeOf(query) {
  const source = query || {};
  const to = /^\d{4}-\d{2}-\d{2}$/.test(source.to || '') ? source.to : new Date().toISOString().slice(0, 10);
  let from = /^\d{4}-\d{2}-\d{2}$/.test(source.from || '') ? source.from : '';
  if (!from) {
    const start = new Date(`${to}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 29);
    from = start.toISOString().slice(0, 10);
  }
  const span = Math.max(1, daysBetween(from, to).length);
  const prevEnd = new Date(`${from}T00:00:00Z`);
  prevEnd.setUTCDate(prevEnd.getUTCDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setUTCDate(prevStart.getUTCDate() - (span - 1));
  return {
    from,
    to,
    prevFrom: prevStart.toISOString().slice(0, 10),
    prevTo: prevEnd.toISOString().slice(0, 10)
  };
}

function inRange(iso, from, to) {
  const value = day(iso);
  return !!value && value >= from && value <= to;
}

function delta(now, prev) {
  return { value: now, prev, change: now - prev };
}

function isWaiting(grant) {
  return !grant.approved && !grant.admin && ((grant.requested || []).length > 0 || (grant.bundles || []).length > 0);
}

function isErrorStatus(status) {
  return status != null && (Number(status) >= 400 || Number(status) === 0);
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function mean(values) {
  if (!values.length) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function csvCell(value) {
  let text = value == null ? '' : String(value);
  if ((/^\s*[=+\-@]/.test(text) || /^[\t\r]/.test(text)) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvText(header, rows) {
  return [header.join(','), ...rows.map((row) => row.map(csvCell).join(','))].join('\n');
}

function audit(state, event, detail) {
  state.audit.unshift({
    at: new Date().toISOString(),
    event,
    email: 'jerwin@iristel.com',
    ip: '10.8.0.4',
    outcome: 'ok',
    detail,
    user_agent: 'iceboard'
  });
}

function seed(state) {
  state.grants = [
    {
      accountId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      organization: 'Northwind',
      email: 'northwind@example.com',
      admin: false,
      approved: true,
      products: ['numbers', 'sip'],
      requested: [],
      bundles: [{ name: 'Voice trunk', apis: ['sip', 'numbers'] }],
      businessRegNumber: '889120334',
      regCheck: 'verified · registry match',
      department: '',
      accountType: 'Business customer',
      application: 'Northwind Portal',
      capturedOn: daysAgo(20),
      broadworksEnterprise: null,
      plan: {
        cardOnFile: true, pastDue: false, sandboxCalls: 12, sandboxLimit: 100, sandboxExtra: 0,
        standardEvents: 80, advancedEvents: 6, cents: 18450
      }
    },
    {
      accountId: 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff',
      organization: 'Harbour',
      email: 'harbour@example.com',
      admin: false,
      approved: false,
      products: [],
      requested: ['sip'],
      bundles: [],
      businessRegNumber: '',
      regCheck: 'pending · documents',
      department: 'Operations',
      accountType: 'Wholesale partner',
      application: 'Harbour App',
      capturedOn: daysAgo(2),
      broadworksEnterprise: null,
      plan: {
        cardOnFile: false, pastDue: false, sandboxCalls: 0, sandboxLimit: 25, sandboxExtra: 0,
        standardEvents: 0, advancedEvents: 0, cents: 0
      }
    },
    {
      accountId: 'cccccccc-dddd-eeee-ffff-111111111111',
      organization: 'Prairie Lines',
      email: 'prairie@example.com',
      admin: false,
      approved: true,
      products: ['broadworks', 'sip'],
      requested: [],
      bundles: [{ name: 'Hosted voice', apis: ['broadworks'] }],
      businessRegNumber: '441908221',
      regCheck: 'verified · registry match',
      department: '',
      accountType: 'Business customer',
      application: 'Prairie Console',
      capturedOn: daysAgo(12),
      broadworksEnterprise: 'PrairieEnt',
      plan: {
        cardOnFile: true, pastDue: true, sandboxCalls: 42, sandboxLimit: 50, sandboxExtra: 0,
        standardEvents: 20, advancedEvents: 4, cents: 9200
      }
    }
  ];
  const samples = [
    [0, 'northwind@example.com', 'numbers', 'POST', '/v2/numbers/order', 201, 420, true, 2.5, 'live', 'standard'],
    [0, 'harbour@example.com', 'sip', 'GET', '/v2/sip/trunks', 200, 180, false, 0, 'sandbox', 'free'],
    [1, 'northwind@example.com', 'sip', 'POST', '/v2/sip/calls', 500, 900, false, 0, 'live', 'standard'],
    [1, 'prairie@example.com', 'broadworks', 'GET', '/v2/broadworks/users', 200, 240, true, 4, 'live', 'advanced'],
    [2, 'northwind@example.com', 'numbers', 'GET', '/v2/numbers/search', 200, 160, false, 0, 'live', 'free'],
    [3, 'prairie@example.com', 'sip', 'POST', '/v2/sip/trunks', 200, 310, true, 2.5, 'live', 'standard'],
    [4, 'northwind@example.com', 'numbers', 'POST', '/v2/numbers/order', 201, 380, true, 2.5, 'live', 'standard'],
    [5, 'prairie@example.com', 'broadworks', 'POST', '/v2/broadworks/users', 502, 1400, false, 0, 'live', 'advanced'],
    [6, 'northwind@example.com', 'sip', 'GET', '/v2/sip/calls', 200, 150, true, 2.5, 'live', 'standard'],
    [8, 'northwind@example.com', 'numbers', 'GET', '/v2/numbers/search', 404, 90, false, 0, 'live', 'free'],
    [10, 'prairie@example.com', 'sip', 'GET', '/v2/sip/trunks', 200, 200, true, 2.5, 'live', 'standard'],
    [35, 'northwind@example.com', 'numbers', 'GET', '/v2/numbers/search', 200, 140, true, 2.5, 'live', 'standard']
  ];
  state.usage = samples.map((row, index) => ({
    at: daysAgo(row[0]),
    email: row[1],
    mindAccount: row[1].startsWith('prairie') ? '' : 'MIND-4401',
    product: row[2],
    method: row[3],
    endpoint: row[4],
    status: row[5],
    ms: row[6],
    billable: row[7],
    priceCents: row[8],
    mode: row[9],
    rateClass: row[10],
    ip: `10.8.0.${20 + index}`,
    userAgent: 'Marketplace console'
  }));
  state.requests = [
    {
      id: 'req-harbour',
      receivedAt: daysAgo(2),
      organization: 'Harbour',
      email: 'harbour@example.com',
      applicationName: 'Harbour App',
      products: ['sip'],
      status: 'pending-review',
      reasons: []
    }
  ];
  const month = monthKey();
  state.billingRows = [
    {
      month,
      email: 'northwind@example.com',
      pastDue: false,
      mindAccount: 'MIND-4401',
      calls: 8,
      standardEvents: 80,
      advancedEvents: 6,
      sandboxCalls: 12,
      billableCalls: 86,
      cents: 18450,
      card: 'Visa ••4242',
      invoice: { number: 'INV-1001', cents: 20848, sent: true, taxReview: false },
      charge: { status: 'paid', cents: 20848 }
    },
    {
      month,
      email: 'prairie@example.com',
      pastDue: true,
      mindAccount: 'MIND-4510',
      calls: 4,
      standardEvents: 20,
      advancedEvents: 4,
      sandboxCalls: 42,
      billableCalls: 24,
      cents: 9200,
      card: 'Visa ••1881',
      invoice: { number: 'INV-1002', cents: 10396, sent: true, taxReview: false },
      charge: { status: 'declined', cents: 10396 }
    },
    {
      month,
      email: 'harbour@example.com',
      pastDue: false,
      mindAccount: '',
      calls: 1,
      standardEvents: 0,
      advancedEvents: 0,
      sandboxCalls: 1,
      billableCalls: 0,
      cents: 2500,
      card: '',
      invoice: null,
      charge: null
    }
  ];
}

function accountId(body) {
  return String((body || {}).accountId || '').trim().toLowerCase();
}

function findGrant(state, id) {
  return state.grants.find((grant) => String(grant.accountId).toLowerCase() === id);
}

function summary(state, query) {
  const range = rangeOf(query);
  const product = String((query && query.product) || '').trim();
  let grants = state.grants.slice();
  let usage = state.usage.slice();
  if (product) {
    grants = grants.filter((grant) => (grant.products || []).includes(product) || (grant.requested || []).includes(product));
    usage = usage.filter((row) => row.product === product);
  }
  const useIn = usage.filter((row) => inRange(row.at, range.from, range.to));
  const usePrev = usage.filter((row) => inRange(row.at, range.prevFrom, range.prevTo));
  const days = daysBetween(range.from, range.to);
  const index = new Map(days.map((value, i) => [value, i]));
  const zeros = () => days.map(() => 0);
  const calls = zeros();
  const errors = zeros();
  const requests = zeros();
  const ok = zeros();
  const revenueCents = zeros();
  const p95Ms = days.map(() => null);
  const perDayMs = days.map(() => []);
  const waiting = grants.filter(isWaiting);
  const approved = grants.filter((grant) => grant.approved);
  const reqIn = grants.filter((grant) => inRange(grant.capturedOn, range.from, range.to));
  const reqPrev = grants.filter((grant) => inRange(grant.capturedOn, range.prevFrom, range.prevTo));
  reqIn.forEach((grant) => {
    const slot = index.get(day(grant.capturedOn));
    if (slot != null) requests[slot] += 1;
  });
  const statusMix = { ok: 0, client4xx: 0, server5xx: 0, network: 0 };
  const perProduct = new Map();
  const callers = new Map();
  const endpoints = new Map();
  const touch = (id) => {
    if (!perProduct.has(id)) {
      perProduct.set(id, {
        id,
        name: PRODUCT_NAMES[id] || id,
        accounts: 0,
        calls: 0,
        errors: 0,
        revenueCents: 0,
        callers: new Set(),
        ms: [],
        daily: zeros()
      });
    }
    return perProduct.get(id);
  };
  approved.forEach((grant) => (grant.products || []).forEach((id) => { touch(id).accounts += 1; }));
  useIn.forEach((row) => {
    const slot = index.get(day(row.at));
    const failed = isErrorStatus(row.status);
    const price = row.billable ? Number(row.priceCents) || 0 : 0;
    if (slot != null) {
      calls[slot] += 1;
      if (failed) errors[slot] += 1;
      else ok[slot] += 1;
      revenueCents[slot] += price;
      if (row.ms != null) perDayMs[slot].push(Number(row.ms));
    }
    if (!failed) statusMix.ok += 1;
    else if (Number(row.status) === 0) statusMix.network += 1;
    else if (Number(row.status) >= 500) statusMix.server5xx += 1;
    else statusMix.client4xx += 1;
    if (row.product) {
      const bucket = touch(row.product);
      bucket.calls += 1;
      if (failed) bucket.errors += 1;
      bucket.revenueCents += price;
      if (row.email) bucket.callers.add(row.email);
      if (row.ms != null) bucket.ms.push(Number(row.ms));
      if (slot != null) bucket.daily[slot] += 1;
    }
    const key = `${row.method} ${row.endpoint} ${row.product || ''}`;
    const endpoint = endpoints.get(key) || {
      method: row.method, path: row.endpoint, product: row.product || '', calls: 0, errors: 0, ms: [], lastAt: null
    };
    endpoint.calls += 1;
    if (failed) endpoint.errors += 1;
    if (row.ms != null) endpoint.ms.push(Number(row.ms));
    endpoint.lastAt = !endpoint.lastAt || String(row.at) > String(endpoint.lastAt) ? row.at : endpoint.lastAt;
    endpoints.set(key, endpoint);
    if (row.email) {
      const caller = callers.get(row.email) || {
        email: row.email,
        organization: (grants.find((grant) => grant.email === row.email) || {}).organization || '',
        calls: 0,
        errors: 0,
        revenueCents: 0,
        lastAt: null
      };
      caller.calls += 1;
      if (failed) caller.errors += 1;
      caller.revenueCents += price;
      caller.lastAt = !caller.lastAt || String(row.at) > String(caller.lastAt) ? row.at : caller.lastAt;
      callers.set(row.email, caller);
    }
  });
  perDayMs.forEach((values, slot) => { p95Ms[slot] = percentile(values, 95); });
  const byProduct = [...perProduct.values()]
    .map((item) => ({
      id: item.id,
      name: item.name,
      accounts: item.accounts,
      calls: item.calls,
      errors: item.errors,
      revenueCents: Math.round(item.revenueCents),
      callers: item.callers.size,
      avgMs: mean(item.ms),
      p95Ms: percentile(item.ms, 95),
      daily: item.daily
    }))
    .sort((a, b) => b.calls - a.calls || b.accounts - a.accounts);
  const msNow = useIn.map((row) => Number(row.ms)).filter((value) => Number.isFinite(value));
  const msPrev = usePrev.map((row) => Number(row.ms)).filter((value) => Number.isFinite(value));
  const rate = (part, all) => (all ? Math.round((part / all) * 1000) / 10 : null);
  const revenueNow = Math.round(useIn.reduce((sum, row) => sum + (row.billable ? Number(row.priceCents) || 0 : 0), 0));
  const revenuePrev = Math.round(usePrev.reduce((sum, row) => sum + (row.billable ? Number(row.priceCents) || 0 : 0), 0));
  const oldest = waiting.map((grant) => grant.capturedOn).filter(Boolean).sort()[0] || null;
  return {
    range,
    sources: {
      crm: { available: true, error: null, durable: true },
      local: { durable: true, fromEnv: false, dataDir: 'mock' }
    },
    kpis: {
      approvedAccounts: delta(approved.length, approved.length),
      productsGranted: delta(new Set(approved.flatMap((grant) => grant.products || [])).size, new Set(approved.flatMap((grant) => grant.products || [])).size),
      pendingRequests: delta(waiting.length, waiting.length),
      requests: delta(reqIn.length, reqPrev.length),
      calls: delta(useIn.length, usePrev.length),
      activeUsers: delta(new Set(useIn.map((row) => row.email)).size, new Set(usePrev.map((row) => row.email)).size),
      successRate: delta(rate(statusMix.ok, useIn.length), rate(usePrev.filter((row) => !isErrorStatus(row.status)).length, usePrev.length)),
      p95Ms: delta(percentile(msNow, 95), percentile(msPrev, 95)),
      revenueCents: delta(revenueNow, revenuePrev)
    },
    series: { days, requests, calls, errors, ok, revenueCents, p95Ms },
    byProduct,
    byStatus: [
      { status: 'pending-review', count: reqIn.filter(isWaiting).length },
      { status: 'approved', count: reqIn.filter((grant) => grant.approved || grant.admin).length }
    ],
    grants,
    requests: state.requests.filter((row) => inRange(row.receivedAt, range.from, range.to)),
    usage: useIn.slice().reverse(),
    products: Object.entries(PRODUCT_NAMES).map(([id, name]) => ({ id, name })),
    statusMix,
    latency: {
      avgMs: mean(msNow),
      p50Ms: percentile(msNow, 50),
      p95Ms: percentile(msNow, 95),
      prevP95Ms: percentile(msPrev, 95)
    },
    byEndpoint: [...endpoints.values()].sort((a, b) => b.calls - a.calls).slice(0, 15).map((item) => ({
      method: item.method,
      path: item.path,
      product: item.product,
      calls: item.calls,
      errors: item.errors,
      avgMs: mean(item.ms),
      p95Ms: percentile(item.ms, 95),
      lastAt: item.lastAt
    })),
    byCaller: [...callers.values()].sort((a, b) => b.calls - a.calls).slice(0, 10),
    pending: { count: waiting.length, oldestAt: oldest }
  };
}

function billingView(state, month) {
  const rows = state.billingRows.filter((row) => row.month === month).map((row) => {
    const { month: unused, ...rest } = row;
    void unused;
    return rest;
  });
  return {
    month,
    totalCents: rows.reduce((sum, row) => sum + (Number(row.cents) || 0), 0),
    rows
  };
}

function billingCsv(payload, month) {
  const header = ['Email', 'MIND account', 'Calls', 'Standard events', 'Advanced events', 'Sandbox calls', 'Amount (cents)', 'Invoice', 'Invoice cents', 'Charge status', 'Charge cents'];
  const rows = ((payload && payload.rows) || []).map((row) => [
    row.email,
    row.mindAccount || '',
    row.calls,
    row.standardEvents,
    row.advancedEvents,
    row.sandboxCalls,
    row.cents,
    row.invoice ? row.invoice.number : '',
    row.invoice ? row.invoice.cents : '',
    row.charge ? row.charge.status : '',
    row.charge ? row.charge.cents : ''
  ]);
  return csvText(header, rows);
}

function invoiceHtml(row, month) {
  const cents = row.invoice ? row.invoice.cents : row.cents;
  const dollars = (Number(cents || 0) / 100).toFixed(2);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Invoice preview</title></head><body><h1>Invoice preview</h1><p>${row.email}</p><p>Month ${month}</p><p>Amount CAD ${dollars}</p><p>This is a preview. No charge was posted.</p></body></html>`;
}

function handle(state, method, pathname, body, search) {
  const verb = String(method || 'GET').toUpperCase();
  if (pathname === '/marketplace/admin/summary' && verb === 'GET') {
    return { status: 200, json: summary(state, search || {}) };
  }
  if (pathname === '/marketplace/admin/access' && verb === 'POST') {
    const id = accountId(body);
    if (!GUID_RE.test(id)) return { status: 400, json: { error: 'accountId must be an account GUID' } };
    const grant = findGrant(state, id);
    if (!grant) return { status: 404, json: { error: 'Account not found' } };
    const approved = body ? body.approved : undefined;
    const enterprise = body ? body.broadworksEnterprise : undefined;
    if (approved === undefined && enterprise === undefined) {
      return { status: 400, json: { error: 'send approved and/or broadworksEnterprise' } };
    }
    if (approved !== undefined && typeof approved !== 'boolean') {
      return { status: 400, json: { error: 'approved must be true or false' } };
    }
    if (enterprise !== undefined && enterprise !== null && typeof enterprise !== 'string') {
      return { status: 400, json: { error: 'broadworksEnterprise must be a string (empty or null unlinks)' } };
    }
    const done = [];
    if (approved !== undefined) {
      grant.approved = approved;
      done.push(`approved=${approved}`);
    }
    if (enterprise !== undefined) {
      grant.broadworksEnterprise = enterprise == null || String(enterprise).trim() === '' ? null : String(enterprise).trim();
      done.push(`broadworks=${grant.broadworksEnterprise || '(none)'}`);
    }
    audit(state, 'admin.access_changed', `account ${id} ${done.join(' ')}`);
    return {
      status: 200,
      json: {
        ok: true,
        audited: true,
        accountId: id,
        ...(approved !== undefined ? { approved } : {}),
        ...(enterprise !== undefined ? { broadworksEnterprise: grant.broadworksEnterprise } : {})
      }
    };
  }
  if (pathname === '/marketplace/admin/sandbox-extension' && verb === 'POST') {
    const id = accountId(body);
    if (!GUID_RE.test(id)) return { status: 400, json: { error: 'accountId must be an account GUID' } };
    const grant = findGrant(state, id);
    if (!grant) return { status: 404, json: { error: 'Account not found' } };
    const extra = Number(body && body.extraCalls);
    if (!Number.isInteger(extra) || extra < 1 || extra > 100000) {
      return { status: 400, json: { error: 'extraCalls must be a whole number from 1 to 100,000' } };
    }
    grant.plan = grant.plan || {};
    grant.plan.sandboxExtra = (grant.plan.sandboxExtra || 0) + extra;
    grant.plan.sandboxLimit = (grant.plan.sandboxLimit || 0) + extra;
    audit(state, 'admin.sandbox_extension', `account ${id} +${extra}`);
    return { status: 200, json: { ok: true, audited: true, accountId: id, extraCalls: extra, sandboxExtra: grant.plan.sandboxExtra, sandboxLimit: grant.plan.sandboxLimit } };
  }
  if (pathname === '/marketplace/admin/billing' && verb === 'GET') {
    const month = /^\d{4}-\d{2}$/.test(String((search && search.month) || '')) ? String(search.month) : monthKey();
    return { status: 200, json: billingView(state, month) };
  }
  if (pathname === '/marketplace/admin/billing/run' && verb === 'POST') {
    const month = String((body && body.month) || '');
    if (!/^\d{4}-\d{2}$/.test(month)) return { status: 400, json: { error: 'month is required' } };
    const results = [];
    state.billingRows.filter((row) => row.month === month).forEach((row) => {
      if (!row.invoice || !row.invoice.sent) {
        results.push({ email: row.email, status: 'no_invoice', cents: row.cents });
        return;
      }
      if (row.charge && (row.charge.status === 'paid' || row.charge.status === 'unknown')) {
        results.push({ email: row.email, status: row.charge.status, cents: row.charge.cents });
        return;
      }
      row.charge = { status: 'paid', cents: row.invoice.cents };
      row.pastDue = false;
      results.push({ email: row.email, status: 'paid', cents: row.charge.cents });
    });
    audit(state, 'admin.billing_run', `${month} ${results.map((row) => `${row.email} ${row.status}`).join(', ')}`);
    return { status: 200, json: { ok: true, audited: true, month, results } };
  }
  if (pathname === '/marketplace/admin/billing/invoices' && verb === 'POST') {
    const month = String((body && body.month) || '');
    if (!/^\d{4}-\d{2}$/.test(month)) return { status: 400, json: { error: 'month is required' } };
    const results = [];
    let seq = 1100 + state.billingRows.filter((row) => row.invoice).length;
    state.billingRows.filter((row) => row.month === month).forEach((row) => {
      if (row.invoice && row.invoice.sent) {
        results.push({ email: row.email, status: 'already_sent', cents: row.invoice.cents });
        return;
      }
      seq += 1;
      row.invoice = { number: `INV-${seq}`, cents: Math.round(Number(row.cents || 0) * 1.13), sent: true, taxReview: !row.mindAccount };
      results.push({ email: row.email, status: 'sent', cents: row.invoice.cents });
    });
    audit(state, 'admin.billing_invoices', `${month} ${results.map((row) => `${row.email} ${row.status}`).join(', ')}`);
    return { status: 200, json: { ok: true, audited: true, month, results } };
  }
  if ((pathname === '/marketplace/admin/billing/retry' || pathname === '/marketplace/admin/billing/mark-paid') && verb === 'POST') {
    const month = String((body && body.month) || '');
    const email = String((body && body.email) || '').trim().toLowerCase();
    if (!/^\d{4}-\d{2}$/.test(month) || !email) return { status: 400, json: { error: 'email and month are required' } };
    const row = state.billingRows.find((item) => item.month === month && item.email === email);
    if (!row) return { status: 404, json: { error: 'No billing row for that account and month' } };
    const action = pathname.endsWith('/retry') ? 'retry' : 'mark-paid';
    if (action === 'retry' && row.charge && row.charge.status === 'paid') {
      return { status: 200, json: { ok: true, audited: true, status: 'paid', email, month, cents: row.charge.cents, skipped: true } };
    }
    const cents = (row.invoice && row.invoice.cents) || row.cents || 0;
    row.charge = { status: 'paid', cents };
    row.pastDue = false;
    audit(state, action === 'retry' ? 'admin.billing_retry' : 'admin.billing_mark_paid', `${month} ${email} ${cents}`);
    return { status: 200, json: { ok: true, audited: true, status: 'paid', email, month, cents } };
  }
  if (pathname === '/marketplace/admin/billing/account' && verb === 'POST') {
    const email = String((body && body.email) || '').trim().toLowerCase();
    const mindAccount = String((body && body.mindAccount) || '').trim();
    if (!email || !mindAccount) return { status: 400, json: { error: 'email and mindAccount are required' } };
    const row = state.billingRows.find((item) => item.email === email);
    if (!row) return { status: 404, json: { error: 'No billing row for that email' } };
    row.mindAccount = mindAccount;
    audit(state, 'admin.billing_account', `${email} ${mindAccount}`);
    return { status: 200, json: { ok: true, audited: true, email, mindAccount } };
  }
  if (pathname === '/marketplace/admin/invoices/preview' && verb === 'GET') {
    const email = String((search && search.email) || '').trim().toLowerCase();
    const month = String((search && search.month) || '');
    const row = state.billingRows.find((item) => item.email === email && (!month || item.month === month));
    if (!row) return { status: 404, json: { error: 'No billing row to preview' } };
    return { status: 200, text: invoiceHtml(row, month || row.month), html: true };
  }
  if (pathname.startsWith('/marketplace/invoices/') && verb === 'GET') {
    const number = decodeURIComponent(pathname.split('/').pop() || '');
    const row = state.billingRows.find((item) => item.invoice && item.invoice.number === number);
    if (!row) return { status: 404, json: { error: 'Invoice not found' } };
    return { status: 200, text: invoiceHtml(row, row.month).replace('Invoice preview', number), html: true };
  }
  if (pathname === '/marketplace/admin/export.csv' && verb === 'GET') {
    const view = String((search && search.view) || 'grants');
    const { from, to } = rangeOf(search || {});
    if (view === 'audit') {
      const rows = state.audit.map((row) => [row.at, row.event, row.email, row.ip, row.outcome, row.detail, row.user_agent]);
      return { status: 200, text: csvText(['At', 'Event', 'Email', 'IP', 'Outcome', 'Detail', 'User agent'], rows), csv: true };
    }
    if (view === 'usage') {
      const rows = state.usage.filter((row) => inRange(row.at, from, to)).map((row) => [
        row.at, row.email, row.mindAccount, row.product, row.method, row.endpoint, row.status, row.ms,
        row.billable ? 'Yes' : 'No', row.priceCents, row.ip, row.userAgent
      ]);
      return { status: 200, text: csvText(['At', 'Email', 'MIND account', 'Product', 'Method', 'Endpoint', 'Status', 'Ms', 'Billable', 'Price (CAD cents)', 'IP', 'User agent'], rows), csv: true };
    }
    if (view === 'requests') {
      const rows = state.requests.filter((row) => inRange(row.receivedAt, from, to)).map((row) => [
        row.id, row.receivedAt, row.organization, row.email, row.applicationName, (row.products || []).join(' '), row.status, (row.reasons || []).join('; ')
      ]);
      return { status: 200, text: csvText(['Id', 'Received', 'Organization', 'Email', 'Application', 'Products', 'Status', 'Reasons'], rows), csv: true };
    }
    if (view !== 'grants' && view !== 'access') return { status: 400, json: { error: 'Unknown export view' } };
    const rows = state.grants.map((grant) => [
      grant.organization, grant.email, grant.approved ? 'Yes' : 'No',
      (grant.products || []).join(' '), (grant.requested || []).join(' '), grant.application, grant.capturedOn,
      grant.accountType, grant.businessRegNumber, grant.regCheck
    ]);
    return {
      status: 200,
      text: csvText(['Organization', 'Email', 'Approved', 'Granted products', 'Requested', 'Application', 'Captured on', 'Account type', 'Registration', 'Registration check'], rows),
      csv: true
    };
  }
  return null;
}

module.exports = { seed, handle, billingCsv, GUID_RE, monthKey };
