'use strict';

const { previousPeriod } = require('./filters');

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function buildTrend(current, previous, sparkline, prevFrom, prevTo) {
  if (current == null && previous == null) {
    return { previousValue: null, percentChange: null, direction: 'na', sparkline: [], previousFromDate: null, previousToDate: null };
  }
  let percent = null;
  let direction = 'na';
  if (current != null && previous != null) {
    if (previous === 0 && current === 0) {
      percent = 0;
      direction = 'flat';
    } else if (previous === 0) {
      percent = null;
      direction = current > 0 ? 'up' : current < 0 ? 'down' : 'flat';
    } else {
      percent = round1((current - previous) / Math.abs(previous) * 100);
      direction = percent > 0 ? 'up' : percent < 0 ? 'down' : 'flat';
    }
  }
  return {
    previousValue: previous,
    percentChange: percent,
    direction,
    sparkline: sparkline || [],
    previousFromDate: prevFrom,
    previousToDate: prevTo
  };
}

function sparkFromPoints(points, numeric = (p) => Number(p.value)) {
  return [...(points || [])]
    .sort((a, b) => String(a.periodStart).localeCompare(String(b.periodStart)))
    .map(numeric)
    .slice(-8);
}

function buildNetTrend(activations, cancellations) {
  const map = new Map();
  for (const a of activations || []) {
    const cur = map.get(a.periodStart) || { act: 0, cancel: 0, label: a.periodLabel };
    cur.act = a.value;
    cur.label = a.periodLabel || cur.label;
    map.set(a.periodStart, cur);
  }
  for (const c of cancellations || []) {
    const cur = map.get(c.periodStart) || { act: 0, cancel: 0, label: c.periodLabel };
    cur.cancel = c.value;
    if (!cur.label) cur.label = c.periodLabel;
    map.set(c.periodStart, cur);
  }
  return [...map.entries()]
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    .map(([periodStart, v]) => ({
      periodStart,
      periodLabel: v.label || `W/C ${periodStart}`,
      value: v.act - v.cancel
    }));
}

function buildChurnRateTrend(cancellations, openingActive) {
  if (openingActive <= 0) return [];
  return [...(cancellations || [])]
    .sort((a, b) => String(a.periodStart).localeCompare(String(b.periodStart)))
    .map((p) => ({
      periodStart: p.periodStart,
      periodLabel: p.periodLabel,
      value: round2(p.value * 100 / openingActive)
    }));
}

async function safeChart(name, work, logger) {
  try {
    return await work();
  } catch (err) {
    if (logger) logger.warn(`Dashboard chart/query ${name} failed; continuing with empty data.`, err.message);
    return [];
  }
}

async function loadSnapshot(repo, filter) {
  const newActive = await repo.countNewActive(filter);
  const currentActive = await repo.countCurrentActive(filter);
  const suspended = await repo.countSuspended(filter);
  const pending = await repo.countPending(filter);
  const cancellations = await repo.countCancellation(filter);
  const permanent = await repo.countPermanent(filter);
  const opening = await repo.countOpeningActive(filter);
  const netGrowth = newActive - cancellations;
  let churn = null;
  let churnReason = null;
  if (opening <= 0) churnReason = 'Opening active lines could not be derived for the selected period.';
  else churn = round2(cancellations * 100 / opening);
  return { newActive, currentActive, suspended, pending, cancellations, permanent, netGrowth, opening, churn, churnReason };
}

async function getDashboard(repo, exclusions, filter, logger) {
  const previousFilter = previousPeriod(filter);
  const current = await loadSnapshot(repo, filter);
  const previous = await loadSnapshot(repo, previousFilter);
  const activationsTrend = await safeChart('ActivationTrend', () => repo.activationTrend(filter), logger);
  const cancellationsTrend = await safeChart('CompletedCancellationsTrend', () => repo.completedCancellationsTrend(filter), logger);
  const pendingTrend = await safeChart('PendingCancellationsTrend', () => repo.pendingTrend(filter), logger);
  const suspendedTrend = await safeChart('SuspendedEventsTrend', () => repo.suspendedTrend(filter), logger);
  const netTrend = buildNetTrend(activationsTrend, cancellationsTrend);
  const churnRateTrend = buildChurnRateTrend(cancellationsTrend, current.opening);
  try {
    if (!filter.includeTestAccounts && exclusions) await exclusions.countExcluded(filter);
  } catch (err) {
    if (logger) logger.warn('Could not log exclusion impact.', err.message);
  }
  const status = await safeChart('StatusDistribution', () => repo.statusDistribution(filter), logger);
  const region = await safeChart('RegionAnalysis', () => repo.regionAnalysis(filter), logger);
  const product = await safeChart('ProductAnalysis', () => repo.productAnalysis(filter), logger);
  const reasons = await safeChart('CancellationByReason', () => repo.cancellationByReason(filter), logger);
  const prevFrom = previousFilter.fromDate;
  const prevTo = previousFilter.toDate;
  const kpis = {
    newActiveLines: current.newActive,
    currentActiveLines: current.currentActive,
    suspendedEvents: current.suspended,
    pendingCancellationEvents: current.pending,
    cancellationEvents: current.cancellations,
    permanentClosedEvents: current.permanent,
    netGrowth: current.netGrowth,
    churnRate: current.churn,
    churnUnavailableReason: current.churnReason,
    fromDate: filter.fromDate,
    toDate: filter.toDate,
    newActiveTrend: buildTrend(current.newActive, previous.newActive, sparkFromPoints(activationsTrend), prevFrom, prevTo),
    currentActiveTrend: buildTrend(current.currentActive, previous.currentActive, [], prevFrom, prevTo),
    suspendedTrend: buildTrend(current.suspended, previous.suspended, sparkFromPoints(suspendedTrend), prevFrom, prevTo),
    pendingCancellationTrend: buildTrend(current.pending, previous.pending, sparkFromPoints(pendingTrend), prevFrom, prevTo),
    cancellationTrend: buildTrend(current.cancellations, previous.cancellations, sparkFromPoints(cancellationsTrend), prevFrom, prevTo),
    permanentClosedTrend: buildTrend(current.permanent, previous.permanent, sparkFromPoints(cancellationsTrend), prevFrom, prevTo),
    netGrowthTrend: buildTrend(current.netGrowth, previous.netGrowth, sparkFromPoints(netTrend), prevFrom, prevTo),
    churnTrend: buildTrend(current.churn, previous.churn, sparkFromPoints(churnRateTrend, (p) => p.value), prevFrom, prevTo)
  };
  return {
    kpis,
    charts: {
      activationsTrend,
      cancellationsTrend,
      suspendedTrend,
      netGrowthTrend: netTrend,
      churnRateTrend,
      statusDistribution: status,
      regionAnalysis: region,
      productAnalysis: product,
      cancellationReasons: reasons
    }
  };
}

async function getAnalysisTrends(repo, filter) {
  const activations = await repo.activationTrend(filter);
  const cancellations = await repo.cancellationTrend(filter);
  const keys = new Set([
    ...activations.map((a) => a.periodStart),
    ...cancellations.map((c) => c.periodStart)
  ]);
  const net = [...keys].sort().map((p) => {
    const a = activations.find((x) => x.periodStart === p)?.value || 0;
    const c = cancellations.find((x) => x.periodStart === p)?.value || 0;
    const label = activations.find((x) => x.periodStart === p)?.periodLabel
      || cancellations.find((x) => x.periodStart === p)?.periodLabel;
    return { periodStart: p, periodLabel: label, value: a - c };
  });
  return { activations, cancellations, net };
}

module.exports = {
  buildTrend,
  buildNetTrend,
  buildChurnRateTrend,
  getDashboard,
  getAnalysisTrends
};
