'use strict';

function utcToday() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function nullIfEmpty(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

function first(query, ...names) {
  for (const name of names) {
    if (query[name] != null && query[name] !== '') return query[name];
  }
  return undefined;
}

function truthy(value) {
  if (value === true) return true;
  const text = String(value || '').trim().toLowerCase();
  return text === 'true' || text === '1' || text === 'on' || text === 'yes';
}

function normalizeFilter(input, config) {
  const src = input || {};
  const page = Number(src.page ?? src.Page) || 0;
  const pageSizeRaw = Number(src.pageSize ?? src.PageSize);
  const defaultSize = config.pageSize || 50;
  const size = !pageSizeRaw || pageSizeRaw < 1 ? defaultSize : Math.min(pageSizeRaw, 200);
  let to = nullIfEmpty(src.toDate ?? src.ToDate) || utcToday();
  let from = nullIfEmpty(src.fromDate ?? src.FromDate) || addDays(to, -27);
  if (from > to) [from, to] = [to, from];
  const requested = src.providerCode ?? src.ProviderCode;
  const providerCode = String(requested || '').trim().toLowerCase() === 'iriswv' ? 'IRISWV' : 'ICENP';
  return {
    providerCode,
    fromDate: from,
    toDate: to,
    toExclusive: addDays(to, 1),
    region: nullIfEmpty(src.region ?? src.Region),
    product: nullIfEmpty(src.product ?? src.Product),
    serviceType: nullIfEmpty(src.serviceType ?? src.ServiceType),
    status: nullIfEmpty(src.status ?? src.Status),
    search: nullIfEmpty(src.search ?? src.Search),
    includeTestAccounts: truthy(src.includeTestAccounts ?? src.IncludeTestAccounts),
    sortColumn: nullIfEmpty(src.sortColumn ?? src.SortColumn),
    sortDescending: truthy(src.sortDescending ?? src.SortDescending),
    page: page < 1 ? 1 : page,
    pageSize: size
  };
}

function filterFromQuery(query, config) {
  return normalizeFilter({
    providerCode: first(query, 'ProviderCode', 'providerCode'),
    fromDate: first(query, 'FromDate', 'fromDate', 'from'),
    toDate: first(query, 'ToDate', 'toDate', 'to'),
    region: first(query, 'Region', 'region'),
    product: first(query, 'Product', 'product'),
    serviceType: first(query, 'ServiceType', 'serviceType'),
    status: first(query, 'Status', 'status'),
    search: first(query, 'Search', 'search'),
    includeTestAccounts: first(query, 'IncludeTestAccounts', 'includeTestAccounts'),
    sortColumn: first(query, 'SortColumn', 'sortColumn'),
    sortDescending: first(query, 'SortDescending', 'sortDescending'),
    page: first(query, 'Page', 'page'),
    pageSize: first(query, 'PageSize', 'pageSize')
  }, config);
}

function previousPeriod(filter) {
  const from = filter.fromDate;
  const to = filter.toDate;
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const days = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000) + 1;
  const span = days < 1 ? 1 : days;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(span - 1));
  return { ...filter, fromDate: prevFrom, toDate: prevTo, toExclusive: addDays(prevTo, 1) };
}

function filterQueryString(filter, { includePage = false, embed = false } = {}) {
  const params = new URLSearchParams();
  if (filter.providerCode) params.set('ProviderCode', filter.providerCode);
  if (filter.fromDate) params.set('FromDate', filter.fromDate);
  if (filter.toDate) params.set('ToDate', filter.toDate);
  if (filter.region) params.set('Region', filter.region);
  if (filter.product) params.set('Product', filter.product);
  if (filter.serviceType) params.set('ServiceType', filter.serviceType);
  if (filter.status) params.set('Status', filter.status);
  if (filter.search) params.set('Search', filter.search);
  if (filter.includeTestAccounts) params.set('IncludeTestAccounts', 'true');
  if (includePage && filter.page > 1) params.set('Page', String(filter.page));
  if (embed) params.set('embed', '1');
  return params.toString();
}

module.exports = {
  addDays,
  normalizeFilter,
  filterFromQuery,
  previousPeriod,
  filterQueryString,
  utcToday
};
