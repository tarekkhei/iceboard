'use strict';

const StatusCodes = {
  New: 'N',
  Active: 'A',
  Suspended: 'S',
  PendingClose: 'C',
  PermanentClosed: 'T',
  Old: 'O',
  Archived: 'R'
};

const ByCode = {
  n: 'New',
  a: 'Active',
  s: 'Suspended',
  c: 'PendingClose',
  t: 'PermanentClosed',
  o: 'Old',
  r: 'Archived'
};

const Labels = {
  New: 'New',
  Active: 'Active',
  Suspended: 'Suspended',
  PendingClose: 'Pending to Close',
  PermanentClosed: 'Permanently Closed',
  Old: 'Old',
  Archived: 'Archived',
  Unknown: 'Unknown'
};

function map(statusCode) {
  if (statusCode == null || !String(statusCode).trim()) return 'Unknown';
  return ByCode[String(statusCode).trim().toLowerCase()] || 'Unknown';
}

function getDisplayLabel(statusCode) {
  return Labels[map(statusCode)] || 'Unknown';
}

function getAllMappings() {
  return Object.entries({
    [StatusCodes.New]: 'New',
    [StatusCodes.Active]: 'Active',
    [StatusCodes.Suspended]: 'Suspended',
    [StatusCodes.PendingClose]: 'PendingClose',
    [StatusCodes.PermanentClosed]: 'PermanentClosed',
    [StatusCodes.Old]: 'Old',
    [StatusCodes.Archived]: 'Archived'
  }).map(([code, name]) => ({ code, label: Labels[name], enumName: name }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function resolveEventKey(eventKey) {
  switch (String(eventKey || '').trim().toLowerCase()) {
    case 'active': return StatusCodes.Active;
    case 'suspended': return StatusCodes.Suspended;
    case 'pending-cancellation': return StatusCodes.PendingClose;
    case 'cancellation': return StatusCodes.PermanentClosed;
    case 'permanently-closed': return StatusCodes.PermanentClosed;
    case 'old': return StatusCodes.Old;
    case 'archived': return StatusCodes.Archived;
    default: {
      const error = new Error(`Unknown status event key: ${eventKey}`);
      error.code = 'UNKNOWN_EVENT';
      throw error;
    }
  }
}

const EVENT_PAGES = [
  ['active', 'status-active', 'Active Status Events'],
  ['suspended', 'status-suspended', 'Suspended Events'],
  ['pending-cancellation', 'status-pending-cancellation', 'Pending Cancellation'],
  ['cancellation', 'status-cancellation', 'Cancellation Events'],
  ['permanently-closed', 'status-permanently-closed', 'Permanent Closed'],
  ['old', 'status-old', 'Old Status Events'],
  ['archived', 'status-archived', 'Archived Status Events']
];

module.exports = {
  StatusCodes,
  map,
  getDisplayLabel,
  getAllMappings,
  resolveEventKey,
  EVENT_PAGES
};
