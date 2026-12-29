(function () {
  const boot = document.getElementById('portal-charts');
  if (!boot || !window.IceDashboard || typeof window.IceDashboard.renderPortalChart !== 'function') return;
  let spec = {};
  try { spec = JSON.parse(boot.textContent || '{}'); } catch { spec = {}; }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  (spec.charts || []).forEach((chart) => window.IceDashboard.renderPortalChart(chart, { reduced }));
})();
