'use strict';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const STATUS_META = {
  completed: ['Completed', 'pill-success'],
  active: ['In progress', 'pill-info'],
  in_progress: ['In progress', 'pill-info'],
  open: ['In progress', 'pill-info'],
  ordering: ['Ordering numbers', 'pill-info'],
  ordering_numbers: ['Ordering numbers', 'pill-info'],
  rejected: ['Numbers rejected', 'pill-danger'],
  numbers_rejected: ['Numbers rejected', 'pill-danger'],
  replaced: ['Replaced by a newer order', 'pill-warning'],
  superseded: ['Replaced by a newer order', 'pill-warning']
};

const STAGE_LABELS = {
  'payment-declined': 'Payment declined',
  'uboss-provisioning': 'UBoss provisioning',
  'mind-service': 'MIND service',
  'number-order': 'Number order',
  'number-search': 'Number search',
  'client-validation': 'Client validation',
  'espresso-order': 'Espresso order'
};

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function formatNanp(value) {
  const digits = digitsOnly(value);
  const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (ten.length !== 10) return String(value || '');
  return `${ten.slice(0, 3)}-${ten.slice(3, 6)}-${ten.slice(6)}`;
}

function formatWhen(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
}

function statusKey(status) {
  return String(status || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function statusMeta(status) {
  return STATUS_META[statusKey(status)] || [status ? String(status) : 'In progress', 'pill-info'];
}

function isFinished(order) {
  return statusKey(order.status) === 'completed';
}

function collectNumbers(order) {
  const seen = new Set();
  const out = [];
  const push = (value) => {
    const text = String(value || '').trim();
    if (!text || seen.has(text)) return;
    seen.add(text);
    out.push(text);
  };
  for (const item of order.orders || []) {
    for (const number of item.numbers || []) push(number);
  }
  for (const job of order.provisionJobs || []) {
    for (const number of job.numbers || []) push(number);
  }
  for (const number of order.numbers || []) push(number);
  return out;
}

function formatNumberList(numbers, limit = 2) {
  const formatted = (numbers || []).map(formatNanp);
  const shown = formatted.slice(0, limit);
  const extra = formatted.length - shown.length;
  return {
    shown,
    extra,
    text: shown.join(', ') + (extra > 0 ? ` +${extra} more` : ''),
    all: formatted.join(', ')
  };
}

function channels(order) {
  if (order.master && order.master.channels != null && order.master.channels !== '') {
    return Number(order.master.channels);
  }
  const model = order.mindModel || order.master?.mindModel;
  if (model === 'service') {
    return (order.services || []).reduce((sum, service) => sum + (Number(service.channels) || 0), 0);
  }
  return null;
}

function voicePlan(order) {
  const explicit = String(order.voicePlanStatus || order.voicePlan || '').trim().toLowerCase();
  if (explicit === 'missing') return { kind: 'missing', label: 'Missing', name: '' };
  if (explicit === 'pending') return { kind: 'pending', label: 'Pending', name: '' };
  if (explicit === 'added' || order.addOn) {
    return { kind: 'added', label: 'Added', name: order.addOn || '' };
  }
  if (isFinished(order)) return { kind: 'missing', label: 'Missing', name: '' };
  return { kind: 'pending', label: 'Pending', name: '' };
}

function preauth(order) {
  if (order.preauthorized == null || order.preauthorized === '') {
    return { text: '--', card: '' };
  }
  const card = order.cardLast4 ? `Card ••${order.cardLast4}` : '';
  return { text: order.preauthorized ? 'Yes' : 'No', card };
}

function jobShort(id) {
  return String(id || '').replace(/-/g, '').slice(0, 8);
}

function jobs(order) {
  return (order.provisionJobs || []).map((job) => ({
    id: job.jobId || job.id || '',
    short: jobShort(job.jobId || job.id || ''),
    status: job.status || '',
    numbers: job.numbers || []
  })).filter((job) => job.id);
}

function normalizeOrder(raw, bucket) {
  const source = raw || {};
  const orders = Array.isArray(source.orders) && source.orders.length
    ? source.orders
    : (source.orderNumber ? [{ orderNumber: source.orderNumber, numbers: source.numbers || [] }] : []);
  const status = source.status || (bucket === 'completed' ? 'completed' : 'active');
  return {
    ...source,
    at: source.at || source.updatedAt || source.createdAt || '',
    status,
    bucket: bucket || (statusKey(status) === 'completed' ? 'completed' : 'open'),
    orders,
    provisionJobs: source.provisionJobs || [],
    email: source.email || '',
    businessName: source.businessName || '',
    account: source.account || source.master?.accountId || '',
    test: !!source.test,
    testReason: source.testReason || '',
    addOn: source.addOn || '',
    error: source.error || source.lastError || '',
    mindModel: source.mindModel || source.master?.mindModel || '',
    services: source.services || [],
    master: source.master || {},
    numbers: source.numbers || []
  };
}

function orderRows(payload) {
  const body = payload || {};
  const completed = (body.completed || []).map((row) => normalizeOrder(row, 'completed'));
  const open = (body.open || []).map((row) => normalizeOrder(row, 'open'));
  return completed.concat(open);
}

function orderSearchBlob(order) {
  const parts = [
    order.email,
    order.businessName,
    order.account,
    order.master?.accountId,
    order.error,
    ...(order.orders || []).map((item) => item.orderNumber),
    ...jobs(order).map((job) => job.id),
    ...collectNumbers(order)
  ];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

function orderMatches(order, query) {
  const q = String(query || '').trim();
  if (!q) return true;
  if (orderSearchBlob(order).includes(q.toLowerCase())) return true;
  const needle = digitsOnly(q);
  if (needle.length < 3) return false;
  return collectNumbers(order).some((number) => digitsOnly(number).includes(needle));
}

function isUuid(value) {
  return UUID_RE.test(String(value || '').trim());
}

function stageLabel(stage) {
  const key = String(stage || '').trim().toLowerCase();
  if (!key) return '';
  if (STAGE_LABELS[key]) return STAGE_LABELS[key];
  return key.replace(/[-_]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function errorStats(rows) {
  const now = Date.now();
  const counts = {};
  let last24 = 0;
  for (const row of rows || []) {
    const at = new Date(row.at || row.when || 0).getTime();
    if (Number.isFinite(at) && now - at <= 24 * 60 * 60 * 1000 && now - at >= 0) last24 += 1;
    if (row.severity === 'warning') continue;
    const system = row.system || 'OTHER';
    counts[system] = (counts[system] || 0) + 1;
  }
  let topSystem = '';
  let topCount = 0;
  for (const [system, count] of Object.entries(counts)) {
    if (count > topCount) {
      topSystem = system;
      topCount = count;
    }
  }
  return { last24, topSystem, topCount };
}

function testsIncluded(value) {
  return value === '1' || value === 1 || value === true || value === 'true';
}

function csvRows(payload) {
  return orderRows(payload).map((order) => {
    const numbers = formatNumberList(collectNumbers(order), 20);
    const plan = voicePlan(order);
    const auth = preauth(order);
    const [statusLabel] = statusMeta(order.status);
    const jobText = jobs(order).map((job) => [job.id, job.status].filter(Boolean).join(' ')).join('; ');
    return [
      formatWhen(order.at),
      statusLabel,
      order.test ? 'Test' : '',
      order.businessName,
      order.email,
      order.account,
      numbers.all,
      channels(order) == null ? '' : String(channels(order)),
      jobText,
      plan.name ? `${plan.label} ${plan.name}` : plan.label,
      auth.text,
      order.cardLast4 || ''
    ];
  });
}

const CSV_HEADERS = [
  'When', 'Status', 'Test', 'Customer', 'Email', 'MIND account', 'Phone numbers',
  'Channels', 'UBoss jobs', 'Voice plan', 'Pre-authorized', 'Card last 4'
];

const PORTAL_COLORS = {
  navy: '#004A9F',
  magenta: '#D1155A',
  amber: '#F79009',
  green: '#12B76A',
  sky: '#008EE8'
};

function kpiParts(metric) {
  if (metric == null || metric === '') return { value: null, prev: null, change: null };
  if (typeof metric === 'number') return { value: metric, prev: null, change: null };
  const value = metric.current != null ? metric.current : (metric.value != null ? metric.value : null);
  const prev = metric.previous != null ? metric.previous : (metric.prev != null ? metric.prev : null);
  let change = metric.change;
  if (change == null && value != null && prev != null && Number.isFinite(Number(value)) && Number.isFinite(Number(prev))) {
    change = Number(value) - Number(prev);
  }
  return { value, prev, change: change == null ? null : change };
}

function dayKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function countsByDay(rows, pick) {
  const map = new Map();
  for (const row of rows || []) {
    const key = dayKey(pick ? pick(row) : row.at);
    if (!key) continue;
    map.set(key, (map.get(key) || 0) + 1);
  }
  const labels = [...map.keys()].sort();
  return { labels, values: labels.map((key) => map.get(key)) };
}

function chart(spec) {
  return spec;
}

function sum(values) {
  return (values || []).reduce((total, value) => total + (Number(value) || 0), 0);
}

function marketplaceCharts(summary) {
  const source = summary || {};
  const series = source.series || {};
  const days = series.days || [];
  const charts = [];
  if (days.length) {
    const datasets = [
      { label: 'Calls', data: series.calls || [], color: PORTAL_COLORS.navy },
      { label: 'Errors', data: series.errors || [], color: PORTAL_COLORS.magenta }
    ];
    if (Array.isArray(series.p95Ms)) datasets.push({ label: 'p95 ms', data: series.p95Ms, color: PORTAL_COLORS.amber, axis: 'y1' });
    charts.push(chart({
      id: 'chart-mkt-traffic',
      type: 'line',
      section: 'overview',
      wide: true,
      title: 'Calls and errors',
      label: `API calls per day from ${days[0]} to ${days[days.length - 1]}. ${sum(series.calls)} calls, ${sum(series.errors)} errors.`,
      labels: days,
      datasets
    }));
    charts.push(chart({
      id: 'chart-mkt-requests',
      type: 'bar',
      section: 'overview',
      title: 'Access requests',
      label: `Access requests per day. ${sum(series.requests)} requests in this range.`,
      labels: days,
      datasets: [{ label: 'Requests', data: series.requests || [], color: PORTAL_COLORS.navy }]
    }));
  }
  const mix = source.statusMix;
  if (mix) {
    charts.push(chart({
      id: 'chart-mkt-mix',
      type: 'doughnut',
      section: 'overview',
      title: 'Call results',
      label: `Call results. 2xx ${mix.ok || 0}, 4xx ${mix.client4xx || 0}, 5xx ${mix.server5xx || 0}, no answer ${mix.network || 0}.`,
      labels: ['2xx', '4xx', '5xx', 'No answer'],
      values: [mix.ok || 0, mix.client4xx || 0, mix.server5xx || 0, mix.network || 0],
      colors: [PORTAL_COLORS.green, PORTAL_COLORS.amber, PORTAL_COLORS.magenta, PORTAL_COLORS.navy]
    }));
  }
  const products = source.byProduct || [];
  if (products.length) {
    charts.push(chart({
      id: 'chart-mkt-adoption',
      type: 'bar',
      section: 'overview',
      title: 'Adoption by API',
      label: `Accounts granted and calling per API. ${products.map((item) => `${item.name} granted ${item.accounts || 0}, calling ${item.callers || 0}`).join('. ')}.`,
      labels: products.map((item) => item.name),
      datasets: [
        { label: 'Accounts granted', data: products.map((item) => item.accounts || 0), color: PORTAL_COLORS.navy },
        { label: 'Accounts calling', data: products.map((item) => item.callers || 0), color: PORTAL_COLORS.sky }
      ]
    }));
    charts.push(chart({
      id: 'chart-mkt-callers',
      type: 'bar',
      section: 'usage',
      horizontal: true,
      height: Math.max(180, (source.byCaller || []).length * 36),
      title: 'Calls by partner',
      label: `Calls per partner. ${(source.byCaller || []).map((item) => `${item.organization || item.email} ${item.calls}`).join('. ')}.`,
      labels: (source.byCaller || []).map((item) => item.organization || item.email),
      datasets: [{ label: 'Calls', data: (source.byCaller || []).map((item) => item.calls || 0), color: PORTAL_COLORS.navy }]
    }));
    charts.push(chart({
      id: 'chart-mkt-latency',
      type: 'bar',
      section: 'usage',
      horizontal: true,
      height: Math.max(180, products.length * 42),
      title: 'Latency by API',
      label: `Average and p95 latency in milliseconds. ${products.map((item) => `${item.name} average ${item.avgMs == null ? 'none' : item.avgMs}, p95 ${item.p95Ms == null ? 'none' : item.p95Ms}`).join('. ')}.`,
      labels: products.map((item) => item.name),
      datasets: [
        { label: 'Average ms', data: products.map((item) => item.avgMs || 0), color: PORTAL_COLORS.navy },
        { label: 'p95 ms', data: products.map((item) => item.p95Ms || 0), color: PORTAL_COLORS.amber }
      ]
    }));
    if (series.revenueCents) {
      charts.push(chart({
        id: 'chart-mkt-revenue',
        type: 'bar',
        section: 'billing',
        title: 'Revenue by day',
        label: `Billed cents per day. ${sum(series.revenueCents)} cents in this range.`,
        labels: days,
        datasets: [{ label: 'Cents', data: series.revenueCents, color: PORTAL_COLORS.green }]
      }));
    }
    charts.push(chart({
      id: 'chart-mkt-revenue-api',
      type: 'bar',
      section: 'billing',
      horizontal: true,
      title: 'Revenue by API',
      label: `Revenue in cents per API. ${products.map((item) => `${item.name} ${item.revenueCents || 0}`).join('. ')}.`,
      labels: products.map((item) => item.name),
      datasets: [{ label: 'Cents', data: products.map((item) => item.revenueCents || 0), color: PORTAL_COLORS.green }]
    }));
  }
  return { charts };
}

function serviceNowHalf(report, key) {
  const series = (report && report.series) || [];
  const values = series.map((row) => Number(row[key]) || 0);
  if (values.length < 2) return null;
  const mid = Math.floor(values.length / 2);
  const earlier = values.slice(0, mid).reduce((total, value) => total + value, 0);
  const later = values.slice(mid).reduce((total, value) => total + value, 0);
  return { earlier, later, change: later - earlier, text: `Later half ${later} · earlier half ${earlier}` };
}

function serviceNowCharts(report, caseList, daily) {
  const source = report || {};
  const series = source.series || [];
  const labels = series.map((row) => row.period);
  const charts = [];
  if (labels.length) {
    charts.push(chart({
      id: 'chart-sn-volume',
      type: 'line',
      title: 'Cases over time',
      label: `Cases by period. Created ${sum(series.map((row) => row.created))}, resolved ${sum(series.map((row) => row.resolved))}, closed ${sum(series.map((row) => row.closed))}.`,
      labels,
      datasets: [
        { label: 'Created', data: series.map((row) => row.created || 0), color: PORTAL_COLORS.navy },
        { label: 'Resolved', data: series.map((row) => row.resolved || 0), color: PORTAL_COLORS.green },
        { label: 'Closed', data: series.map((row) => row.closed || 0), color: PORTAL_COLORS.magenta }
      ]
    }));
  }
  const reasons = Object.entries(source.by_reason || {});
  if (reasons.length) {
    charts.push(chart({
      id: 'chart-sn-reason',
      type: 'bar',
      horizontal: true,
      height: Math.max(180, reasons.length * 36),
      title: 'By reason',
      label: `Cases by reason. ${reasons.map(([name, count]) => `${name === '(none)' ? 'Not set' : name} ${count}`).join('. ')}.`,
      labels: reasons.map(([name]) => (name === '(none)' ? 'Not set' : name)),
      datasets: [{ label: 'Cases', data: reasons.map(([, count]) => count), color: PORTAL_COLORS.navy }]
    }));
  }
  const contacts = Object.entries(source.by_contact_type || {});
  if (contacts.length) {
    charts.push(chart({
      id: 'chart-sn-contact',
      type: 'doughnut',
      title: 'By contact type',
      label: `Cases by contact type. ${contacts.map(([name, count]) => `${name} ${count}`).join('. ')}.`,
      labels: contacts.map(([name]) => name),
      values: contacts.map(([, count]) => count)
    }));
  }
  const mix = (source.backlog && source.backlog.by_state_priority) || [];
  if (mix.length) {
    const states = [...new Set(mix.map((row) => row.state))];
    const priorities = [...new Set(mix.map((row) => row.priority))];
    const colors = [PORTAL_COLORS.navy, PORTAL_COLORS.magenta, PORTAL_COLORS.amber, PORTAL_COLORS.green, PORTAL_COLORS.sky];
    charts.push(chart({
      id: 'chart-sn-backlog',
      type: 'bar',
      stacked: true,
      title: 'Backlog by state and priority',
      label: `Open backlog. ${mix.map((row) => `${row.state} ${row.priority} ${row.count}`).join('. ')}.`,
      labels: states,
      datasets: priorities.map((priority, index) => ({
        label: priority,
        data: states.map((state) => {
          const found = mix.find((row) => row.state === state && row.priority === priority);
          return found ? found.count : 0;
        }),
        color: colors[index % colors.length]
      }))
    }));
  }
  const cases = (caseList && (caseList.cases || caseList.rows)) || [];
  const closed = /^(closed|resolved|cancelled|canceled)$/i;
  const buckets = { 'Under 1 day': 0, '1–3 days': 0, '3–7 days': 0, '7+ days': 0 };
  const now = Date.now();
  cases.forEach((row) => {
    if (closed.test(String(row.state || ''))) return;
    const opened = new Date(row.created_at || row.opened_at || row.opened || 0).getTime();
    if (!Number.isFinite(opened) || opened <= 0) return;
    const age = (now - opened) / 86400000;
    if (age < 1) buckets['Under 1 day'] += 1;
    else if (age < 3) buckets['1–3 days'] += 1;
    else if (age < 7) buckets['3–7 days'] += 1;
    else buckets['7+ days'] += 1;
  });
  if (cases.length) {
    charts.push(chart({
      id: 'chart-sn-aging',
      type: 'bar',
      title: 'Open case age',
      label: `Open cases by age. ${Object.entries(buckets).map(([name, count]) => `${name} ${count}`).join('. ')}.`,
      labels: Object.keys(buckets),
      datasets: [{ label: 'Open cases', data: Object.values(buckets), color: PORTAL_COLORS.amber }]
    }));
  }
  const teams = (daily && daily.teams) || [];
  if (teams.length) {
    charts.push(chart({
      id: 'chart-sn-teams',
      type: 'bar',
      horizontal: true,
      height: Math.max(180, teams.length * 36),
      title: 'Open cases by team',
      label: `Daily team snapshot. ${teams.map((team) => `${team.name} open ${team.open == null ? 0 : team.open}`).join('. ')}.`,
      labels: teams.map((team) => team.name || 'Unassigned'),
      datasets: [{ label: 'Open', data: teams.map((team) => team.open || 0), color: PORTAL_COLORS.navy }]
    }));
  }
  return { charts };
}

function orderCharts(rows) {
  const list = rows || [];
  const byDay = countsByDay(list, (row) => row.at);
  const status = new Map();
  const plans = new Map();
  list.forEach((row) => {
    const [label] = statusMeta(row.status);
    status.set(label, (status.get(label) || 0) + 1);
    const plan = voicePlan(row).label;
    plans.set(plan, (plans.get(plan) || 0) + 1);
  });
  const charts = [];
  if (byDay.labels.length) {
    charts.push(chart({
      id: 'chart-orders-daily',
      type: 'bar',
      title: 'Orders by day',
      label: `Orders in this result by day. ${list.length} orders.`,
      labels: byDay.labels,
      datasets: [{ label: 'Orders', data: byDay.values, color: PORTAL_COLORS.navy }]
    }));
  }
  if (status.size) {
    charts.push(chart({
      id: 'chart-orders-status',
      type: 'doughnut',
      title: 'Status mix',
      label: `Order status in this result. ${[...status.entries()].map(([name, count]) => `${name} ${count}`).join('. ')}.`,
      labels: [...status.keys()],
      values: [...status.values()]
    }));
  }
  if (plans.size) {
    charts.push(chart({
      id: 'chart-orders-plan',
      type: 'bar',
      title: 'Voice plan',
      label: `Voice plan in this result. ${[...plans.entries()].map(([name, count]) => `${name} ${count}`).join('. ')}.`,
      labels: [...plans.keys()],
      datasets: [{ label: 'Orders', data: [...plans.values()], color: PORTAL_COLORS.magenta }]
    }));
  }
  return { charts, note: 'Counts are for the orders in this result. The list may be capped.' };
}

function errorCharts(rows) {
  const list = rows || [];
  const byDay = countsByDay(list, (row) => row.at || row.when);
  const systems = new Map();
  const stages = new Map();
  const sources = new Map();
  list.forEach((row) => {
    const system = row.system || 'OTHER';
    systems.set(system, (systems.get(system) || 0) + 1);
    const stage = stageLabel(row.stage) || 'Not set';
    stages.set(stage, (stages.get(stage) || 0) + 1);
    const source = row.source || 'unknown';
    sources.set(source, (sources.get(source) || 0) + 1);
  });
  const charts = [];
  if (byDay.labels.length) {
    charts.push(chart({
      id: 'chart-errors-daily',
      type: 'bar',
      title: 'Errors by day',
      label: `Errors and warnings in this result by day. ${list.length} rows.`,
      labels: byDay.labels,
      datasets: [{ label: 'Rows', data: byDay.values, color: PORTAL_COLORS.magenta }]
    }));
  }
  if (systems.size) {
    charts.push(chart({
      id: 'chart-errors-system',
      type: 'bar',
      horizontal: true,
      height: Math.max(180, systems.size * 36),
      title: 'By system',
      label: `Rows by system. ${[...systems.entries()].map(([name, count]) => `${name} ${count}`).join('. ')}.`,
      labels: [...systems.keys()],
      datasets: [{ label: 'Rows', data: [...systems.values()], color: PORTAL_COLORS.navy }]
    }));
  }
  if (stages.size) {
    charts.push(chart({
      id: 'chart-errors-stage',
      type: 'bar',
      title: 'By stage',
      label: `Rows by stage. ${[...stages.entries()].map(([name, count]) => `${name} ${count}`).join('. ')}.`,
      labels: [...stages.keys()],
      datasets: [{ label: 'Rows', data: [...stages.values()], color: PORTAL_COLORS.amber }]
    }));
  }
  if (sources.size) {
    charts.push(chart({
      id: 'chart-errors-source',
      type: 'doughnut',
      title: 'By source',
      label: `Rows by source. ${[...sources.entries()].map(([name, count]) => `${name} ${count}`).join('. ')}.`,
      labels: [...sources.keys()],
      values: [...sources.values()]
    }));
  }
  return { charts, note: 'Counts are for the errors in this result. The list may be capped.' };
}

function grantState(grant) {
  if (grant.plan && grant.plan.pastDue) return 'pastdue';
  if (grant.approved || grant.admin) return 'approved';
  if ((grant.requested || []).length || (grant.bundles || []).length) return 'waiting';
  return 'none';
}

module.exports = {
  UUID_RE,
  digitsOnly,
  formatNanp,
  formatWhen,
  statusMeta,
  isFinished,
  collectNumbers,
  formatNumberList,
  channels,
  voicePlan,
  preauth,
  jobs,
  jobShort,
  normalizeOrder,
  orderRows,
  orderSearchBlob,
  orderMatches,
  isUuid,
  stageLabel,
  errorStats,
  testsIncluded,
  csvRows,
  CSV_HEADERS,
  kpiParts,
  marketplaceCharts,
  serviceNowHalf,
  serviceNowCharts,
  orderCharts,
  errorCharts,
  grantState,
  PORTAL_COLORS
};
