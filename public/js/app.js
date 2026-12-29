(() => {
  "use strict";

  const sidebar = document.getElementById("sidebar");
  const toggle = document.getElementById("sidebar-toggle");
  const collapse = document.getElementById("sidebar-collapse");
  const backdrop = document.getElementById("sidebar-backdrop");
  const overlay = document.getElementById("loading-overlay");

  function setSidebarOpen(open) {
    sidebar?.classList.toggle("open", open);
    toggle?.setAttribute("aria-expanded", String(open));
    if (backdrop) backdrop.hidden = !open;
  }

  toggle?.addEventListener("click", () => {
    setSidebarOpen(!sidebar?.classList.contains("open"));
  });

  backdrop?.addEventListener("click", () => setSidebarOpen(false));

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setSidebarOpen(false);
  });

  collapse?.addEventListener("click", () => {
    sidebar?.classList.toggle("collapsed");
  });

  function inPageHash(link) {
    const href = link.getAttribute("href") || "";
    if (window.IcePageBusy) return window.IcePageBusy.isInPageHash(href, window.location.pathname + window.location.search);
    return href.trim().charAt(0) === "#";
  }

  function activatePortalTab(link) {
    const tabs = link.closest(".portal-tabs");
    if (!tabs) return;
    tabs.querySelectorAll(".nav-link").forEach((item) => item.classList.toggle("active", item === link));
    const href = link.getAttribute("href") || "";
    const id = href.slice(href.indexOf("#") + 1);
    const target = id ? document.getElementById(id) : null;
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    if (href.startsWith("#") && window.location.hash !== href) {
      history.pushState(null, "", href);
    }
  }

  function syncPortalTabFromHash() {
    const hash = window.location.hash;
    if (!hash || hash === "#") return;
    const link = [...document.querySelectorAll(".portal-tabs a.nav-link")].find((item) => item.getAttribute("href") === hash);
    if (!link) return;
    link.closest(".portal-tabs")?.querySelectorAll(".nav-link").forEach((item) => {
      item.classList.toggle("active", item === link);
    });
  }

  document.querySelectorAll("a.nav-link, a.nav-sublink").forEach((link) => {
    link.addEventListener("click", (event) => {
      if (inPageHash(link)) {
        if (link.closest(".portal-tabs")) {
          event.preventDefault();
          activatePortalTab(link);
        }
        return;
      }
      if (window.innerWidth < 992) setSidebarOpen(false);
      overlay?.classList.remove("d-none");
    });
  });

  window.addEventListener("hashchange", syncPortalTabFromHash);
  syncPortalTabFromHash();

  bindQuickPeriods();

  document.querySelector("#global-filters")?.addEventListener("submit", () => {
    overlay?.classList.remove("d-none");
  });

  function bindQuickPeriods() {
    const form = document.getElementById("global-filters");
    if (!form) return;
    const fromInput = form.querySelector("#FromDate");
    const toInput = form.querySelector("#ToDate");
    const buttons = form.querySelectorAll("[data-period]");
    function iso(date) {
      return date.toISOString().slice(0, 10);
    }
    function markActive() {
      if (!fromInput || !toInput || !toInput.value || !fromInput.value) return;
      const end = new Date(`${toInput.value}T00:00:00Z`);
      const start = new Date(`${fromInput.value}T00:00:00Z`);
      const span = Math.round((end - start) / 86400000) + 1;
      buttons.forEach((button) => {
        const period = button.getAttribute("data-period");
        const ytd = period === "ytd" && fromInput.value === `${end.getUTCFullYear()}-01-01` && fromInput.value <= toInput.value;
        const match = (period === "7" && span === 7) || (period === "30" && span === 30) || (period === "90" && span === 90) || ytd;
        button.classList.toggle("is-active", match);
        if (match) button.setAttribute("aria-pressed", "true");
        else button.removeAttribute("aria-pressed");
      });
    }
    buttons.forEach((button) => {
      button.addEventListener("click", () => {
        if (!fromInput || !toInput) return;
        const end = toInput.value ? new Date(`${toInput.value}T00:00:00Z`) : new Date();
        const endIso = iso(new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate())));
        const period = button.getAttribute("data-period");
        let startIso = endIso;
        if (period === "ytd") startIso = `${end.getUTCFullYear()}-01-01`;
        else {
          const days = Number(period) || 30;
          const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
          start.setUTCDate(start.getUTCDate() - (days - 1));
          startIso = iso(start);
        }
        toInput.value = endIso;
        fromInput.value = startIso;
        markActive();
        if (typeof form.requestSubmit === "function") form.requestSubmit();
        else form.submit();
      });
    });
    form.querySelectorAll('input[name="ProviderCode"]').forEach((input) => {
      input.addEventListener("change", () => {
        if (typeof form.requestSubmit === "function") form.requestSubmit();
        else form.submit();
      });
    });
    markActive();
  }

  window.addEventListener("load", () => {
    overlay?.classList.add("d-none");
    renderSparklines();
  });

  const CHART_FONT = "'Ubuntu', 'Segoe UI', sans-serif";
  const CHART_DISPLAY = "'Heebo', 'Ubuntu', sans-serif";
  const BRAND_PALETTE = ["#004A9F", "#D1155A", "#008EE8", "#3E8CCB", "#0B1F3A", "#7A5AF8", "#12B76A", "#F79009"];

  function hexToRgba(hex, alpha) {
    const h = String(hex || "").replace("#", "");
    if (h.length < 6) return `rgba(0,74,159,${alpha})`;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  let chartThemeApplied = false;
  function applyChartTheme() {
    if (chartThemeApplied || typeof Chart === "undefined") return;
    chartThemeApplied = true;
    Chart.defaults.font.family = CHART_FONT;
    Chart.defaults.color = "#5B6B7F";
    Chart.defaults.borderColor = "#E8EDF2";
    Chart.defaults.plugins.tooltip.backgroundColor = "#01111E";
    Chart.defaults.plugins.tooltip.titleColor = "#ffffff";
    Chart.defaults.plugins.tooltip.bodyColor = "#E6EEF6";
    Chart.defaults.plugins.tooltip.titleFont = { family: CHART_DISPLAY, weight: "600", size: 13 };
    Chart.defaults.plugins.tooltip.bodyFont = { family: CHART_FONT, size: 12 };
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 8;
    Chart.defaults.plugins.tooltip.displayColors = true;
  }

  function chartDefaults() {
    applyChartTheme();
    const ticks = { color: "#5B6B7F", maxRotation: 0, font: { family: CHART_FONT, size: 11 } };
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#01111E",
          titleFont: { family: CHART_DISPLAY, weight: "600" },
          bodyFont: { family: CHART_FONT },
          padding: 10,
          cornerRadius: 8
        }
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks },
        y: { beginAtZero: true, grid: { color: "#E8EDF2" }, border: { display: false }, ticks }
      }
    };
  }

  function renderLineChart(canvasId, points, color) {
    const el = document.getElementById(canvasId);
    if (!el || typeof Chart === "undefined") return;
    const stroke = color || "#004A9F";
    const labels = (points || []).map((p) => p.PeriodLabel || p.periodLabel);
    const values = (points || []).map((p) => p.Value ?? p.value ?? 0);
    new Chart(el, {
      type: "line",
      data: {
        labels,
        datasets: [{
          data: values,
          borderColor: stroke,
          backgroundColor: hexToRgba(stroke, 0.12),
          borderWidth: 2,
          pointRadius: 2,
          pointHoverRadius: 4,
          pointBackgroundColor: stroke,
          tension: 0.3,
          fill: true
        }]
      },
      options: chartDefaults()
    });
  }

  function renderBarChart(canvasId, items, horizontal) {
    const el = document.getElementById(canvasId);
    if (!el || typeof Chart === "undefined") return;
    const labels = (items || []).map((p) => p.Label || p.label);
    const values = (items || []).map((p) => p.Value ?? p.value ?? 0);
    new Chart(el, {
      type: horizontal ? "bar" : "bar",
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: "#008EE8",
          borderRadius: 6,
          maxBarThickness: 28
        }]
      },
      options: {
        ...chartDefaults(),
        indexAxis: horizontal ? "y" : "x"
      }
    });
  }

  const PIE_COLORS = BRAND_PALETTE;
  const PORTAL_PALETTE = ["#004A9F", "#D1155A", "#F79009", "#12B76A", "#008EE8"];
  const portalChartInstances = new Map();

  function slicePieItems(items, maxSlices) {
    const list = (items || []).slice();
    if (!maxSlices || list.length <= maxSlices) return list;
    const keep = Math.max(1, maxSlices - 1);
    const head = list.slice(0, keep);
    const restValue = list.slice(keep).reduce((sum, p) => sum + (Number(p.Value ?? p.value) || 0), 0);
    if (restValue > 0) head.push({ Label: "Other", Value: restValue });
    return head;
  }

  function isLightColor(hex) {
    if (!hex || typeof hex !== "string" || !hex.startsWith("#") || hex.length < 7) return false;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return ((r * 299) + (g * 587) + (b * 114)) / 1000 > 155;
  }

  const pieSliceLabels = {
    id: "pieSliceLabels",
    afterDatasetsDraw(chart) {
      if (chart.config.type !== "pie") return;
      const { ctx } = chart;
      const meta = chart.getDatasetMeta(0);
      const data = chart.data.datasets[0]?.data || [];
      const colors = chart.data.datasets[0]?.backgroundColor || [];
      const total = data.reduce((sum, v) => sum + Number(v || 0), 0) || 1;
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      meta.data.forEach((arc, i) => {
        const value = Number(data[i]) || 0;
        const pct = (value / total) * 100;
        if (pct < 4) return;
        const pos = typeof arc.tooltipPosition === "function" ? arc.tooltipPosition() : arc.getCenterPoint();
        ctx.fillStyle = isLightColor(colors[i]) ? "#01111E" : "#ffffff";
        ctx.shadowColor = isLightColor(colors[i]) ? "rgba(255,255,255,0.7)" : "rgba(1,17,30,0.45)";
        ctx.shadowBlur = 2;
        ctx.font = "600 11px 'Heebo', 'Ubuntu', sans-serif";
        ctx.fillText(value.toLocaleString(), pos.x, pos.y - 7);
        ctx.font = "10px 'Ubuntu', sans-serif";
        ctx.fillText(`${pct.toFixed(1)}%`, pos.x, pos.y + 7);
      });
      ctx.restore();
    }
  };

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function renderHtmlLegend(canvasEl, labels, colors) {
    const legend = canvasEl.closest(".card-body")?.querySelector(".chart-legend");
    if (!legend) return;
    legend.innerHTML = labels.map((label, i) =>
      `<span class="chart-legend-item"><span class="chart-legend-swatch" style="background:${colors[i]}"></span>${escapeHtml(label)}</span>`
    ).join("");
  }

  function renderPieChart(canvasId, items, maxSlices) {
    const el = document.getElementById(canvasId);
    if (!el || typeof Chart === "undefined") return;
    const sliced = slicePieItems(items, maxSlices);
    const labels = sliced.map((p) => p.Label || p.label);
    const values = sliced.map((p) => Number(p.Value ?? p.value) || 0);
    const colors = labels.map((label, i) =>
      label === "Other" ? "#5B6B7F" : PIE_COLORS[i % PIE_COLORS.length]);
    renderHtmlLegend(el, labels, colors);
    new Chart(el, {
      type: "pie",
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: colors,
          borderColor: "#ffffff",
          borderWidth: 2,
          hoverOffset: 4
        }]
      },
      plugins: [pieSliceLabels],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: 8 },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(ctx) {
                const total = (ctx.dataset.data || []).reduce((a, b) => a + b, 0) || 1;
                const value = ctx.parsed;
                const pct = ((value / total) * 100).toFixed(1);
                return ` ${ctx.label}: ${Number(value).toLocaleString()} (${pct}%)`;
              }
            }
          }
        }
      }
    });
  }

  function renderPortalChart(spec, options) {
    const el = document.getElementById(spec && spec.id);
    if (!el || typeof Chart === "undefined") return;
    applyChartTheme();
    const previous = portalChartInstances.get(spec.id);
    if (previous) previous.destroy();
    const reduced = (options && options.reduced) || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const label = spec.label || spec.title || "Chart";
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", label);
    if (spec.height && el.parentElement) el.parentElement.style.height = `${spec.height}px`;
    const palette = spec.colors && spec.colors.length ? spec.colors : PORTAL_PALETTE;
    const animation = reduced ? false : { duration: 400 };
    let config;
    if (spec.type === "doughnut") {
      const labels = spec.labels || [];
      const values = spec.values || [];
      const colors = labels.map((name, index) => palette[index % palette.length]);
      renderHtmlLegend(el, labels, colors);
      config = {
        type: "doughnut",
        data: { labels, datasets: [{ data: values, backgroundColor: colors, borderColor: "#ffffff", borderWidth: 2 }] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation,
          plugins: { legend: { display: false } }
        }
      };
    } else {
      const datasets = (spec.datasets || []).map((series, index) => {
        const color = series.color || palette[index % palette.length];
        return {
          label: series.label,
          data: series.data || [],
          yAxisID: series.axis || "y",
          borderColor: color,
          backgroundColor: spec.type === "line" ? hexToRgba(color, 0.12) : color,
          borderWidth: spec.type === "line" ? 2 : 0,
          pointRadius: spec.type === "line" ? 2 : 0,
          tension: 0.3,
          fill: spec.type === "line" && (series.axis || "y") === "y",
          spanGaps: false,
          maxBarThickness: 28,
          borderRadius: spec.type === "bar" ? 4 : 0
        };
      });
      const secondAxis = datasets.some((series) => series.yAxisID === "y1");
      renderHtmlLegend(el, datasets.map((series) => series.label), datasets.map((series) => series.borderColor));
      config = {
        type: spec.type === "line" ? "line" : "bar",
        data: { labels: spec.labels || [], datasets },
        options: {
          ...chartDefaults(),
          animation,
          indexAxis: spec.horizontal ? "y" : "x",
          plugins: { ...chartDefaults().plugins, legend: { display: false } },
          scales: {
            x: { stacked: !!spec.stacked, grid: { display: false }, ticks: { color: "#5B6B7F", maxRotation: 0 } },
            y: { stacked: !!spec.stacked, beginAtZero: true, grid: { color: "#E8EDF2" }, ticks: { color: "#5B6B7F" } },
            ...(secondAxis ? { y1: { position: "right", beginAtZero: true, grid: { drawOnChartArea: false }, ticks: { color: "#F79009" } } } : {})
          }
        }
      };
    }
    portalChartInstances.set(spec.id, new Chart(el, config));
  }

  function renderDashboardCharts(data) {
    renderLineChart("chart-activations", data.activations, "#004A9F");
    renderLineChart("chart-cancellations", data.cancellations, "#D1155A");
    renderLineChart("chart-net", data.net, "#12B76A");
    renderPieChart("chart-status", data.status, 8);
    renderPieChart("chart-region", data.region, 8);
    renderPieChart("chart-product", data.product, 8);
    renderPieChart("chart-reasons", data.reasons, 8);
  }

  function bindKpiSqlModal(queries) {
    const modal = document.getElementById("kpi-sql-modal");
    if (!modal) return;

    const titleEl = document.getElementById("kpi-sql-modal-title");
    const notesEl = document.getElementById("kpi-sql-modal-notes");
    const codeEl = document.getElementById("kpi-sql-modal-code");
    const copyBtn = document.getElementById("kpi-sql-copy");
    let currentSql = "";

    modal.addEventListener("show.bs.modal", (event) => {
      const button = event.relatedTarget;
      if (!(button instanceof HTMLElement)) return;
      const key = button.getAttribute("data-kpi-key");
      const entry = (queries && key) ? (queries[key] || null) : null;
      const title = entry?.title || entry?.Title || key || "KPI SQL";
      const notes = entry?.notes || entry?.Notes || "";
      currentSql = entry?.sql || entry?.Sql || "";
      if (titleEl) titleEl.textContent = title;
      if (notesEl) notesEl.textContent = notes;
      if (codeEl) codeEl.textContent = currentSql;
    });

    copyBtn?.addEventListener("click", async () => {
      if (!currentSql) return;
      try {
        await navigator.clipboard.writeText(currentSql);
        copyBtn.textContent = "Copied";
        setTimeout(() => { copyBtn.textContent = "Copy SQL"; }, 1500);
      } catch {
        copyBtn.textContent = "Copy failed";
        setTimeout(() => { copyBtn.textContent = "Copy SQL"; }, 1500);
      }
    });
  }

  function bindKpiChartModal(charts) {
    const modal = document.getElementById("kpi-chart-modal");
    if (!modal || typeof Chart === "undefined") return;

    const titleEl = document.getElementById("kpi-chart-modal-title");
    const notesEl = document.getElementById("kpi-chart-modal-notes");
    const emptyEl = document.getElementById("kpi-chart-modal-empty");
    const canvas = document.getElementById("kpi-chart-modal-canvas");
    let chartInstance = null;

    modal.addEventListener("show.bs.modal", (event) => {
      const button = event.relatedTarget;
      if (!(button instanceof HTMLElement) || !(canvas instanceof HTMLCanvasElement)) return;
      const key = button.getAttribute("data-kpi-chart-key");
      const fallbackTitle = button.getAttribute("data-kpi-chart-title") || key || "KPI Chart";
      const entry = (charts && key) ? (charts[key] || charts[key?.toLowerCase?.()] || null) : null;
      const title = entry?.title || entry?.Title || fallbackTitle;
      const notes = entry?.note || entry?.Notes || "";
      const points = entry?.points || entry?.Points || [];
      const color = entry?.color || entry?.Color || "#004A9F";

      if (titleEl) titleEl.textContent = title;
      if (notesEl) notesEl.textContent = notes;

      if (chartInstance) {
        chartInstance.destroy();
        chartInstance = null;
      }

      const hasData = Array.isArray(points) && points.length > 0;
      if (emptyEl) emptyEl.hidden = hasData;
      canvas.style.display = hasData ? "" : "none";
      if (!hasData) return;

      const labels = points.map((p) => p.label || p.Label || p.PeriodLabel || p.periodLabel || "");
      const values = points.map((p) => Number(p.value ?? p.Value ?? 0));

      chartInstance = new Chart(canvas, {
        type: "line",
        data: {
          labels,
          datasets: [{
            data: values,
            borderColor: color,
            backgroundColor: hexToRgba(color, 0.12),
            pointBackgroundColor: color,
            tension: 0.25,
            fill: true
          }]
        },
        options: {
          ...chartDefaults(),
          plugins: { legend: { display: false } }
        }
      });
    });

    modal.addEventListener("hidden.bs.modal", () => {
      if (chartInstance) {
        chartInstance.destroy();
        chartInstance = null;
      }
    });
  }

  function readGlobalFilterParams() {
    const form = document.getElementById("global-filters");
    const params = new URLSearchParams();
    if (!form) return params;
    const fd = new FormData(form);
    for (const [name, value] of fd.entries()) {
      if (value === null || value === undefined) continue;
      const text = String(value).trim();
      if (!text && name !== "IncludeTestAccounts") continue;
      if (name === "IncludeTestAccounts") {
        if (text) params.set(name, "true");
        continue;
      }
      params.set(name, text);
    }
    const include = form.querySelector("#IncludeTestAccounts");
    if (include instanceof HTMLInputElement && include.checked) {
      params.set("IncludeTestAccounts", "true");
    }
    return params;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function bindKpiLinesModal() {
    const modal = document.getElementById("kpi-lines-modal");
    if (!modal) return;

    const titleEl = document.getElementById("kpi-lines-modal-title");
    const searchEl = document.getElementById("kpi-lines-search");
    const searchBtn = document.getElementById("kpi-lines-search-btn");
    const exportLink = document.getElementById("kpi-lines-export-csv");
    const metaEl = document.getElementById("kpi-lines-meta");
    const thead = document.getElementById("kpi-lines-thead");
    const tbody = document.getElementById("kpi-lines-tbody");
    const prevBtn = document.getElementById("kpi-lines-prev");
    const nextBtn = document.getElementById("kpi-lines-next");
    const pageInfo = document.getElementById("kpi-lines-page-info");

    let currentKey = "";
    let currentTitle = "";
    let currentPage = 1;
    let pageSize = 50;
    let totalCount = 0;
    let csvPath = "";
    let loading = false;

    function buildQuery(page) {
      const params = readGlobalFilterParams();
      const search = (searchEl?.value || "").trim();
      if (search) params.set("Search", search);
      else params.delete("Search");
      params.set("Page", String(page));
      params.set("PageSize", String(pageSize));
      return params;
    }

    function updateExportLink() {
      if (!(exportLink instanceof HTMLAnchorElement) || !csvPath) {
        if (exportLink) exportLink.setAttribute("href", "#");
        return;
      }
      const params = buildQuery(1);
      params.delete("Page");
      params.delete("PageSize");
      exportLink.href = `${csvPath}?${params.toString()}`;
    }

    function renderEmpty(message) {
      if (thead) thead.innerHTML = "";
      if (tbody) tbody.innerHTML = `<tr><td class="text-muted">${escapeHtml(message)}</td></tr>`;
      if (pageInfo) pageInfo.textContent = "";
      if (prevBtn) prevBtn.disabled = true;
      if (nextBtn) nextBtn.disabled = true;
    }

    function renderPage(data) {
      const columns = data.columns || data.Columns || [];
      const rows = data.rows || data.Rows || [];
      totalCount = data.totalCount ?? data.TotalCount ?? 0;
      currentPage = data.page ?? data.Page ?? currentPage;
      pageSize = data.pageSize ?? data.PageSize ?? pageSize;
      csvPath = data.csvExportPath || data.CsvExportPath || csvPath;
      const title = data.title || data.Title || currentTitle;
      if (titleEl) titleEl.textContent = title;
      if (metaEl) {
        metaEl.textContent = totalCount
          ? `${totalCount.toLocaleString()} matching line(s) · page ${currentPage} of ${Math.max(1, Math.ceil(totalCount / pageSize))}`
          : "No matching lines for the current filters.";
      }

      if (thead) {
        thead.innerHTML = `<tr>${columns.map((c) => `<th scope="col">${escapeHtml(c)}</th>`).join("")}</tr>`;
      }
      if (tbody) {
        if (!rows.length) {
          tbody.innerHTML = `<tr><td colspan="${Math.max(columns.length, 1)}" class="text-muted">No rows found.</td></tr>`;
        } else {
          tbody.innerHTML = rows.map((row) =>
            `<tr>${(row || []).map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
          ).join("");
        }
      }

      const maxPage = Math.max(1, Math.ceil(totalCount / pageSize));
      if (pageInfo) pageInfo.textContent = `Page ${currentPage} / ${maxPage}`;
      if (prevBtn) prevBtn.disabled = currentPage <= 1 || loading;
      if (nextBtn) nextBtn.disabled = currentPage >= maxPage || loading;
      updateExportLink();
    }

    async function load(page) {
      if (!currentKey || loading) return;
      loading = true;
      if (prevBtn) prevBtn.disabled = true;
      if (nextBtn) nextBtn.disabled = true;
      renderEmpty("Loading…");
      try {
        const params = buildQuery(page);
        const res = await fetch(`/api/dashboard/kpi-lines/${encodeURIComponent(currentKey)}?${params.toString()}`, {
          headers: { Accept: "application/json" }
        });
        if (!res.ok) {
          const err = await res.json().catch(() => null);
          throw new Error(err?.error || `Failed to load lines (${res.status})`);
        }
        const data = await res.json();
        renderPage(data);
      } catch (err) {
        renderEmpty(err?.message || "Failed to load related lines.");
        if (metaEl) metaEl.textContent = "Unable to load lines for this KPI.";
      } finally {
        loading = false;
        const maxPage = Math.max(1, Math.ceil(totalCount / pageSize));
        if (prevBtn) prevBtn.disabled = currentPage <= 1;
        if (nextBtn) nextBtn.disabled = currentPage >= maxPage || totalCount === 0;
      }
    }

    modal.addEventListener("show.bs.modal", (event) => {
      const button = event.relatedTarget;
      if (!(button instanceof HTMLElement)) return;
      currentKey = button.getAttribute("data-kpi-lines-key") || "";
      currentTitle = button.getAttribute("data-kpi-lines-title") || "Related Lines";
      if (titleEl) titleEl.textContent = currentTitle;
      if (searchEl) searchEl.value = "";
      currentPage = 1;
      totalCount = 0;
      csvPath = "";
      load(1);
    });

    searchBtn?.addEventListener("click", () => load(1));
    searchEl?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        load(1);
      }
    });
    prevBtn?.addEventListener("click", () => {
      if (currentPage > 1) load(currentPage - 1);
    });
    nextBtn?.addEventListener("click", () => {
      const maxPage = Math.max(1, Math.ceil(totalCount / pageSize));
      if (currentPage < maxPage) load(currentPage + 1);
    });
  }

  function renderSparklines() {
    document.querySelectorAll("svg.kpi-sparkline[data-spark]").forEach((svg) => {
      let values = [];
      try { values = JSON.parse(svg.getAttribute("data-spark") || "[]"); } catch { values = []; }
      if (!Array.isArray(values) || values.length < 2) return;
      const w = 64;
      const h = 18;
      const min = Math.min(...values);
      const max = Math.max(...values);
      const span = max - min || 1;
      const pts = values.map((v, i) => {
        const x = (i / (values.length - 1)) * w;
        const y = h - 2 - ((v - min) / span) * (h - 4);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", `M ${pts.join(" L ")}`);
      svg.replaceChildren(path);
    });
  }

  function stampFileName(ext) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `iceboard-dashboard-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.${ext}`;
  }

  async function captureDashboardCanvas() {
    const root = document.getElementById("dashboard-snapshot");
    if (!root) throw new Error("Dashboard snapshot area was not found.");
    if (typeof html2canvas !== "function") throw new Error("Screenshot library failed to load.");

    root.classList.add("dashboard-capturing");
    try {
      // Let layout settle (hide export chrome) before rasterizing.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return await html2canvas(root, {
        backgroundColor: "#F5F7FB",
        scale: Math.min(2, window.devicePixelRatio || 2),
        useCORS: true,
        logging: false,
        scrollX: 0,
        scrollY: -window.scrollY,
        windowWidth: document.documentElement.clientWidth
      });
    } finally {
      root.classList.remove("dashboard-capturing");
    }
  }

  function downloadDataUrl(dataUrl, fileName) {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function exportDashboardPng() {
    const canvas = await captureDashboardCanvas();
    downloadDataUrl(canvas.toDataURL("image/png"), stampFileName("png"));
  }

  async function exportDashboardPdf() {
    const canvas = await captureDashboardCanvas();
    const jsPdfNs = window.jspdf;
    if (!jsPdfNs?.jsPDF) throw new Error("PDF library failed to load.");

    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPdfNs.jsPDF({
      orientation: canvas.width >= canvas.height ? "landscape" : "portrait",
      unit: "pt",
      format: "a4",
      compress: true
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 18;
    const usableWidth = pageWidth - margin * 2;
    const usableHeight = pageHeight - margin * 2;
    const imgWidth = usableWidth;
    const imgHeight = (canvas.height * usableWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = margin;

    pdf.addImage(imgData, "PNG", margin, position, imgWidth, imgHeight, undefined, "FAST");
    heightLeft -= usableHeight;

    while (heightLeft > 2) {
      position = margin - (imgHeight - heightLeft);
      pdf.addPage();
      pdf.addImage(imgData, "PNG", margin, position, imgWidth, imgHeight, undefined, "FAST");
      heightLeft -= usableHeight;
    }

    pdf.save(stampFileName("pdf"));
  }

  function bindDashboardSnapshotExport() {
    const pngBtn = document.getElementById("dashboard-export-png");
    const pdfBtn = document.getElementById("dashboard-export-pdf");
    if (!pngBtn && !pdfBtn) return;

    const run = async (fn, button) => {
      const buttons = [pngBtn, pdfBtn].filter(Boolean);
      buttons.forEach((b) => { b.disabled = true; });
      const original = button?.textContent;
      if (button) button.textContent = "Working…";
      overlay?.classList.remove("d-none");
      try {
        await fn();
      } catch (err) {
        console.error(err);
        window.IceDashboard?.showError?.(err?.message || "Could not export the dashboard snapshot.");
      } finally {
        overlay?.classList.add("d-none");
        buttons.forEach((b) => { b.disabled = false; });
        if (button && original) button.textContent = original;
      }
    };

    pngBtn?.addEventListener("click", () => run(exportDashboardPng, pngBtn));
    pdfBtn?.addEventListener("click", () => run(exportDashboardPdf, pdfBtn));
  }

  function bindExclusionPatternsModal() {
    const modal = document.getElementById("exclusion-filter-modal");
    const listEl = document.getElementById("exclusion-pattern-list");
    const inputEl = document.getElementById("exclusion-pattern-input");
    const addBtn = document.getElementById("exclusion-pattern-add");
    const errorEl = document.getElementById("exclusion-pattern-error");
    if (!modal || !listEl) return;

    const api = "/api/admin/account-exclusions";
    let dirty = false;
    let busy = false;

    function escapeText(value) {
      return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[ch] || ch));
    }

    function showError(message) {
      if (!errorEl) return;
      errorEl.classList.remove("text-success");
      errorEl.classList.add("text-danger");
      if (!message) {
        errorEl.textContent = "";
        errorEl.classList.add("d-none");
        return;
      }
      errorEl.textContent = message;
      errorEl.classList.remove("d-none");
    }

    function setBusy(next) {
      busy = next;
      if (addBtn) addBtn.disabled = next;
      if (inputEl) inputEl.disabled = next;
      listEl.querySelectorAll("[data-exclusion-id]").forEach((btn) => {
        btn.disabled = next;
      });
    }

    function render(items) {
      if (!items.length) {
        listEl.innerHTML = `<tr><td colspan="3" class="text-secondary">No patterns yet. Add TEST, DEMO, or any account-name fragment.</td></tr>`;
        return;
      }
      listEl.innerHTML = items.map((rule) => {
        const id = rule.id ?? rule.Id;
        const pattern = rule.pattern ?? rule.Pattern ?? "";
        const active = rule.isActive ?? rule.IsActive;
        const status = active
          ? `<span class="badge text-bg-success">Active</span>`
          : `<span class="badge text-bg-secondary">Inactive</span>`;
        return `<tr>
          <td><code>${escapeText(pattern)}</code></td>
          <td>${status}</td>
          <td class="text-end">
            <button type="button" class="btn btn-sm btn-outline-danger" data-exclusion-id="${escapeText(id)}">Delete</button>
          </td>
        </tr>`;
      }).join("");
    }

    async function parseError(res) {
      const body = await res.json().catch(() => null);
      return body?.error || body?.title || `Request failed (${res.status})`;
    }

    async function load() {
      showError("");
      listEl.innerHTML = `<tr><td colspan="3" class="text-secondary">Loading…</td></tr>`;
      try {
        const res = await fetch(`${api}?page=1&pageSize=200`, { headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error(await parseError(res));
        const data = await res.json();
        render(data.items || data.Items || []);
      } catch (err) {
        listEl.innerHTML = `<tr><td colspan="3" class="text-danger">${escapeText(err?.message || "Could not load patterns.")}</td></tr>`;
      }
    }

    async function addPattern() {
      const pattern = (inputEl?.value || "").trim();
      if (!pattern) {
        showError("Enter a pattern, for example TEST.");
        inputEl?.focus();
        return;
      }
      if (busy) return;
      setBusy(true);
      showError("");
      try {
        const res = await fetch(api, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            pattern,
            matchType: "CONTAINS",
            isActive: true,
            description: `Exclude names containing ${pattern}`,
            createdBy: "DASHBOARD"
          })
        });
        if (!res.ok) throw new Error(await parseError(res));
        if (inputEl) inputEl.value = "";
        dirty = true;
        await load();
        showError("");
        if (errorEl) {
          errorEl.classList.remove("d-none", "text-danger");
          errorEl.classList.add("text-success");
          errorEl.textContent = `Saved “${pattern}”. Close this popup to refresh the dashboard.`;
        }
      } catch (err) {
        showError(err?.message || "Could not add the pattern.");
      } finally {
        setBusy(false);
      }
    }

    async function deletePattern(id) {
      if (busy) return;
      if (!window.confirm("Delete this exclusion pattern?")) return;
      setBusy(true);
      showError("");
      try {
        const res = await fetch(`${api}/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Accept: "application/json" } });
        if (!res.ok && res.status !== 204) throw new Error(await parseError(res));
        dirty = true;
        await load();
      } catch (err) {
        showError(err?.message || "Could not delete the pattern.");
      } finally {
        setBusy(false);
      }
    }

    modal.addEventListener("show.bs.modal", () => {
      dirty = false;
      if (inputEl) inputEl.value = "";
      showError("");
      load();
    });

    modal.addEventListener("hidden.bs.modal", () => {
      if (!dirty) return;
      window.location.reload();
    });

    addBtn?.addEventListener("click", addPattern);
    inputEl?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addPattern();
      }
    });
    listEl.addEventListener("click", (e) => {
      const btn = e.target instanceof Element ? e.target.closest("[data-exclusion-id]") : null;
      if (!btn) return;
      deletePattern(btn.getAttribute("data-exclusion-id"));
    });
  }

  bindExclusionPatternsModal();

  window.IceDashboard = {
    showError(message) {
      const host = document.getElementById("alert-host");
      if (!host) return;
      host.textContent = message;
      host.classList.remove("d-none");
    },
    showLoading(show) {
      overlay?.classList.toggle("d-none", !show);
    },
    renderLineChart,
    renderBarChart,
    renderPieChart,
    renderPortalChart,
    renderDashboardCharts,
    bindKpiSqlModal,
    bindKpiChartModal,
    bindKpiLinesModal,
    bindDashboardSnapshotExport,
    renderSparklines
  };
})();
