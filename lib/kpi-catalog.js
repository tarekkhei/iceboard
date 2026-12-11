'use strict';

const sql = require('./oracle/sql');
const { StatusCodes } = require('./status');
const { expand } = require('./oracle/exclusion-builder');

function quote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function toOracleDate(value) {
  return value ? `DATE '${value}'` : 'NULL';
}

function toSqlLiteral(value) {
  return !value || !String(value).trim() ? 'NULL' : quote(String(value).trim());
}

function normalizeSql(text) {
  return text.replace(/\r\n/g, '\n').split('\n').map((line) => line.trimEnd()).join('\n').trim();
}

function substitute(text, parameters) {
  let out = text;
  const ordered = parameters.filter((p) => p.name !== 'ui_status').sort((a, b) => b.name.length - a.name.length);
  for (const p of ordered) {
    const pattern = new RegExp(`:${p.name}(?![A-Za-z0-9_])`, 'gi');
    out = out.replace(pattern, p.value);
  }
  return out;
}

function buildParameters(text, filter, patterns, statusOverride, activeStatus) {
  const parameters = [
    { name: 'p_provider', value: quote(filter.providerCode || 'ICENP') },
    { name: 'p_from', value: toOracleDate(filter.fromDate) },
    { name: 'p_to', value: toOracleDate(filter.toDate) },
    { name: 'p_to_exclusive', value: toOracleDate(filter.toExclusive) },
    { name: 'p_region', value: toSqlLiteral(filter.region) },
    { name: 'p_product', value: toSqlLiteral(filter.product) },
    { name: 'p_exclude_product', value: quote(sql.ExcludedProductCode) },
    { name: 'p_service_type', value: toSqlLiteral(filter.serviceType) },
    { name: 'p_search', value: toSqlLiteral(filter.search) },
    { name: 'p_include_test_accounts', value: filter.includeTestAccounts ? '1' : '0' },
    { name: 'ui_status', value: filter.status ? quote(filter.status.trim()) : 'NULL' }
  ];
  (patterns || []).forEach((pattern, i) => {
    parameters.push({ name: `p_excl_${i}`, value: quote(pattern) });
  });
  if (/:p_status/i.test(text)) {
    parameters.push({ name: 'p_status', value: quote(statusOverride || filter.status || StatusCodes.PendingClose) });
  }
  if (/:p_active_status/i.test(text)) {
    parameters.push({ name: 'p_active_status', value: quote(activeStatus || StatusCodes.Active) });
  }
  return parameters;
}

function render(text, filter, patterns, statusOverride, activeStatus, notes, key, title) {
  const expanded = expand(normalizeSql(text), patterns || []);
  const parameters = buildParameters(expanded, filter, patterns, statusOverride, activeStatus);
  const header = ['-- Bind parameters (from current UI filters)'];
  for (const p of parameters) {
    const label = p.name === 'ui_status' ? 'UI Status' : `:${p.name}`;
    header.push(`--   ${label.padEnd(16)} = ${p.value}`);
  }
  return {
    key,
    title,
    notes,
    sql: `${header.join('\n')}\n\n${substitute(expanded, parameters)}`,
    parameters
  };
}

function getDashboardKpiQueries(filter, patterns) {
  const newActive = normalizeSql(sql.CountNewActiveLines);
  const current = normalizeSql(sql.CountCurrentActiveLines);
  const suspendedSql = normalizeSql(sql.CountSuspendedAccounts);
  const pendingSql = normalizeSql(sql.CountPendingCancellationAccounts);
  const cancellationSql = normalizeSql(sql.CountCancellationAccounts);
  const permanentClosedSql = normalizeSql(sql.CountPermanentClosedAccounts);
  const opening = normalizeSql(sql.CountOpeningActiveLines);
  const net = [
    '-- Net Growth = New Active Lines − Cancellation Events',
    '',
    '-- [1] New Active Lines',
    newActive,
    '',
    '-- [2] Cancellation Events (unique T-status accounts, FROMDATE entry)',
    cancellationSql
  ].join('\n');
  const churn = [
    '-- Churn Rate = Cancellation Events / Opening Active Lines * 100',
    '',
    '-- [1] Cancellation Events (numerator — unique T-status accounts, FROMDATE entry)',
    cancellationSql,
    '',
    '-- [2] Opening Active Lines (denominator)',
    opening
  ].join('\n');
  const entries = [
    ['new-active', 'New Active Lines', newActive, null, null, 'Date field: ACCOUNTS.REGISTRATIONDATE. Metric: COUNT(DISTINCT a.id). Never uses ACTIVATIONDATE / FIRSTACTIVATIONDATE.'],
    ['current-active', 'Current Active Lines', current, null, StatusCodes.Active, "Account-level current snapshot. FROM accounts a · COUNT(DISTINCT a.id) · activationdate IS NOT NULL AND ownstatus = 'A'. No dashboard registration-date range."],
    ['suspended', 'Suspended Events', suspendedSql, StatusCodes.Suspended, null, 'Unique accounts that entered Suspended (S) in the selected period. ACCTSTATUS.FROMDATE is the event date.'],
    ['pending-cancellation', 'Pending Cancellation', pendingSql, StatusCodes.PendingClose, null, 'Unique accounts that entered Pending to Close (C) in the selected period. ACCTSTATUS.FROMDATE is the event date.'],
    ['cancellation', 'Cancellation Events', cancellationSql, StatusCodes.PermanentClosed, null, 'Unique accounts that entered Permanently Closed (T) in the selected period. ACCTSTATUS.FROMDATE is the event date.'],
    ['permanent-closed', 'Permanent Closed', permanentClosedSql, StatusCodes.PermanentClosed, null, 'Same definition as Cancellation Events. Unique accounts that entered Permanently Closed (T).'],
    ['net-growth', 'Net Growth', net, StatusCodes.PermanentClosed, null, 'Formula: New Active Lines − Cancellation Events.'],
    ['churn', 'Churn Rate', churn, StatusCodes.PermanentClosed, StatusCodes.Active, 'Formula: Cancellation Events ÷ Opening Active Lines × 100.']
  ];
  const out = {};
  for (const [key, title, text, statusOverride, activeStatus, notes] of entries) {
    out[key] = render(text, filter, patterns, statusOverride, activeStatus, notes, key, title);
  }
  return out;
}

module.exports = { getDashboardKpiQueries };
