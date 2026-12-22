(() => {
  const bootEl = document.getElementById('errors-boot');
  if (!bootEl) return;
  const boot = JSON.parse(bootEl.textContent);
  const rows = boot.rows || [];

  function openDrawer() {
    const drawer = document.getElementById('error-drawer');
    if (!drawer) return;
    drawer.hidden = false;
    drawer.classList.add('is-open');
  }

  function closeDrawer() {
    const drawer = document.getElementById('error-drawer');
    if (!drawer) return;
    drawer.classList.remove('is-open');
    drawer.hidden = true;
  }

  function line(label, value) {
    const wrap = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = label;
    wrap.append(strong, document.createTextNode(` ${value || '—'}`));
    return wrap;
  }

  function show(index) {
    const row = rows[index];
    if (!row) return;
    const title = document.getElementById('error-drawer-title');
    const body = document.getElementById('error-drawer-body');
    if (title) title.textContent = row.businessName || row.email || 'Error';
    body.replaceChildren();
    const problems = Array.isArray(row.orderProblems) ? row.orderProblems.join('; ') : (row.orderProblems || '');
    const context = row.context && typeof row.context === 'object' ? JSON.stringify(row.context) : (row.context || '');
    body.append(
      line('When', row.at || row.when || ''),
      line('Stage', row.stage || ''),
      line('Source', row.source || ''),
      line('Business phone', row.businessPhone || ''),
      line('Order id', row.orderId || ''),
      line('Order #', row.orderNumber || ''),
      line('Channels', row.channels == null ? '' : String(row.channels)),
      line('Reference', row.reference || ''),
      line('Problems', problems),
      line('Context', context),
      line('Detail', row.detail || '')
    );
    if (row.email || row.businessName) {
      const link = document.createElement('a');
      link.href = `${boot.ordersBase}q=${encodeURIComponent(row.email || row.businessName)}`;
      link.textContent = 'Orders for this customer';
      body.append(link);
    }
    openDrawer();
  }

  document.querySelectorAll('#errors-table tbody tr.error-row').forEach((row) => {
    row.addEventListener('click', () => show(Number(row.getAttribute('data-index'))));
    row.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        show(Number(row.getAttribute('data-index')));
      }
    });
  });
  document.querySelectorAll('[data-close="error-drawer"]').forEach((el) => el.addEventListener('click', closeDrawer));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeDrawer();
  });
})();
