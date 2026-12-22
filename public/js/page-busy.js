(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IcePageBusy = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function isInPageHash(href, currentPath) {
    const value = String(href || '').trim();
    if (!value) return false;
    if (value.charAt(0) === '#') return true;
    try {
      const base = 'http://iceboard.local';
      const url = new URL(value, base);
      const current = new URL(currentPath || '/', base);
      return Boolean(url.hash) && url.pathname === current.pathname && url.search === current.search;
    } catch (err) {
      return false;
    }
  }

  return { isInPageHash };
}));
