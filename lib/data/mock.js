'use strict';

const { getDisplayLabel, StatusCodes } = require('../status');
const { weekStart, periodLabel } = require('../metrics');

const REASONS = ['Customer request', 'Non-payment', 'Port out', 'Fraud', 'Coverage'];

function isoShift(days) {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function contactName(c) {
  return [c.first, c.middle, c.last].filter(Boolean).join(' ');
}

function buildAccounts() {
  const providers = ['ICENP', 'IRISWV'];
  const regions = ['ON', 'QC', 'AB', 'BC', 'MB'];
  const products = [
    ['TALK100', 'Wireless Talk 100'],
    ['DATA5', 'Data 5GB'],
    ['UNLIM', 'Unlimited Canada'],
    ['BIZ20', 'Business 20']
  ];
  const services = ['VOICE', 'DATA', 'SMS'];
  const people = [
    ['Ava', 'Chen'], ['Noah', 'Singh'], ['Mia', 'Roy'], ['Leo', 'Nguyen'],
    ['Emma', 'Clark'], ['Owen', 'Patel'], ['Zoe', 'Martin'], ['Eli', 'Brown']
  ];
  const accounts = [];
  let id = 100;
  for (let i = 0; i < 28; i += 1) {
    const provider = providers[i % 2];
    const [productCode, productName] = products[i % products.length];
    const person = people[i % people.length];
    const region = regions[i % regions.length];
    const registered = isoShift(-((i * 3) % 40));
    const activated = isoShift(-((i * 3) % 40) + 1);
    const own = i % 11 === 0 ? 'S' : i % 13 === 0 ? 'C' : i % 17 === 0 ? 'T' : 'A';
    const name = `${person[0]} ${person[1]} Wireless`;
    accounts.push({
      id: id++,
      provider,
      code: `${provider}-${1000 + i}`,
      name,
      ownStatus: own,
      registrationDate: registered,
      activationDate: activated,
      productCode,
      productName,
      serviceCode: `SVC-${1000 + i}`,
      serviceType: services[i % services.length],
      quantity: 1,
      contact: { first: person[0], middle: '', last: person[1], email: `${person[0].toLowerCase()}.${person[1].toLowerCase()}@example.com`, state: region },
      events: [
        { status: 'A', from: activated, to: own === 'A' ? null : isoShift(-((i % 10) + 1)), reason: null },
        ...(i % 4 === 0 ? [{ status: 'S', from: isoShift(-(i % 20) - 1), to: isoShift(-(i % 10)), reason: 'Non-payment' }] : []),
        ...(i % 5 === 0 ? [{ status: 'C', from: isoShift(-(i % 18) - 2), to: null, reason: 'Customer request' }] : []),
        ...(i % 6 === 0 ? [{ status: 'T', from: isoShift(-(i % 16) - 1), to: null, reason: REASONS[i % REASONS.length] }] : [])
      ]
    });
  }
  accounts.push({
    id: id++, provider: 'ICENP', code: 'ICENP-TEST-1', name: 'TEST Lab Line', ownStatus: 'A',
    registrationDate: isoShift(-3), activationDate: isoShift(-2),
    productCode: 'TALK100', productName: 'Wireless Talk 100', serviceCode: 'SVC-TEST', serviceType: 'VOICE', quantity: 1,
    contact: { first: 'Test', middle: '', last: 'User', email: 'test.user@example.com', state: 'ON' },
    events: [{ status: 'A', from: isoShift(-2), to: null, reason: null }]
  });
  accounts.push({
    id: id++, provider: 'IRISWV', code: 'IRISWV-DEMO', name: 'DEMO Showcase', ownStatus: 'A',
    registrationDate: isoShift(-4), activationDate: isoShift(-4),
    productCode: 'DATA5', productName: 'Data 5GB', serviceCode: 'SVC-DEMO', serviceType: 'DATA', quantity: 2,
    contact: { first: 'Dharmesh', middle: '', last: 'Demo', email: 'demo@example.com', state: 'QC' },
    events: [{ status: 'A', from: isoShift(-4), to: null, reason: null }, { status: 'T', from: isoShift(-6), to: null, reason: 'Port out' }]
  });
  accounts.push({
    id: id++, provider: 'ICENP', code: 'ICENP-MASTER-1', name: 'Master Catalog', ownStatus: 'A',
    registrationDate: isoShift(-2), activationDate: isoShift(-1),
    productCode: 'ICENP_MASTER', productName: 'ICENP Master', serviceCode: 'SVC-M', serviceType: 'VOICE', quantity: 1,
    contact: { first: 'Master', middle: '', last: 'Account', email: 'master@example.com', state: 'ON' },
    events: [{ status: 'A', from: isoShift(-1), to: null, reason: null }]
  });
  return accounts;
}

function matchesExclusion(account, patterns) {
  if (!patterns.length) return false;
  const name = account.name.toUpperCase();
  const code = account.code.toUpperCase();
  const contact = contactName(account.contact).toUpperCase();
  return patterns.some((p) => {
    const needle = p.toUpperCase();
    return name.includes(needle) || code.includes(needle) || contact.includes(needle);
  });
}

function passesCommon(account, filter, patterns) {
  if (account.provider !== filter.providerCode) return false;
  if (account.productCode === 'ICENP_MASTER') return false;
  if (!filter.includeTestAccounts && matchesExclusion(account, patterns)) return false;
  if (filter.region && account.contact.state.toUpperCase() !== filter.region.toUpperCase()) return false;
  if (filter.product && account.productCode !== filter.product) return false;
  if (filter.serviceType && account.serviceType !== filter.serviceType) return false;
  if (filter.search) {
    const q = filter.search.toUpperCase();
    const blob = [account.code, account.name, account.serviceCode, account.productCode, account.productName, contactName(account.contact)].join(' ').toUpperCase();
    if (!blob.includes(q)) return false;
  }
  return true;
}

function inRange(iso, from, toExclusive, inclusiveEnd) {
  if (!iso) return false;
  if (from && iso < from) return false;
  if (inclusiveEnd) return !filterTo(iso, inclusiveEnd);
  return !toExclusive || iso < toExclusive;
}

function filterTo(iso, to) {
  return to && iso > to;
}

function entered(account, status, filter) {
  return account.events.some((event) => event.status === status && event.from >= filter.fromDate && event.from < filter.toExclusive);
}

function page(items, filter) {
  const start = (filter.page - 1) * filter.pageSize;
  return { items: items.slice(start, start + filter.pageSize), totalCount: items.length, page: filter.page, pageSize: filter.pageSize };
}

function weekly(rows, dateOf) {
  const map = new Map();
  for (const row of rows) {
    const start = weekStart(dateOf(row));
    map.set(start, (map.get(start) || 0) + 1);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([periodStart, value]) => ({
    periodStart,
    periodLabel: periodLabel(periodStart),
    value
  }));
}

function createMockRepository(getPatterns) {
  const accounts = buildAccounts();
  const patterns = () => getPatterns() || [];

  function eligible(filter) {
    return accounts.filter((account) => passesCommon(account, filter, patterns()));
  }

  function newActive(filter) {
    return eligible(filter).filter((a) => a.registrationDate >= filter.fromDate && a.registrationDate < filter.toExclusive);
  }

  function currentActive(filter) {
    return eligible(filter).filter((a) => a.activationDate && a.ownStatus === StatusCodes.Active);
  }

  function openingActive(filter) {
    return eligible(filter).filter((a) => a.activationDate && a.events.some((event) =>
      event.status === StatusCodes.Active && event.from <= filter.fromDate && (event.to == null || event.to >= filter.fromDate)));
  }

  function enteredStatus(filter, status) {
    return eligible(filter).filter((a) => entered(a, status, filter));
  }

  function line(account) {
    return {
      accountId: account.id,
      accountCode: account.code,
      accountName: account.name,
      statusCode: account.ownStatus,
      statusLabel: getDisplayLabel(account.ownStatus),
      registrationDate: account.registrationDate,
      activationDate: account.activationDate,
      product: account.productName,
      service: account.serviceCode,
      serviceType: account.serviceType,
      quantity: account.quantity,
      customer: contactName(account.contact),
      region: account.contact.state,
      email: account.contact.email
    };
  }

  function eventRows(filter, status, { inclusive = false } = {}) {
    const rows = [];
    for (const account of eligible(filter)) {
      for (const event of account.events) {
        if (status && event.status !== status) continue;
        if (filter.status && !status && event.status !== filter.status) continue;
        const ok = inclusive
          ? event.from >= filter.fromDate && event.from <= filter.toDate
          : event.from >= filter.fromDate && event.from < filter.toExclusive;
        if (!ok) continue;
        rows.push({
          accountId: account.id,
          accountCode: account.code,
          accountName: account.name,
          statusCode: event.status,
          statusLabel: getDisplayLabel(event.status),
          statusFromDate: `${event.from} 00:00`,
          statusEndDate: event.to ? `${event.to} 00:00` : '',
          reason: event.reason || '',
          product: account.productName,
          service: account.serviceCode,
          serviceType: account.serviceType,
          region: account.contact.state,
          customer: contactName(account.contact)
        });
      }
    }
    rows.sort((a, b) => String(b.statusFromDate).localeCompare(String(a.statusFromDate)));
    return rows;
  }

  return {
    async ping() { return { ok: true, mode: 'mock' }; },
    async countNewActive(filter) { return newActive(filter).length; },
    async countCurrentActive(filter) { return currentActive(filter).length; },
    async countOpeningActive(filter) { return openingActive(filter).length; },
    async countSuspended(filter) { return enteredStatus(filter, StatusCodes.Suspended).length; },
    async countPending(filter) { return enteredStatus(filter, StatusCodes.PendingClose).length; },
    async countCancellation(filter) { return enteredStatus(filter, StatusCodes.PermanentClosed).length; },
    async countPermanent(filter) { return enteredStatus(filter, StatusCodes.PermanentClosed).length; },
    async countExcluded(filter) {
      return accounts.filter((a) => a.provider === filter.providerCode && matchesExclusion(a, patterns())).length;
    },
    async activationTrend(filter) { return weekly(newActive(filter), (a) => a.registrationDate); },
    async completedCancellationsTrend(filter) { return weekly(enteredStatus(filter, StatusCodes.PermanentClosed), (a) => a.events.find((e) => e.status === 'T').from); },
    async pendingTrend(filter) { return weekly(enteredStatus(filter, StatusCodes.PendingClose), (a) => a.events.find((e) => e.status === 'C').from); },
    async suspendedTrend(filter) { return weekly(enteredStatus(filter, StatusCodes.Suspended), (a) => a.events.find((e) => e.status === 'S').from); },
    async cancellationTrend(filter) { return this.completedCancellationsTrend(filter); },
    async statusDistribution(filter) {
      const counts = new Map();
      for (const account of eligible(filter)) {
        for (const event of account.events) {
          if (event.from < filter.fromDate || event.from > filter.toDate) continue;
          counts.set(event.status, (counts.get(event.status) || 0) + 1);
        }
      }
      return [...counts.entries()].map(([label, value]) => ({ label: getDisplayLabel(label), value })).sort((a, b) => b.value - a.value);
    },
    async regionAnalysis(filter) {
      const counts = new Map();
      for (const account of newActive(filter)) {
        const label = account.contact.state || 'Unknown';
        counts.set(label, (counts.get(label) || 0) + 1);
      }
      return [...counts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    },
    async productAnalysis(filter) {
      const counts = new Map();
      for (const account of newActive(filter)) counts.set(account.productCode, (counts.get(account.productCode) || 0) + 1);
      return [...counts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    },
    async cancellationByReason(filter) {
      const counts = new Map();
      for (const account of enteredStatus(filter, StatusCodes.PermanentClosed)) {
        const reason = account.events.find((e) => e.status === 'T')?.reason || 'Unknown';
        counts.set(reason, (counts.get(reason) || 0) + 1);
      }
      return [...counts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    },
    async filterOptions(filter) {
      const rows = accounts.filter((a) => a.provider === filter.providerCode && a.productCode !== 'ICENP_MASTER');
      return {
        regions: [...new Set(rows.map((a) => a.contact.state))].sort(),
        products: [...new Set(rows.map((a) => a.productCode))].sort(),
        serviceTypes: [...new Set(rows.map((a) => a.serviceType))].sort(),
        statuses: require('../status').getAllMappings()
      };
    },
    async newActiveLines(filter) { return page(newActive(filter).map(line), filter); },
    async currentActiveLines(filter) { return page(currentActive(filter).map(line), filter); },
    async activatedDuringPeriod(filter) {
      const rows = eligible(filter).filter((a) => a.activationDate && a.activationDate >= filter.fromDate && a.activationDate < filter.toExclusive);
      return page(rows.map(line), filter);
    },
    async statusEvents(eventKey, filter) {
      const accountCentric = ['suspended', 'pending-cancellation', 'cancellation', 'permanently-closed'].includes(eventKey);
      if (accountCentric) {
        const status = eventKey === 'suspended' ? 'S' : eventKey === 'pending-cancellation' ? 'C' : 'T';
        const rows = enteredStatus(filter, status).map((account) => {
          const event = account.events.filter((e) => e.status === status).sort((a, b) => b.from.localeCompare(a.from))[0];
          return {
            ...line(account),
            statusCode: status,
            statusLabel: getDisplayLabel(status),
            statusFromDate: `${event.from} 00:00`,
            statusEndDate: event.to ? `${event.to} 00:00` : '',
            reason: event.reason || '',
            service: eventKey === 'suspended' ? account.serviceCode : String(1)
          };
        });
        return page(rows, filter);
      }
      const status = eventKey === 'active' ? 'A' : eventKey === 'old' ? 'O' : eventKey === 'archived' ? 'R' : null;
      return page(eventRows(filter, status, { inclusive: true }), filter);
    },
    async statusHistory(filter) {
      return page(eventRows(filter, null, { inclusive: true }), filter);
    }
  };
}

module.exports = { createMockRepository };
