'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const sql = require('../lib/oracle/sql');
const builder = require('../lib/oracle/exclusion-builder');
const { resolveDateField } = require('../lib/metrics');
const { map, getDisplayLabel, getAllMappings, StatusCodes } = require('../lib/status');
const { normalizeFilter } = require('../lib/filters');
const { loadConfig, resolveProvider, providerDisplayName } = require('../lib/config');
const { getDashboard } = require('../lib/dashboard');

const config = loadConfig({ dataMode: 'mock', authMode: 'mock' });

test('date fields match the billing rules', () => {
  assert.equal(resolveDateField('new-active-lines'), 'ACCOUNTS.REGISTRATIONDATE');
  assert.equal(resolveDateField('activations'), 'ACCOUNTS.REGISTRATIONDATE');
  assert.equal(resolveDateField('current-active-lines'), 'Snapshot');
  assert.equal(resolveDateField('activated-during-period'), 'ACCOUNTS.ACTIVATIONDATE');
  assert.equal(resolveDateField('status-events'), 'ACCTSTATUS.FROMDATE');
  assert.equal(resolveDateField('suspended-events'), 'ACCTSTATUS.FROMDATE');
  assert.equal(resolveDateField('pending-cancellation'), 'ACCTSTATUS.FROMDATE');
  assert.equal(resolveDateField('cancellation'), 'ACCTSTATUS.FROMDATE');
  assert.equal(resolveDateField('permanent-closed'), 'ACCTSTATUS.FROMDATE');
  assert.equal(resolveDateField('status-end'), 'ACCTSTATUS.TODATE');
  assert.throws(() => resolveDateField('unknown-metric'), /Unknown metric/);
});

test('new active SQL uses registration date and never activation date', () => {
  const text = sql.CountNewActiveLines + sql.SelectNewActiveLines + sql.ActivationTrend + sql.NewActiveBaseFrom;
  assert.match(sql.CountNewActiveLines, /FROM accounts a/i);
  assert.match(sql.CountNewActiveLines, /COUNT\(DISTINCT a\.id\)/i);
  assert.match(text, /a\.registrationdate/i);
  assert.match(sql.CountNewActiveLines, /:p_to_exclusive/);
  assert.doesNotMatch(text, /acs\.registrationdate/i);
  assert.doesNotMatch(sql.CountNewActiveLines, /COUNT\(DISTINCT acs\.id\)/i);
  assert.doesNotMatch(text, /ACTIVATIONDATE/i);
  assert.doesNotMatch(text, /FIRSTACTIVATIONDATE/i);
  assert.doesNotMatch(text, /a\.activationdate/i);
});

test('current active SQL is a snapshot with no period filter', () => {
  assert.match(sql.CountCurrentActiveLines, /FROM accounts a/i);
  assert.match(sql.CountCurrentActiveLines, /COUNT\(DISTINCT a\.id\)/i);
  assert.match(sql.CurrentActiveBaseFrom, /a\.activationdate IS NOT NULL/i);
  assert.match(sql.CurrentActiveBaseFrom, /a\.ownstatus = :p_active_status/i);
  assert.doesNotMatch(sql.CurrentActiveBaseFrom, /registrationdate >=/i);
  assert.doesNotMatch(sql.CurrentActiveBaseFrom, /activationdate >=/i);
  assert.doesNotMatch(sql.CurrentActiveBaseFrom, /fromdate >=/i);
  assert.doesNotMatch(sql.CurrentActiveBaseFrom, /:p_from/i);
  assert.doesNotMatch(sql.CurrentActiveBaseFrom, /:p_to/i);
});

test('activated during period uses activation date on accounts', () => {
  assert.match(sql.ActivatedDuringPeriodBaseFrom, /a\.activationdate >= :p_from/i);
  assert.match(sql.ActivatedDuringPeriodBaseFrom, /a\.activationdate < :p_to_exclusive/i);
  assert.match(sql.CountActivatedDuringPeriod, /COUNT\(DISTINCT a\.id\)/i);
});

test('status events use FROMDATE and keep TODATE as the end only', () => {
  const text = sql.StatusEventBaseFrom + sql.CountStatusEvents + sql.SelectStatusEvents + sql.CancellationTrend + sql.StatusDistribution;
  assert.match(text, /ast\.fromdate >= :p_from/i);
  assert.match(text, /ast\.fromdate <= :p_to/i);
  assert.doesNotMatch(text, /ast\.todate >= :p_from/i);
  assert.doesNotMatch(text, /ast\.todate <= :p_to/i);
  assert.match(sql.SelectStatusEvents, /ast\.todate AS status_end_date/i);
});

test('suspended, pending, and cancellation counts are distinct accounts on FROMDATE', () => {
  for (const text of [sql.CountSuspendedAccounts, sql.CountPendingCancellationAccounts, sql.CountCancellationAccounts]) {
    assert.match(text, /FROM accounts a/i);
    assert.match(text, /COUNT\(DISTINCT a\.id\)/i);
    assert.match(text, /ast\.fromdate >= :p_from/i);
    assert.match(text, /ast\.fromdate < :p_to_exclusive/i);
    assert.doesNotMatch(text, /ast\.todate >= :p_from/i);
    assert.doesNotMatch(text, /INNER JOIN acctstatus/i);
  }
  assert.equal(sql.SuspendedAccountsBaseFrom, sql.PendingCancellationAccountsBaseFrom);
  assert.equal(sql.SuspendedAccountsBaseFrom, sql.CancellationAccountsBaseFrom);
  assert.equal(sql.CancellationAccountsBaseFrom, sql.PermanentClosedAccountsBaseFrom);
  assert.equal(sql.CountCancellationAccounts, sql.CountPermanentClosedAccounts);
  assert.match(sql.SelectCancellationAccounts, /PARTITION BY ast\.accountid/i);
  assert.match(sql.SelectPendingCancellationAccounts, /qpc\.rn = 1/i);
  assert.match(sql.SelectCancellationAccounts, /qc\.rn = 1/i);
  assert.equal(sql.ExcludedProductCode, 'ICENP_MASTER');
});

test('selects show the product catalog name', () => {
  for (const text of [
    sql.SelectNewActiveLines, sql.SelectCurrentActiveLines, sql.SelectActivatedDuringPeriod,
    sql.SelectSuspendedAccounts, sql.SelectStatusEvents, sql.SelectStatusHistory,
    sql.SelectPendingCancellationAccounts, sql.SelectCancellationAccounts
  ]) {
    assert.match(text, /NVL\(p\.description/i);
    assert.match(text, /LEFT JOIN products p/i);
    assert.doesNotMatch(text, /acs\.productcode AS product/i);
  }
});

test('exclusion predicate is bind variables, not an Oracle table', () => {
  const text = builder.buildPredicate(['TEST', 'DEMO']);
  assert.match(text, /:p_include_test_accounts/i);
  assert.match(text, /:p_excl_0/i);
  assert.match(text, /:p_excl_1/i);
  assert.match(text, /a\.accountname/i);
  assert.match(text, /acctcontacts/i);
  assert.match(text, /firstname/i);
  assert.doesNotMatch(text, /account_exclusion_rules/i);
  const marked = builder.apply('\nFROM accounts a\nWHERE a.id = 1\n    ) ranked\nORDER BY 1');
  assert.match(marked, /\/\*__ACCOUNT_EXCLUSION__\*\//);
  const once = builder.expand(marked, ['TEST']);
  const twice = builder.expand(once, ['TEST']);
  assert.equal(once, twice);
  assert.match(once, /:p_excl_0/i);
  const empty = builder.expand(builder.apply('FROM accounts a WHERE 1=1'), []);
  assert.match(empty, /OR 1 = 1/i);
  const grouped = builder.expand(builder.apply('\nFROM accounts a\nWHERE a.providercode = :p_provider\nGROUP BY a.id\nORDER BY 1'), ['QA']);
  assert.ok(grouped.toLowerCase().indexOf(':p_excl_0') < grouped.toUpperCase().indexOf('GROUP BY'));
});

test('disabled exclusion rules are ignored', () => {
  const patterns = builder.normalizeContainsPatterns([
    ['TEST', 'CONTAINS', true],
    ['DEMO', 'CONTAINS', false],
    ['QA', 'CONTAINS', true]
  ]);
  assert.deepEqual(patterns, ['TEST', 'QA']);
  assert.equal(builder.isSupported('CONTAINS'), true);
  assert.equal(builder.isSupported('REGEX'), false);
});

test('account KPI SQL carries the exclusion marker', () => {
  for (const text of [
    sql.CountNewActiveLines, sql.CountCurrentActiveLines, sql.CountSuspendedAccounts,
    sql.ActivationTrend, sql.SelectNewActiveLines, sql.RegionAnalysis
  ]) {
    assert.match(text, /\/\*__ACCOUNT_EXCLUSION__\*\//);
  }
  assert.doesNotMatch(sql.FilterRegions, /\/\*__ACCOUNT_EXCLUSION__\*\//);
  assert.doesNotMatch(sql.FilterProducts, /\/\*__ACCOUNT_EXCLUSION__\*\//);
});

test('status labels stay centralized', () => {
  assert.equal(map(StatusCodes.PendingClose), 'PendingClose');
  assert.equal(getDisplayLabel('C'), 'Pending to Close');
  assert.equal(getDisplayLabel('T'), 'Permanently Closed');
  assert.equal(getDisplayLabel('x'), 'Unknown');
  assert.equal(getDisplayLabel(null), 'Unknown');
  const codes = new Set(getAllMappings().map((m) => m.code));
  assert.equal(codes.has('N'), true);
  assert.equal(codes.has('A'), true);
  assert.equal(codes.has('C'), true);
});

test('provider filter accepts ICENP and IRISWV only', () => {
  assert.equal(normalizeFilter({}, config).providerCode, 'ICENP');
  assert.equal(normalizeFilter({ providerCode: 'iriswv' }, config).providerCode, 'IRISWV');
  assert.equal(normalizeFilter({ providerCode: 'NOPE' }, config).providerCode, 'ICENP');
  assert.equal(resolveProvider(config, 'IRISWV'), 'IRISWV');
  assert.equal(resolveProvider(config, null), 'ICENP');
  assert.equal(providerDisplayName('IRISWV'), 'Iristel Wireless');
  assert.equal(providerDisplayName('icenp'), 'Ice Wireless');
  const filter = normalizeFilter({ includeTestAccounts: false }, config);
  assert.equal(filter.includeTestAccounts, false);
  assert.equal(normalizeFilter({ includeTestAccounts: true }, config).includeTestAccounts, true);
});

test('dashboard math: net growth, churn, and the previous period', async () => {
  const calls = { pending: 0, cancel: 0, permanent: 0, activated: 0, trend: 0 };
  const filter = normalizeFilter({ fromDate: '2026-01-01', toDate: '2026-01-28', page: 1, pageSize: 50 }, config);
  const repo = fakeRepo({
    countNewActive: async () => 100,
    countCurrentActive: async () => 500,
    countOpeningActive: async () => 200,
    countSuspended: async () => 10,
    countPending: async () => { calls.pending += 1; return 15; },
    countCancellation: async () => { calls.cancel += 1; return 20; },
    countPermanent: async () => { calls.permanent += 1; return 5; },
    countActivated: async () => { calls.activated += 1; return 0; }
  });
  const { kpis, charts } = await getDashboard(repo, { countExcluded: async () => 38 }, filter);
  assert.equal(kpis.newActiveLines, 100);
  assert.equal(kpis.currentActiveLines, 500);
  assert.equal(kpis.pendingCancellationEvents, 15);
  assert.equal(kpis.cancellationEvents, 20);
  assert.equal(kpis.permanentClosedEvents, 5);
  assert.equal(kpis.netGrowth, 80);
  assert.equal(kpis.churnRate, 10);
  assert.equal(charts.churnRateTrend.length, 0);
  assert.equal(kpis.newActiveTrend.direction, 'flat');
  assert.equal(kpis.newActiveTrend.percentChange, 0);
  assert.equal(kpis.newActiveTrend.previousValue, 100);
  assert.equal(kpis.newActiveTrend.previousFromDate, '2025-12-04');
  assert.equal(kpis.newActiveTrend.previousToDate, '2025-12-31');
  assert.equal(calls.pending, 2);
  assert.equal(calls.cancel, 2);
  assert.equal(calls.permanent, 2);
  assert.equal(calls.activated, 0);
  assert.equal(calls.trend, 0);
});

test('dashboard percent change uses the previous window', async () => {
  const filter = normalizeFilter({ fromDate: '2026-01-15', toDate: '2026-01-28' }, config);
  const repo = fakeRepo({
    countNewActive: async (f) => (f.fromDate === '2026-01-15' ? 1428 : 1317)
  });
  const { kpis } = await getDashboard(repo, { countExcluded: async () => 0 }, filter);
  assert.equal(kpis.newActiveLines, 1428);
  assert.equal(kpis.newActiveTrend.previousValue, 1317);
  assert.equal(kpis.newActiveTrend.direction, 'up');
  assert.equal(kpis.newActiveTrend.percentChange, 8.4);
  assert.equal(kpis.newActiveTrend.previousFromDate, '2026-01-01');
  assert.equal(kpis.newActiveTrend.previousToDate, '2026-01-14');
});

test('weekly churn uses cancellations divided by opening active', async () => {
  const filter = normalizeFilter({ fromDate: '2026-01-01', toDate: '2026-01-28' }, config);
  const repo = fakeRepo({
    countOpeningActive: async () => 200,
    countCancellation: async () => 10,
    countPermanent: async () => 10,
    completedCancellationsTrend: async () => [
      { periodStart: '2026-01-05', periodLabel: 'W/C Jan 05', value: 4 },
      { periodStart: '2026-01-12', periodLabel: 'W/C Jan 12', value: 6 }
    ]
  });
  const { kpis, charts } = await getDashboard(repo, { countExcluded: async () => 0 }, filter);
  assert.equal(kpis.churnRate, 5);
  assert.equal(charts.churnRateTrend.length, 2);
  assert.equal(charts.churnRateTrend[0].value, 2);
  assert.equal(charts.churnRateTrend[1].value, 3);
  assert.deepEqual(kpis.churnTrend.sparkline, [2, 3]);
});

function fakeRepo(overrides) {
  const empty = async () => [];
  const zero = async () => 0;
  const base = {
    countNewActive: zero,
    countCurrentActive: zero,
    countOpeningActive: zero,
    countSuspended: zero,
    countPending: zero,
    countCancellation: zero,
    countPermanent: zero,
    activationTrend: empty,
    completedCancellationsTrend: empty,
    pendingTrend: empty,
    suspendedTrend: empty,
    statusDistribution: empty,
    regionAnalysis: empty,
    productAnalysis: empty,
    cancellationByReason: empty
  };
  return { ...base, ...overrides };
}
