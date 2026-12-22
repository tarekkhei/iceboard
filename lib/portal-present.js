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
  CSV_HEADERS
};
