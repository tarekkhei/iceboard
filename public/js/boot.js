(() => {
  const dash = document.getElementById('dashboard-boot');
  if (dash && window.IceDashboard) {
    const data = JSON.parse(dash.textContent);
    window.IceDashboard.renderDashboardCharts(data.chartPayload);
    window.IceDashboard.bindKpiSqlModal(data.queryPayload);
    window.IceDashboard.bindKpiChartModal(data.kpiCharts);
    window.IceDashboard.bindKpiLinesModal();
    window.IceDashboard.renderSparklines();
    window.IceDashboard.bindDashboardSnapshotExport();
  }
  const analysis = document.getElementById('analysis-boot');
  if (analysis && window.IceDashboard) {
    window.IceDashboard.renderPieChart('analysis-chart', JSON.parse(analysis.textContent), 12);
  }
  const trends = document.getElementById('trends-boot');
  if (trends && window.IceDashboard) {
    const payload = JSON.parse(trends.textContent);
    window.IceDashboard.renderLineChart('trend-activations', payload.activations, '#1a6f9a');
    window.IceDashboard.renderLineChart('trend-cancellations', payload.cancellations, '#c0392b');
    window.IceDashboard.renderLineChart('trend-net', payload.net, '#1e8449');
  }
})();
