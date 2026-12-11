'use strict';

function resolveDateField(metricKey) {
  const key = String(metricKey || '').trim().toLowerCase();
  switch (key) {
    case 'new-active-lines':
    case 'new active lines':
    case 'activations':
      return 'ACCOUNTS.REGISTRATIONDATE';
    case 'current-active-lines':
    case 'current active lines':
    case 'snapshot':
      return 'Snapshot';
    case 'activated-during-period':
    case 'activated during selected period':
      return 'ACCOUNTS.ACTIVATIONDATE';
    case 'suspended':
    case 'suspended-events':
    case 'suspended events':
    case 'pending-cancellation':
    case 'pending cancellation':
    case 'accounts pending cancellation during period':
    case 'cancellation':
    case 'cancellation-events':
    case 'cancellation events':
    case 'permanent-closed':
    case 'permanently-closed':
    case 'permanent closed':
    case 'status-events':
    case 'status-event':
    case 'active-status-events':
    case 'old':
    case 'archived':
      return 'ACCTSTATUS.FROMDATE';
    case 'status-end':
    case 'status-end-date':
      return 'ACCTSTATUS.TODATE';
    default: {
      const error = new RangeError(`Unknown metric key for date field resolution: ${metricKey}`);
      error.code = 'UNKNOWN_METRIC';
      throw error;
    }
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function periodLabel(iso) {
  const [, m, d] = iso.split('-');
  return `W/C ${MONTHS[Number(m) - 1]} ${d}`;
}

function weekStart(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

module.exports = { resolveDateField, periodLabel, weekStart };
