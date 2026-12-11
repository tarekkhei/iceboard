'use strict';

const sql = require('../oracle/sql');
const { expand } = require('../oracle/exclusion-builder');
const { StatusCodes, getDisplayLabel } = require('../status');
const { periodLabel } = require('../metrics');

let oracledb;

function driver() {
  if (!oracledb) oracledb = require('oracledb');
  return oracledb;
}

function createOracleRepository(config, getPatterns) {
  let poolPromise;

  async function pool() {
    if (!config.oracleUser || !config.oraclePassword || !config.oracleConnectString) {
      const error = new Error('Oracle is not configured. Set ORACLE_USER, ORACLE_PASSWORD, and ORACLE_CONNECT_STRING (host:port/service).');
      error.code = 'ORACLE_CONFIG';
      throw error;
    }
    if (!poolPromise) {
      const db = driver();
      db.outFormat = db.OUT_FORMAT_OBJECT;
      poolPromise = db.createPool({
        user: config.oracleUser,
        password: config.oraclePassword,
        connectString: config.oracleConnectString,
        poolMin: 0,
        poolMax: 4,
        poolIncrement: 1
      });
    }
    return poolPromise;
  }

  function bindsFor(text, filter, extra = {}) {
    const patterns = getPatterns() || [];
    const expanded = expand(text, patterns);
    const binds = {};
    const add = (name, value) => {
      if (new RegExp(`:${name}(?![A-Za-z0-9_])`, 'i').test(expanded)) binds[name] = value;
    };
    add('p_provider', filter.providerCode);
    add('p_from', filter.fromDate ? new Date(`${filter.fromDate}T00:00:00Z`) : null);
    add('p_to', filter.toDate ? new Date(`${filter.toDate}T00:00:00Z`) : null);
    add('p_to_exclusive', filter.toExclusive ? new Date(`${filter.toExclusive}T00:00:00Z`) : null);
    add('p_region', filter.region);
    add('p_product', filter.product);
    add('p_exclude_product', sql.ExcludedProductCode);
    add('p_service_type', filter.serviceType);
    add('p_search', filter.search);
    add('p_include_test_accounts', filter.includeTestAccounts ? 1 : 0);
    add('p_status', extra.status ?? filter.status ?? null);
    add('p_active_status', extra.activeStatus || StatusCodes.Active);
    add('p_offset', extra.offset || 0);
    add('p_page_size', extra.pageSize || filter.pageSize || 50);
    patterns.forEach((pattern, i) => add(`p_excl_${i}`, pattern));
    return { expanded, binds };
  }

  async function query(text, filter, extra) {
    const { expanded, binds } = bindsFor(text, filter, extra);
    const db = driver();
    const p = await pool();
    const conn = await p.getConnection();
    try {
      const result = await conn.execute(expanded, binds, {
        outFormat: db.OUT_FORMAT_OBJECT,
        callTimeout: (config.commandTimeoutSeconds || 120) * 1000
      });
      return (result.rows || []).map((row) => {
        const out = {};
        for (const [key, value] of Object.entries(row)) out[key.toLowerCase()] = value;
        return out;
      });
    } finally {
      await conn.close();
    }
  }

  async function count(text, filter, extra) {
    const rows = await query(text, filter, extra);
    return Number(rows[0]?.cnt || 0);
  }

  function fmtDate(value) {
    if (!value) return '';
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value).slice(0, 10);
    return dt.toISOString().slice(0, 10);
  }

  function fmtStamp(value) {
    if (!value) return '';
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value);
    return dt.toISOString().slice(0, 16).replace('T', ' ');
  }

  function mapLine(row) {
    return {
      accountId: row.account_id,
      accountCode: row.account_code,
      accountName: row.account_name,
      statusCode: row.status_code,
      statusLabel: getDisplayLabel(row.status_code),
      registrationDate: fmtDate(row.registration_date),
      activationDate: fmtDate(row.activation_date),
      product: row.product,
      service: row.service_code,
      serviceType: row.service_type,
      quantity: row.quantity == null ? null : Number(row.quantity),
      customer: row.customer,
      region: row.region,
      email: row.email
    };
  }

  function mapEvent(row) {
    return {
      ...mapLine(row),
      statusFromDate: fmtStamp(row.status_from_date),
      statusEndDate: fmtStamp(row.status_end_date),
      reason: row.reason || ''
    };
  }

  function mapTrend(rows) {
    return rows.map((row) => ({
      periodStart: fmtDate(row.period_start),
      periodLabel: periodLabel(fmtDate(row.period_start)),
      value: Number(row.value || 0)
    }));
  }

  function mapBreak(rows) {
    return rows.map((row) => ({ label: row.label == null ? 'Unknown' : String(row.label), value: Number(row.value || 0) }));
  }

  async function paged(countSql, selectSql, filter, mapRow, extra) {
    const total = await count(countSql, filter, extra);
    const offset = (filter.page - 1) * filter.pageSize;
    const rows = await query(selectSql, filter, { ...extra, offset, pageSize: filter.pageSize });
    return { items: rows.map(mapRow), totalCount: total, page: filter.page, pageSize: filter.pageSize };
  }

  return {
    async ping() {
      await query('SELECT 1 AS CNT FROM dual', { providerCode: 'ICENP', page: 1, pageSize: 1 });
      return { ok: true, mode: 'oracle' };
    },
    countNewActive: (filter) => count(sql.CountNewActiveLines, filter),
    countCurrentActive: (filter) => count(sql.CountCurrentActiveLines, filter),
    countOpeningActive: (filter) => count(sql.CountOpeningActiveLines, filter),
    countSuspended: (filter) => count(sql.CountSuspendedAccounts, filter, { status: StatusCodes.Suspended }),
    countPending: (filter) => count(sql.CountPendingCancellationAccounts, filter, { status: StatusCodes.PendingClose }),
    countCancellation: (filter) => count(sql.CountCancellationAccounts, filter, { status: StatusCodes.PermanentClosed }),
    countPermanent: (filter) => count(sql.CountPermanentClosedAccounts, filter, { status: StatusCodes.PermanentClosed }),
    async countExcluded(filter) {
      const { buildExcludedAccountsCountSql } = require('../oracle/exclusion-builder');
      const text = buildExcludedAccountsCountSql(getPatterns() || []);
      if (text.includes('FROM dual')) return 0;
      return count(text, filter);
    },
    activationTrend: async (filter) => mapTrend(await query(sql.ActivationTrend, filter)),
    completedCancellationsTrend: async (filter) => mapTrend(await query(sql.CompletedCancellationsTrend, filter, { status: StatusCodes.PermanentClosed })),
    pendingTrend: async (filter) => mapTrend(await query(sql.NewPendingCancellationsTrend, filter, { status: StatusCodes.PendingClose })),
    suspendedTrend: async (filter) => mapTrend(await query(sql.SuspendedEventsTrend, filter, { status: StatusCodes.Suspended })),
    cancellationTrend: async (filter) => mapTrend(await query(sql.CancellationTrend, filter, { status: StatusCodes.PermanentClosed })),
    statusDistribution: async (filter) => mapBreak(await query(sql.StatusDistribution, filter)),
    regionAnalysis: async (filter) => mapBreak(await query(sql.RegionAnalysis, filter)),
    productAnalysis: async (filter) => mapBreak(await query(sql.ProductAnalysis, filter)),
    cancellationByReason: async (filter) => mapBreak(await query(sql.CancellationByReason, filter, { status: StatusCodes.PermanentClosed })),
    async filterOptions(filter) {
      const regions = await query(sql.FilterRegions, filter);
      const products = await query(sql.FilterProducts, filter);
      const types = await query(sql.FilterServiceTypes, filter);
      return {
        regions: regions.map((r) => r.value).filter(Boolean),
        products: products.map((r) => r.value).filter(Boolean),
        serviceTypes: types.map((r) => r.value).filter(Boolean),
        statuses: require('../status').getAllMappings()
      };
    },
    newActiveLines: (filter) => paged(sql.CountNewActiveLines, sql.SelectNewActiveLines, filter, mapLine),
    currentActiveLines: (filter) => paged(sql.CountCurrentActiveLines, sql.SelectCurrentActiveLines, filter, mapLine),
    activatedDuringPeriod: (filter) => paged(sql.CountActivatedDuringPeriod, sql.SelectActivatedDuringPeriod, filter, mapLine),
    statusEvents(eventKey, filter) {
      if (eventKey === 'pending-cancellation') return paged(sql.CountPendingCancellationAccounts, sql.SelectPendingCancellationAccounts, filter, mapEvent, { status: StatusCodes.PendingClose });
      if (eventKey === 'cancellation') return paged(sql.CountCancellationAccounts, sql.SelectCancellationAccounts, filter, mapEvent, { status: StatusCodes.PermanentClosed });
      if (eventKey === 'permanently-closed') return paged(sql.CountPermanentClosedAccounts, sql.SelectPermanentClosedAccounts, filter, mapEvent, { status: StatusCodes.PermanentClosed });
      if (eventKey === 'suspended') return paged(sql.CountSuspendedAccounts, sql.SelectSuspendedAccounts, filter, mapEvent, { status: StatusCodes.Suspended });
      const status = eventKey === 'active' ? StatusCodes.Active : eventKey === 'old' ? StatusCodes.Old : StatusCodes.Archived;
      return paged(sql.CountStatusEvents, sql.SelectStatusEvents, filter, mapEvent, { status });
    },
    statusHistory: (filter) => paged(sql.CountStatusHistory, sql.SelectStatusHistory, filter, mapEvent, { status: filter.status })
  };
}

module.exports = { createOracleRepository };
