'use strict';

const path = require('path');
const express = require('express');
const { filterFromQuery, filterQueryString, previousPeriod } = require('./filters');
const { providerDisplayName } = require('./config');
const { getAllMappings, getDisplayLabel, resolveEventKey, EVENT_PAGES, StatusCodes } = require('./status');
const { resolveDateField } = require('./metrics');
const { createExclusionStore } = require('./exclusions');
const { getDashboard, getAnalysisTrends } = require('./dashboard');
const { getDashboardKpiQueries } = require('./kpi-catalog');
const { createMockRepository } = require('./data/mock');
const { createOracleRepository } = require('./data/oracle');
const { sendCsv } = require('./csv');
const { createPortalClient } = require('./portal');
const { billingCsv } = require('./portal-marketplace');
const present = require('./portal-present');
const {
  COOKIE, EMBED_COOKIE, readCookies, extractToken, createRateLimiter,
  validatePortalToken, cookieOptions, stripMps, sessionFromCache, remember
} = require('./auth');

const VERSION = '2.0.0';

function createApp(config, hooks = {}) {
  const exclusions = createExclusionStore(config.exclusionPath);
  const patterns = () => exclusions.getActiveContainsPatterns();
  const repo = config.dataMode === 'oracle'
    ? createOracleRepository(config, patterns)
    : createMockRepository(patterns);
  const portal = createPortalClient(config, hooks.fetch || global.fetch);
  const limiter = createRateLimiter(config.authFailLimit, config.authFailWindowMs);
  const validate = hooks.validateToken || ((token) => validatePortalToken(token, config, hooks.fetch));
  const app = express();
  if (config.trustProxy === true || config.trustProxy === 'loopback' || typeof config.trustProxy === 'number') {
    app.set('trust proxy', config.trustProxy);
  } else {
    app.set('trust proxy', false);
  }
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use((req, res, next) => {
    req.cookies = readCookies(req);
    res.setHeader('Content-Security-Policy', `frame-ancestors ${config.frameAncestors}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    const origin = req.get('origin');
    if (origin && config.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, PATCH, PUT, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.get('/health', (req, res) => {
    res.json({ ok: true });
  });

  const publicRoot = path.join(__dirname, '..', 'public');
  app.use('/lib', express.static(path.join(publicRoot, 'lib')));
  app.use('/css', express.static(path.join(publicRoot, 'css')));
  app.use('/js', express.static(path.join(publicRoot, 'js')));
  app.use('/img', express.static(path.join(publicRoot, 'img')));

  app.use(async (req, res, next) => {
    try {
      const extracted = extractToken(req);
      if (!extracted.token) return unauthorized(req, res, config);
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      if (limiter.count(`fail:${ip}`) >= config.authFailLimit) {
        return tooMany(req, res);
      }
      let session = sessionFromCache(extracted.token);
      if (!session) {
        const result = await validate(extracted.token);
        if (!result.ok && result.reason === 'unavailable') {
          return fail(req, res, 503, 'The partner portal could not be reached. Try again shortly.');
        }
        if (!result.ok) {
          limiter.record(`fail:${ip}`);
          return unauthorized(req, res, config);
        }
        session = { email: result.email, isAdmin: !!result.isAdmin, staff: result.staff !== false, token: extracted.token };
        remember(extracted.token, session);
      }
      req.portal = session;
      const embedded = req.query.embed === '1' || req.cookies[EMBED_COOKIE] === '1';
      if (extracted.source !== 'cookie' || (embedded && req.cookies[EMBED_COOKIE] !== '1')) {
        const opts = cookieOptions(req, config);
        res.cookie(COOKIE, extracted.token, opts);
        if (embedded) {
          res.cookie(EMBED_COOKIE, '1', { ...opts, httpOnly: false });
        }
      }
      const acceptsHtml = !req.path.startsWith('/api/') && !req.path.startsWith('/diag/')
        && (req.get('accept') || '').includes('text/html');
      if (req.method === 'GET' && extracted.source === 'query' && acceptsHtml) {
        return res.redirect(302, stripMps(req.originalUrl));
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  function portalBacked(pathname) {
    return pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/portal/');
  }

  function runtimeStatus(dataMode, authMode) {
    const wirelessSample = dataMode === 'mock';
    const portalSample = authMode === 'mock';
    if (wirelessSample && !portalSample) return { kind: 'mixed', label: 'Live · Wireless sample' };
    if (!wirelessSample && portalSample) return { kind: 'mixed', label: 'Wireless live · Portal sample' };
    if (wirelessSample) return { kind: 'sample', label: 'Sample data' };
    return { kind: 'live', label: 'Live' };
  }

  function viewData(req, filter, extra = {}) {
    const embed = req.query.embed === '1' || req.cookies[EMBED_COOKIE] === '1';
    const qs = filterQueryString(filter || {}, { embed });
    const portalSource = portalBacked(req.path);
    const pageSample = portalSource ? config.authMode === 'mock' : config.dataMode === 'mock';
    const status = runtimeStatus(config.dataMode, config.authMode);
    return {
      version: VERSION,
      present,
      embed,
      isAdmin: !!req.portal.isAdmin,
      email: req.portal.email,
      providerName: providerDisplayName(filter?.providerCode),
      dataMode: config.dataMode,
      authMode: config.authMode,
      pageSample,
      runtimeStatus: status.kind,
      runtimeStatusLabel: status.label,
      filterAction: req.path === '/' ? '/dashboard' : req.path,
      filter,
      filterQuery: qs,
      baseUrl: config.baseUrl,
      ...extra
    };
  }

  async function optionsFor(filter) {
    try { return await repo.filterOptions(filter); }
    catch { return { regions: [], products: [], serviceTypes: [], statuses: getAllMappings() }; }
  }

  async function renderPage(req, res, view, filter, extra) {
    const options = extra.filterOptions || await optionsFor(filter);
    const model = viewData(req, filter, { ...extra, filterOptions: options, scripts: extra.scripts || '' });
    const html = await renderView(view, model);
    const page = await renderView('layout', { ...model, body: html });
    res.send(page);
  }

  function renderView(view, model) {
    return new Promise((resolve, reject) => {
      app.render(view, model, (err, html) => (err ? reject(err) : resolve(html)));
    });
  }

  app.get(['/', '/dashboard'], async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      const dash = await getDashboard(repo, { countExcluded: (f) => repo.countExcluded(f) }, filter, console);
      const queries = getDashboardKpiQueries(filter, patterns());
      await renderPage(req, res, 'dashboard', filter, {
        title: 'Dashboard',
        active: 'dashboard',
        breadcrumbs: [['Home', '/'], ['Dashboard', null]],
        kpis: dash.kpis,
        charts: dash.charts,
        queries
      });
    } catch (err) { next(err); }
  });

  app.get('/line-details/new-active', tablePage('New Active Lines', 'line-new-active', 'new-active'));
  app.get('/line-details/current-active', tablePage('Current Active Lines', 'line-current-active', 'current-active'));
  app.get('/line-details/activated-during-period', tablePage('Activated During Selected Period', 'line-activated-period', 'activated'));
  app.get('/line-details/new-active/export/csv', exportLines('new-active', false));
  app.get('/line-details/new-active/export/excel', exportLines('new-active', true));
  app.get('/line-details/current-active/export/csv', exportLines('current-active', false));
  app.get('/line-details/current-active/export/excel', exportLines('current-active', true));
  app.get('/line-details/activated-during-period/export/csv', exportLines('activated', false));
  app.get('/line-details/activated-during-period/export/excel', exportLines('activated', true));

  for (const [key, nav, title] of EVENT_PAGES) {
    app.get(`/status-events/${key}`, async (req, res, next) => {
      try {
        const filter = filterFromQuery(req.query, config);
        const data = await repo.statusEvents(key, filter);
        const accountCentric = ['suspended', 'pending-cancellation', 'cancellation', 'permanently-closed'].includes(key);
        await renderPage(req, res, 'table', filter, {
          title,
          active: nav,
          breadcrumbs: [['Home', '/'], ['Status Event Details', null], [title, null]],
          columns: eventColumns(),
          rows: data.items.map(eventCells),
          data,
          note: accountCentric
            ? `Unique accounts · event date: ${resolveDateField(key)} · COUNT(DISTINCT a.id)`
            : `Event date: ${resolveDateField('status-events')} · Status end: ${resolveDateField('status-end')}`,
          csv: `/status-events/${key}/export/csv`,
          excel: `/status-events/${key}/export/excel`
        });
      } catch (err) { next(err); }
    });
    app.get(`/status-events/${key}/export/csv`, exportEvents(key, false));
    app.get(`/status-events/${key}/export/excel`, exportEvents(key, true));
  }

  app.get('/analysis/region', breakdown('Region Analysis', 'analysis-region', (f) => repo.regionAnalysis(f), 'pie'));
  app.get(['/analysis/product', '/analysis/service'], breakdown('Product Analysis', 'analysis-product', (f) => repo.productAnalysis(f), 'pie'));
  app.get('/analysis/cancellation-reason', breakdown('Cancellation by Reason', 'analysis-cancellation-reason', (f) => repo.cancellationByReason(f), 'pie'));
  app.get('/analysis/activation-trends', trends('Activation Trends', 'analysis-activation-trends'));
  app.get('/analysis/cancellation-trends', trends('Cancellation Trends', 'analysis-cancellation-trends'));
  app.get('/analysis/net-growth', trends('Net Growth', 'analysis-net-growth'));
  app.get('/analysis/churn', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      const series = await getAnalysisTrends(repo, filter);
      await renderPage(req, res, 'trends', filter, {
        title: 'Churn Analysis',
        active: 'analysis-churn',
        breadcrumbs: [['Home', '/'], ['Analysis', null], ['Churn Analysis', null]],
        series: { ...series, net: [] },
        note: 'Churn Rate = Cancellation Events (unique T-status accounts, ACCTSTATUS.FROMDATE) ÷ Opening Active Lines.'
      });
    } catch (err) { next(err); }
  });

  app.get('/reports/account-details', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      const data = await repo.statusHistory(filter);
      await renderPage(req, res, 'table', filter, {
        title: 'Account Details', active: 'report-accounts',
        breadcrumbs: [['Home', '/'], ['Reports', null], ['Account Details', null]],
        columns: eventColumns(), rows: data.items.map(eventCells), data,
        note: 'Status history for the selected filters.',
        csv: '/reports/export/csv/status-history', excel: '/reports/export/excel/status-history'
      });
    } catch (err) { next(err); }
  });
  app.get('/reports/service-details', tablePage('Service Details', 'report-services', 'current-active', [['Home', '/'], ['Reports', null], ['Service Details', null]]));
  app.get('/reports/status-history', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      const data = await repo.statusHistory(filter);
      await renderPage(req, res, 'table', filter, {
        title: 'Status History', active: 'report-status-history',
        breadcrumbs: [['Home', '/'], ['Reports', null], ['Status History', null]],
        columns: eventColumns(), rows: data.items.map(eventCells), data,
        note: `Event date: ${resolveDateField('status-events')}`,
        csv: '/reports/export/csv/status-history', excel: '/reports/export/excel/status-history'
      });
    } catch (err) { next(err); }
  });
  app.get('/reports/export', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      await renderPage(req, res, 'export', filter, {
        title: 'Export Data', active: 'report-export',
        breadcrumbs: [['Home', '/'], ['Reports', null], ['Export Data', null]]
      });
    } catch (err) { next(err); }
  });
  app.get('/reports/export/csv/:reportKey', exportReport(false));
  app.get('/reports/export/excel/:reportKey', exportReport(true));

  app.get('/admin/database-status', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      let status;
      try {
        const ping = await repo.ping();
        status = {
          configured: config.dataMode === 'mock' || !!(config.oracleUser && config.oracleConnectString),
          reachable: true,
          checkedAtUtc: new Date().toISOString(),
          message: config.dataMode === 'mock'
            ? 'Mock data mode. Oracle was not contacted. The billing database is reached from this server over the work VPN.'
            : `Connected (${ping.mode}).`
        };
      } catch (err) {
        status = { configured: !!(config.oracleUser && config.oracleConnectString), reachable: false, checkedAtUtc: new Date().toISOString(), message: err.message };
      }
      await renderPage(req, res, 'admin-database', filter, {
        title: 'Database Status', active: 'admin-database',
        breadcrumbs: [['Home', '/'], ['Administration', null], ['Database Status', null]],
        status
      });
    } catch (err) { next(err); }
  });

  app.get('/admin/query-diagnostics', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      await renderPage(req, res, 'admin-diagnostics', filter, {
        title: 'Query Diagnostics', active: 'admin-diagnostics',
        breadcrumbs: [['Home', '/'], ['Administration', null], ['Query Diagnostics', null]],
        preview: exclusions.preview(filter.includeTestAccounts)
      });
    } catch (err) { next(err); }
  });

  app.get('/admin/status-mapping', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      await renderPage(req, res, 'admin-mapping', filter, {
        title: 'Status Mapping', active: 'admin-status-mapping',
        breadcrumbs: [['Home', '/'], ['Administration', null], ['Status Mapping', null]],
        mappings: getAllMappings()
      });
    } catch (err) { next(err); }
  });

  app.get('/admin/account-exclusions', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      const rules = await exclusions.search({ page: 1, pageSize: 200 });
      await renderPage(req, res, 'admin-exclusions', filter, {
        title: 'Account Exclusion Rules', active: 'admin-exclusions',
        breadcrumbs: [['Home', '/'], ['Administration', null], ['Account Exclusion Rules', null]],
        rules: rules.items
      });
    } catch (err) { next(err); }
  });
  app.post('/admin/account-exclusions', async (req, res, next) => {
    try {
      await exclusions.create(req.body || {});
      res.redirect(303, '/admin/account-exclusions');
    } catch (err) { next(err); }
  });
  app.post('/admin/account-exclusions/:id/toggle', async (req, res, next) => {
    try {
      const current = await exclusions.getById(req.params.id);
      if (current) await exclusions.setActive(current.id, !current.isActive);
      res.redirect(303, '/admin/account-exclusions');
    } catch (err) { next(err); }
  });
  app.post('/admin/account-exclusions/:id/delete', async (req, res, next) => {
    try {
      await exclusions.remove(req.params.id);
      res.redirect(303, '/admin/account-exclusions');
    } catch (err) { next(err); }
  });

  app.get('/admin/settings', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      await renderPage(req, res, 'admin-settings', filter, {
        title: 'Settings', active: 'admin-settings',
        breadcrumbs: [['Home', '/'], ['Administration', null], ['Settings', null]],
        settings: {
          applicationName: config.applicationName,
          dataMode: config.dataMode,
          authMode: config.authMode,
          pageSize: config.pageSize,
          commandTimeoutSeconds: config.commandTimeoutSeconds,
          providerCode: config.providerCode,
          providerCodes: config.providerCodes.join(', '),
          baseUrl: config.baseUrl || '(not set)',
          trustProxy: String(config.trustProxy),
          frameAncestors: config.frameAncestors,
          oracleConfigured: config.dataMode === 'mock' ? 'mock' : (config.oracleConnectString ? 'yes' : 'no'),
          auth0: 'Not enabled. The partner portal session is the only sign-in.'
        }
      });
    } catch (err) { next(err); }
  });

  app.get('/api/admin/account-exclusions', async (req, res, next) => {
    try {
      const isActive = req.query.isActive == null || req.query.isActive === '' ? null : req.query.isActive === 'true';
      const result = await exclusions.search({
        search: req.query.search,
        isActive,
        page: Number(req.query.page) || 1,
        pageSize: Number(req.query.pageSize) || 50
      });
      res.json(result);
    } catch (err) { next(err); }
  });
  app.get('/api/admin/account-exclusions/:id', async (req, res, next) => {
    try {
      const rule = await exclusions.getById(req.params.id);
      if (!rule) return res.status(404).json({ error: 'Not found' });
      res.json(rule);
    } catch (err) { next(err); }
  });
  app.post('/api/admin/account-exclusions', async (req, res, next) => {
    try {
      const created = await exclusions.create(req.body || {});
      res.status(201).json(created);
    } catch (err) { next(err); }
  });
  app.put('/api/admin/account-exclusions/:id', async (req, res, next) => {
    try {
      const updated = await exclusions.update(req.params.id, req.body || {});
      if (!updated) return res.status(404).json({ error: 'Not found' });
      res.json(updated);
    } catch (err) { next(err); }
  });
  app.delete('/api/admin/account-exclusions/:id', async (req, res, next) => {
    try {
      const ok = await exclusions.remove(req.params.id);
      if (!ok) return res.status(404).json({ error: 'Not found' });
      res.status(204).end();
    } catch (err) { next(err); }
  });
  app.patch('/api/admin/account-exclusions/:id/enable', async (req, res, next) => {
    try {
      const rule = await exclusions.setActive(req.params.id, true);
      if (!rule) return res.status(404).json({ error: 'Not found' });
      res.json(rule);
    } catch (err) { next(err); }
  });
  app.patch('/api/admin/account-exclusions/:id/disable', async (req, res, next) => {
    try {
      const rule = await exclusions.setActive(req.params.id, false);
      if (!rule) return res.status(404).json({ error: 'Not found' });
      res.json(rule);
    } catch (err) { next(err); }
  });

  app.get('/api/dashboard/kpi-lines/:key', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      const payload = await kpiLines(req.params.key, filter);
      res.json(payload);
    } catch (err) {
      if (err.code === 'UNKNOWN_KPI') return res.status(404).json({ error: err.message });
      next(err);
    }
  });

  app.get('/diag/oracle', async (req, res) => {
    const presented = req.get('x-diag-token') || req.query.token || '';
    if (!config.diagToken || presented !== config.diagToken) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    let outboundIp = null;
    try {
      const response = await (hooks.fetch || fetch)('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(8000) });
      const body = await response.json();
      outboundIp = body.ip || null;
    } catch { outboundIp = null; }
    let database;
    if (config.dataMode === 'mock') {
      database = { ok: true, mode: 'mock', message: 'Mock data mode; Oracle was not contacted.' };
    } else {
      try {
        await repo.ping();
        database = { ok: true, mode: 'oracle', message: 'Connected', connectString: config.oracleConnectString };
      } catch (err) {
        database = { ok: false, mode: 'oracle', message: err.message };
      }
    }
    res.json({ ok: database.ok, database, outboundIp });
  });

  app.post('/api/portal/session', (req, res) => {
    res.json({ ok: true, isAdmin: req.portal.isAdmin, email: req.portal.email });
  });

  app.get('/portal/orders', portalPage('orders'));
  app.get('/portal/errors', portalPage('errors'));
  app.get('/portal/servicenow', portalPage('servicenow'));
  app.get('/portal/marketplace', requireAdminHtml, portalPage('marketplace'));
  app.get('/portal/admin', requireAdminHtml, portalPage('admin'));

  function testsFlag(req) {
    return present.testsIncluded(req.query.tests) ? '1' : '0';
  }

  function orderingSearch(req, filter, extra = {}) {
    const search = { from: filter.fromDate, to: filter.toDate, tests: testsFlag(req), ...extra };
    for (const key of Object.keys(search)) {
      if (search[key] == null || search[key] === '') delete search[key];
    }
    if (!('tests' in extra)) search.tests = testsFlag(req);
    return search;
  }

  app.get('/api/portal/orders.csv', async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      const result = await portal.ordering(req.portal.token, '/api/admin/orders', orderingSearch(req, filter));
      if (result.status !== 200) return res.status(result.status).json(result.json || { error: 'orders unavailable' });
      sendCsv(res, 'online-orders.csv', present.CSV_HEADERS, present.csvRows(result.json));
    } catch (err) { next(err); }
  });
  app.get('/api/portal/orders', async (req, res) => {
    const filter = filterFromQuery(req.query, config);
    const result = await portal.ordering(req.portal.token, '/api/admin/orders', orderingSearch(req, filter));
    res.status(result.status).json(result.json);
  });
  app.get('/api/portal/uboss-job', async (req, res) => {
    const result = await portal.ubossJob(req.portal.token, req.query.id || '');
    res.status(result.status).json(result.json || { error: 'uboss lookup failed' });
  });
  app.get('/api/portal/errors', async (req, res) => {
    const filter = filterFromQuery(req.query, config);
    const result = await portal.ordering(req.portal.token, '/api/admin/errors', orderingSearch(req, filter, {
      system: req.query.system || '',
      severity: req.query.severity || '',
      source: req.query.source || ''
    }));
    res.status(result.status).json(result.json);
  });
  app.get('/api/portal/servicenow/list', async (req, res) => {
    const filter = filterFromQuery(req.query, config);
    const result = await portal.serviceNowList({ from: filter.fromDate, to: filter.toDate, interval: req.query.interval || 'day' });
    res.status(result.status).json(result.json);
  });
  app.get('/api/portal/servicenow/daily', async (req, res) => {
    const filter = filterFromQuery(req.query, config);
    const result = await portal.serviceNowDaily({ from: filter.fromDate, to: filter.toDate });
    res.status(result.status).json(result.json);
  });
  app.get('/api/portal/servicenow', async (req, res) => {
    const filter = filterFromQuery(req.query, config);
    const result = await portal.serviceNow({ from: filter.fromDate, to: filter.toDate, interval: req.query.interval || 'day' });
    res.status(result.status).json(result.json);
  });
  app.get('/api/portal/marketplace/summary', requireAdmin, async (req, res) => {
    const filter = filterFromQuery(req.query, config);
    const result = await portal.gateway(req.portal.token, '/marketplace/admin/summary', { search: { from: filter.fromDate, to: filter.toDate, product: req.query.product || '' } });
    res.status(result.status).json(result.json || { error: result.text });
  });

  function sendGateway(res, result) {
    if (result.html) return res.status(result.status).type('html').send(result.text || '');
    if (result.csv) {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      return res.status(result.status).send(result.text || '');
    }
    return res.status(result.status).json(result.json || { error: result.text || 'Marketplace request failed' });
  }

  app.post('/api/portal/marketplace/access', requireAdmin, async (req, res, next) => {
    try {
      const result = await portal.gateway(req.portal.token, '/marketplace/admin/access', { method: 'POST', body: req.body || {} });
      sendGateway(res, result);
    } catch (err) { next(err); }
  });
  app.post('/api/portal/marketplace/sandbox-extension', requireAdmin, async (req, res, next) => {
    try {
      const result = await portal.gateway(req.portal.token, '/marketplace/admin/sandbox-extension', { method: 'POST', body: req.body || {} });
      sendGateway(res, result);
    } catch (err) { next(err); }
  });
  app.get('/api/portal/marketplace/billing', requireAdmin, async (req, res, next) => {
    try {
      const result = await portal.gateway(req.portal.token, '/marketplace/admin/billing', { search: { month: req.query.month || '' } });
      sendGateway(res, result);
    } catch (err) { next(err); }
  });
  function postBilling(pathname) {
    return async (req, res, next) => {
      try {
        const result = await portal.gateway(req.portal.token, pathname, { method: 'POST', body: req.body || {} });
        sendGateway(res, result);
      } catch (err) { next(err); }
    };
  }
  app.post('/api/portal/marketplace/billing/run', requireAdmin, postBilling('/marketplace/admin/billing/run'));
  app.post('/api/portal/marketplace/billing/invoices', requireAdmin, postBilling('/marketplace/admin/billing/invoices'));
  app.post('/api/portal/marketplace/billing/retry', requireAdmin, postBilling('/marketplace/admin/billing/retry'));
  app.post('/api/portal/marketplace/billing/mark-paid', requireAdmin, postBilling('/marketplace/admin/billing/mark-paid'));
  app.post('/api/portal/marketplace/billing/account', requireAdmin, postBilling('/marketplace/admin/billing/account'));
  app.get('/api/portal/marketplace/invoices/preview', requireAdmin, async (req, res, next) => {
    try {
      const result = await portal.gateway(req.portal.token, '/marketplace/admin/invoices/preview', {
        html: true,
        search: { email: req.query.email || '', month: req.query.month || '' }
      });
      sendGateway(res, result);
    } catch (err) { next(err); }
  });
  app.get('/api/portal/marketplace/invoices/:number', requireAdmin, async (req, res, next) => {
    try {
      if (!/^INV-[A-Za-z0-9-]+$/.test(req.params.number)) return res.status(400).json({ error: 'Unknown invoice' });
      const result = await portal.gateway(req.portal.token, `/marketplace/invoices/${encodeURIComponent(req.params.number)}`, { html: true });
      sendGateway(res, result);
    } catch (err) { next(err); }
  });
  app.get('/api/portal/marketplace/export.csv', requireAdmin, async (req, res, next) => {
    try {
      const view = String(req.query.view || 'grants');
      if (view === 'billing') {
        const month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : new Date().toISOString().slice(0, 7);
        const result = await portal.gateway(req.portal.token, '/marketplace/admin/billing', { search: { month } });
        if (result.status !== 200) return sendGateway(res, result);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="marketplace-billing-${month}.csv"`);
        return res.send(billingCsv(result.json, month));
      }
      const mapped = view === 'access' ? 'grants' : view;
      if (!['grants', 'usage', 'requests', 'audit'].includes(mapped)) return res.status(400).json({ error: 'Unknown export view' });
      const filter = filterFromQuery(req.query, config);
      const result = await portal.gateway(req.portal.token, '/marketplace/admin/export.csv', {
        csv: true,
        search: { view: mapped, from: filter.fromDate, to: filter.toDate, product: req.query.product || '' }
      });
      if (result.status === 200) {
        res.setHeader('Content-Disposition', `attachment; filename="marketplace-${mapped}.csv"`);
      }
      sendGateway(res, result);
    } catch (err) { next(err); }
  });

  app.get('/api/portal/admin/audit', requireAdmin, proxyAdmin('GET', '/marketplace/admin/audit'));
  app.get('/api/portal/admin/locked', requireAdmin, proxyAdmin('GET', '/marketplace/admin/locked'));
  app.post('/api/portal/admin/unlock', requireAdmin, proxyAdmin('POST', '/marketplace/admin/unlock'));
  app.get('/api/portal/admin/admins', requireAdmin, proxyAdmin('GET', '/marketplace/admin/admins'));
  app.post('/api/portal/admin/admins', requireAdmin, proxyAdmin('POST', '/marketplace/admin/admins'));
  app.delete('/api/portal/admin/admins/:email', requireAdmin, (req, res, next) => proxyAdmin('DELETE', `/marketplace/admin/admins/${encodeURIComponent(req.params.email)}`)(req, res, next));
  app.post('/api/portal/admin/create-login', requireAdmin, proxyAdmin('POST', '/marketplace/admin/create-login'));
  app.get('/api/portal/admin/audit.csv', requireAdmin, async (req, res, next) => {
    try {
      const filter = filterFromQuery(req.query, config);
      const result = await portal.gateway(req.portal.token, '/marketplace/admin/export.csv', {
        search: { view: 'audit', from: filter.fromDate, to: filter.toDate },
        csv: true
      });
      if (result.status !== 200) return res.status(result.status).json(result.json || { error: result.text });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="marketplace-audit.csv"');
      res.send(result.text);
    } catch (err) { next(err); }
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || 500;
    const message = status === 400 ? err.message : (err.message || 'Something went wrong.');
    if (req.path.startsWith('/api/') || req.path.startsWith('/diag/')) {
      return res.status(status).json({ error: message });
    }
    res.status(status).render('error', {
      title: 'Error',
      message,
      detail: err.code || err.name || '',
      version: VERSION,
      isAdmin: !!req.portal?.isAdmin,
      active: '',
      embed: false,
      providerName: '',
      filterQuery: '',
      breadcrumbs: []
    });
  });

  function requireAdmin(req, res, next) {
    if (!req.portal?.isAdmin) {
      return res.status(403).json({
        error: 'staff_only',
        message: 'This part of the dashboard is for Iristel admins.'
      });
    }
    next();
  }

  function requireAdminHtml(req, res, next) {
    if (!req.portal?.isAdmin) {
      return res.status(403).render('forbidden', {
        title: 'Admins only',
        version: VERSION
      });
    }
    next();
  }

  function proxyAdmin(method, pathname) {
    return async (req, res, next) => {
      try {
        const filter = filterFromQuery(req.query, config);
        const result = await portal.gateway(req.portal.token, pathname, {
          method,
          body: method === 'GET' ? undefined : (req.body || {}),
          search: { from: filter.fromDate, to: filter.toDate, limit: req.query.limit, offset: req.query.offset }
        });
        res.status(result.status).json(result.json || { error: result.text });
      } catch (err) { next(err); }
    };
  }

  function portalPage(name) {
    return async (req, res, next) => {
      try {
        const filter = filterFromQuery(req.query, config);
        const token = req.portal.token;
        let model = {};
        if (name === 'orders') {
          const search = orderingSearch(req, filter);
          const [orders, summary] = await Promise.all([
            portal.ordering(token, '/api/admin/orders', search),
            portal.ordering(token, '/api/admin/summary', search)
          ]);
          const upstreamStatus = orders.status >= 400 ? orders.status : (summary.status >= 400 ? summary.status : orders.status);
          model = {
            orders: orders.json,
            orderRows: present.orderRows(orders.json),
            summary: summary.json || {},
            upstreamStatus,
            tests: search.tests,
            orderSearch: req.query.q || '',
            orderStatus: req.query.orderStatus || '',
            scripts: '<script src="/js/portal-orders.js"></script><script src="/js/portal-charts.js"></script>'
          };
        } else if (name === 'errors') {
          const search = orderingSearch(req, filter, {
            system: req.query.system || '',
            severity: req.query.severity || '',
            source: req.query.source || ''
          });
          const errors = await portal.ordering(token, '/api/admin/errors', search);
          model = {
            errors: errors.json,
            upstreamStatus: errors.status,
            system: req.query.system || '',
            severity: req.query.severity || '',
            source: req.query.source || '',
            customer: req.query.customer || '',
            tests: search.tests,
            scripts: '<script src="/js/portal-errors.js"></script><script src="/js/portal-charts.js"></script>'
          };
        } else if (name === 'servicenow') {
          const search = { from: filter.fromDate, to: filter.toDate, interval: req.query.interval || 'day' };
          const [report, list, daily] = await Promise.all([
            portal.serviceNow(search),
            portal.serviceNowList(search),
            portal.serviceNowDaily({ from: filter.fromDate, to: filter.toDate })
          ]);
          model = {
            report: report.json,
            caseList: list.json,
            daily: daily.json,
            upstreamStatus: report.status,
            listStatus: list.status,
            dailyStatus: daily.status,
            interval: req.query.interval || 'day',
            scripts: '<script src="/js/portal-charts.js"></script>'
          };
        } else if (name === 'marketplace') {
          const tab = ['overview', 'access', 'usage', 'billing'].includes(req.query.tab) ? req.query.tab : 'overview';
          const product = String(req.query.product || '');
          const billMonth = /^\d{4}-\d{2}$/.test(String(req.query.billMonth || '')) ? String(req.query.billMonth) : new Date().toISOString().slice(0, 7);
          const summary = await portal.gateway(token, '/marketplace/admin/summary', { search: { from: filter.fromDate, to: filter.toDate, product } });
          const billing = await portal.gateway(token, '/marketplace/admin/billing', { search: { month: billMonth } });
          model = {
            tab,
            product,
            billMonth,
            summary: summary.json || {},
            billing: billing.json || {},
            upstreamStatus: summary.status,
            billingStatus: billing.status,
            scripts: '<script src="/js/portal-charts.js"></script><script src="/js/portal-marketplace.js"></script>'
          };
        } else if (name === 'admin') {
          const [audit, locked, admins] = await Promise.all([
            portal.gateway(token, '/marketplace/admin/audit', { search: { from: filter.fromDate, to: filter.toDate } }),
            portal.gateway(token, '/marketplace/admin/locked'),
            portal.gateway(token, '/marketplace/admin/admins')
          ]);
          model = { audit: audit.json, locked: locked.json, admins: admins.json };
        }
        const titles = {
          orders: ['Online Orders', 'portal-orders'],
          errors: ['SIP Errors', 'portal-errors'],
          servicenow: ['ServiceNow', 'portal-servicenow'],
          marketplace: ['API Marketplace', 'portal-marketplace'],
          admin: ['Admin', 'portal-admin']
        };
        await renderPage(req, res, `portal-${name}`, filter, {
          title: titles[name][0],
          active: titles[name][1],
          breadcrumbs: [['Home', '/'], ['Partner portal', null], [titles[name][0], null]],
          ...model
        });
      } catch (err) { next(err); }
    };
  }

  function tablePage(title, active, kind, breadcrumbs) {
    return async (req, res, next) => {
      try {
        const filter = filterFromQuery(req.query, config);
        const loaded = await loadLines(kind, filter);
        const crumbs = breadcrumbs || [['Home', '/'], ['Line Details', null], [title, null]];
        await renderPage(req, res, 'table', filter, {
          title, active, breadcrumbs: crumbs,
          columns: loaded.columns,
          rows: loaded.rows,
          data: loaded.page,
          note: loaded.note,
          csv: loaded.csv,
          excel: loaded.excel
        });
      } catch (err) { next(err); }
    };
  }

  function breakdown(title, active, load, chart) {
    return async (req, res, next) => {
      try {
        const filter = filterFromQuery(req.query, config);
        const items = await load(filter);
        await renderPage(req, res, 'analysis', filter, {
          title, active, chart,
          breadcrumbs: [['Home', '/'], ['Analysis', null], [title, null]],
          items
        });
      } catch (err) { next(err); }
    };
  }

  function trends(title, active) {
    return async (req, res, next) => {
      try {
        const filter = filterFromQuery(req.query, config);
        const series = await getAnalysisTrends(repo, filter);
        await renderPage(req, res, 'trends', filter, {
          title, active,
          breadcrumbs: [['Home', '/'], ['Analysis', null], [title, null]],
          series, note: ''
        });
      } catch (err) { next(err); }
    };
  }

  async function loadLines(kind, filter) {
    if (kind === 'new-active') {
      const data = await repo.newActiveLines(filter);
      return {
        columns: ['Registration Date', 'Account Code', 'Account Name', 'Product', 'Service', 'Service Type', 'Quantity', 'Customer', 'Region', 'Email'],
        rows: data.items.map((r) => [r.registrationDate, r.accountCode, r.accountName, r.product, r.service, r.serviceType, r.quantity, r.customer, r.region, r.email]),
        page: data,
        note: `Date field: ${resolveDateField('new-active-lines')} · COUNT(DISTINCT a.id)`,
        csv: '/line-details/new-active/export/csv',
        excel: '/line-details/new-active/export/excel'
      };
    }
    if (kind === 'activated') {
      const data = await repo.activatedDuringPeriod(filter);
      return {
        columns: ['Activation Date', 'Account Code', 'Account Name', 'Status', 'Product', 'Service', 'Service Type', 'Customer', 'Region', 'Email'],
        rows: data.items.map((r) => [r.activationDate, r.accountCode, r.accountName, r.statusLabel, r.product, r.service, r.serviceType, r.customer, r.region, r.email]),
        page: data,
        note: `Date field: ${resolveDateField('activated-during-period')}`,
        csv: '/line-details/activated-during-period/export/csv',
        excel: '/line-details/activated-during-period/export/excel'
      };
    }
    const data = await repo.currentActiveLines(filter);
    return {
      columns: ['Activation Date', 'Account Code', 'Account Name', 'Status', 'Product', 'Service', 'Service Type', 'Customer', 'Region', 'Email'],
      rows: data.items.map((r) => [r.activationDate, r.accountCode, r.accountName, r.statusLabel, r.product, r.service, r.serviceType, r.customer, r.region, r.email]),
      page: data,
      note: "Current snapshot · ACCOUNTS.OWNSTATUS='A' and ACTIVATIONDATE IS NOT NULL · COUNT(DISTINCT a.id)",
      csv: '/line-details/current-active/export/csv',
      excel: '/line-details/current-active/export/excel'
    };
  }

  function exportLines(kind, excel) {
    return async (req, res, next) => {
      try {
        const filter = { ...filterFromQuery(req.query, config), page: 1, pageSize: 200 };
        const loaded = await loadLines(kind, filter);
        const all = await collect(async (page) => loadLines(kind, { ...filter, page, pageSize: 200 }));
        sendCsv(res, `${kind}-${stamp()}.csv`, loaded.columns, all, { excel });
      } catch (err) { next(err); }
    };
  }

  function exportEvents(key, excel) {
    return async (req, res, next) => {
      try {
        const filter = filterFromQuery(req.query, config);
        const rows = await collect(async (page) => {
          const data = await repo.statusEvents(key, { ...filter, page, pageSize: 200 });
          return { items: data.items.map(eventCells), totalCount: data.totalCount };
        });
        sendCsv(res, `status-${key}-${stamp()}.csv`, eventColumns(), rows, { excel });
      } catch (err) { next(err); }
    };
  }

  function exportReport(excel) {
    return async (req, res, next) => {
      try {
        const key = String(req.params.reportKey || '').toLowerCase();
        const filter = filterFromQuery(req.query, config);
        if (key === 'new-active' || key === 'current-active') {
          return exportLines(key === 'new-active' ? 'new-active' : 'current-active', excel)(req, res, next);
        }
        const eventKey = key === 'status-history' ? 'history' : key;
        const rows = await collect(async (page) => {
          const data = eventKey === 'history'
            ? await repo.statusHistory({ ...filter, page, pageSize: 200 })
            : await repo.statusEvents(eventKey, { ...filter, page, pageSize: 200 });
          return { items: data.items.map(eventCells), totalCount: data.totalCount };
        });
        sendCsv(res, `${key}-${stamp()}.csv`, eventColumns(), rows, { excel });
      } catch (err) { next(err); }
    };
  }

  async function kpiLines(key, filter) {
    const normalized = String(key || '').toLowerCase();
    const supported = {
      'new-active': ['new-active', 'New Active Lines', '/line-details/new-active/export/csv'],
      'current-active': ['current-active', 'Current Active Lines', '/line-details/current-active/export/csv'],
      suspended: ['suspended', 'Suspended Events', '/status-events/suspended/export/csv'],
      'pending-cancellation': ['pending-cancellation', 'Pending Cancellation', '/status-events/pending-cancellation/export/csv'],
      cancellation: ['cancellation', 'Cancellation Events', '/status-events/cancellation/export/csv'],
      'permanent-closed': ['permanently-closed', 'Permanent Closed', '/status-events/permanently-closed/export/csv']
    };
    const spec = supported[normalized];
    if (!spec) {
      const error = new Error('KPI does not support line preview.');
      error.code = 'UNKNOWN_KPI';
      throw error;
    }
    if (spec[0] === 'new-active' || spec[0] === 'current-active') {
      const loaded = await loadLines(spec[0], filter);
      return {
        title: spec[1], columns: loaded.columns, rows: loaded.rows,
        totalCount: loaded.page.totalCount, page: loaded.page.page, pageSize: loaded.page.pageSize,
        csvExportPath: spec[2]
      };
    }
    const data = await repo.statusEvents(spec[0], filter);
    return {
      title: spec[1],
      columns: eventColumns(),
      rows: data.items.map(eventCells),
      totalCount: data.totalCount,
      page: data.page,
      pageSize: data.pageSize,
      csvExportPath: spec[2]
    };
  }

  return app;
}

async function collect(load) {
  const items = [];
  let page = 1;
  while (page <= 100) {
    const result = await load(page);
    const chunk = result.items || result.rows || [];
    items.push(...chunk);
    if (!chunk.length || items.length >= (result.totalCount ?? items.length)) break;
    page += 1;
  }
  return items;
}

function eventColumns() {
  return ['Status From Date', 'Status End Date', 'Status', 'Account Code', 'Account Name', 'Product', 'Service', 'Service Type', 'Reason', 'Region', 'Customer'];
}

function eventCells(row) {
  return [row.statusFromDate, row.statusEndDate, row.statusLabel || getDisplayLabel(row.statusCode), row.accountCode, row.accountName, row.product, row.service, row.serviceType, row.reason, row.region, row.customer];
}

function stamp() {
  return new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
}

function unauthorized(req, res) {
  if (isApi(req)) {
    return res.status(401).json({
      error: 'portal_session_required',
      message: 'Open this dashboard from the partner portal.'
    });
  }
  res.status(401).type('html').send(unauthorizedHtml());
}

function tooMany(req, res) {
  const message = 'Too many failed portal session checks. Wait and open the dashboard from the partner portal again.';
  if (isApi(req)) return res.status(429).json({ error: 'too_many_attempts', message });
  res.status(429).type('html').send(brandDocument({
    title: 'Too many attempts',
    heading: 'Too many attempts',
    paragraphs: [message]
  }));
}

function fail(req, res, status, message) {
  if (isApi(req)) return res.status(status).json({ error: message });
  res.status(status).type('html').send(brandDocument({
    title: 'Dashboard unavailable',
    heading: 'Dashboard unavailable',
    paragraphs: [message]
  }));
}

function isApi(req) {
  return req.path.startsWith('/api/') || req.path.startsWith('/diag/') || (req.get('accept') || '').includes('application/json') && !(req.get('accept') || '').includes('text/html');
}

function brandDocument({ title, heading, bodyHtml, paragraphs = [] }) {
  const copy = bodyHtml || paragraphs.map((text) => `<p>${text}</p>`).join('');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Iristel</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;600;700&family=Ubuntu:wght@400;500&display=swap">
<link rel="stylesheet" href="/css/app.css">
</head>
<body class="gate"><main class="gate-card">
  <div class="brand-logo"><img src="/img/iristel-logo-full-colour-351x100.png" alt="Iristel" width="160" height="46"></div>
  <p class="header-eyebrow">Iristel · Unified Services</p>
  <h1>${heading}</h1>
  ${copy}
</main></body></html>`;
}

function unauthorizedHtml() {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Partner portal · Iristel</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;600;700&family=Ubuntu:wght@400;500&display=swap">
<link rel="stylesheet" href="/css/app.css">
</head>
<body class="gate"><main class="gate-card">
  <div class="brand-logo"><img src="/img/iristel-logo-full-colour-351x100.png" alt="Iristel" width="160" height="46"></div>
  <p class="header-eyebrow">Iristel · Partner portal</p>
  <h1>Open this dashboard from the partner portal</h1>
  <p id="msg">There is no sign-in on this page. Sign in on the partner portal, then open the dashboard from there. This server is on the work VPN.</p>
  <p id="working" hidden>Opening the dashboard…</p>
</main>
<script>
(function () {
  var token = '';
  try { token = new URLSearchParams(location.hash.slice(1)).get('t') || ''; } catch (e) { token = ''; }
  if (!token) return;
  document.getElementById('working').hidden = false;
  document.getElementById('msg').hidden = true;
  fetch('/api/portal/session', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }
  }).then(function (res) {
    if (!res.ok) throw new Error('denied');
    location.replace(location.pathname + location.search);
  }).catch(function () {
    document.getElementById('working').hidden = true;
    document.getElementById('msg').hidden = false;
  });
})();
</script>
</body></html>`;
}

module.exports = { createApp, VERSION };
