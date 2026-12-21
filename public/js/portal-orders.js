(() => {
  const bootEl = document.getElementById('orders-boot');
  if (!bootEl) return;
  const boot = JSON.parse(bootEl.textContent);
  const rows = boot.rows || [];
  const qInput = document.getElementById('order-q');
  const statusInput = document.getElementById('order-status');
  const testsInput = document.getElementById('order-tests');
  const countEl = document.getElementById('order-count');
  const noneEl = document.getElementById('order-none');
  const lookup = document.getElementById('uboss-lookup');
  const lookupBody = document.getElementById('uboss-lookup-body');
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  let lookupToken = 0;

  function digits(value) {
    return String(value || '').replace(/\D/g, '');
  }

  function visibleCount() {
    return document.querySelectorAll('#orders-table tbody tr.order-row:not([hidden])').length;
  }

  function applyFilter() {
    const q = (qInput?.value || '').trim().toLowerCase();
    const status = statusInput?.value || '';
    const needle = digits(q);
    document.querySelectorAll('#orders-table tbody tr.order-row').forEach((row) => {
      const hay = row.getAttribute('data-search') || '';
      const finished = row.getAttribute('data-status') === 'completed';
      let ok = true;
      if (status === 'completed') ok = finished;
      if (status === 'open') ok = !finished;
      if (ok && q) ok = hay.includes(q) || (needle.length >= 3 && hay.includes(needle));
      row.hidden = !ok;
    });
    const shown = visibleCount();
    if (countEl) countEl.textContent = `${shown} shown`;
    if (noneEl) noneEl.classList.toggle('d-none', shown !== 0);
    maybeLookup(qInput?.value || '');
  }

  async function maybeLookup(raw) {
    const q = String(raw || '').trim();
    if (!lookup || !UUID.test(q)) {
      lookup?.classList.add('d-none');
      return;
    }
    const local = rows.some((order) => JSON.stringify(order.provisionJobs || []).toLowerCase().includes(q.toLowerCase()));
    if (local) {
      lookup.classList.add('d-none');
      return;
    }
    const token = ++lookupToken;
    lookup.classList.remove('d-none');
    lookupBody.textContent = 'Looking up the UBoss job…';
    try {
      const res = await fetch(`/api/portal/uboss-job?id=${encodeURIComponent(q)}`, {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin'
      });
      const body = await res.json().catch(() => ({}));
      if (token !== lookupToken) return;
      lookupBody.replaceChildren();
      if (!res.ok) {
        lookupBody.textContent = body.error || body.message || `Lookup returned HTTP ${res.status}.`;
        return;
      }
      const title = document.createElement('p');
      title.className = 'mb-1';
      const code = document.createElement('code');
      code.className = 'job-id';
      code.textContent = body.id || q;
      title.append(code, ' ', document.createTextNode(body.status || ''));
      const who = document.createElement('p');
      who.className = 'mb-1';
      who.textContent = [body.businessName, body.email, body.account].filter(Boolean).join(' · ');
      const detail = document.createElement('p');
      detail.className = 'portal-note mb-0';
      detail.textContent = body.detail || (body.numbers || []).join(', ');
      lookupBody.append(title, who, detail);
    } catch (err) {
      if (token === lookupToken) lookupBody.textContent = err.message || 'Lookup failed.';
    }
  }

  function openDrawer(id) {
    const drawer = document.getElementById(id);
    if (!drawer) return;
    drawer.hidden = false;
    drawer.classList.add('is-open');
    drawer.querySelector('.slide-panel')?.focus();
  }

  function closeDrawer(id) {
    const drawer = document.getElementById(id);
    if (!drawer) return;
    drawer.classList.remove('is-open');
    drawer.hidden = true;
  }

  function nanp(value) {
    const digits = String(value || '').replace(/\D/g, '');
    const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
    if (ten.length !== 10) return String(value || '');
    return `${ten.slice(0, 3)}-${ten.slice(3, 6)}-${ten.slice(6)}`;
  }

  function line(label, value) {
    const wrap = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = label;
    wrap.append(strong, document.createTextNode(` ${value || '—'}`));
    return wrap;
  }

  function openOrder(index) {
    const order = rows[index];
    if (!order) return;
    const body = document.getElementById('order-drawer-body');
    const title = document.getElementById('order-drawer-title');
    if (title) title.textContent = order.businessName || order.email || 'Order';
    body.replaceChildren();
    const numbers = [];
    const pushNumber = (value) => {
      const text = nanp(value);
      if (text && !numbers.includes(text)) numbers.push(text);
    };
    (order.orders || []).forEach((item) => (item.numbers || []).forEach(pushNumber));
    (order.provisionJobs || []).forEach((job) => (job.numbers || []).forEach(pushNumber));
    (order.numbers || []).forEach(pushNumber);
    const orderNumbers = (order.orders || []).map((item) => item.orderNumber).filter(Boolean).join(', ');
    const jobs = (order.provisionJobs || []).map((job) => [job.jobId || job.id, job.status].filter(Boolean).join(' · ')).join('\n');
    const mindModel = order.mindModel || order.master?.mindModel || '';
    body.append(
      line('Customer', [order.businessName, order.email].filter(Boolean).join(' · ')),
      line('Order', orderNumbers || '—'),
      line('Numbers', numbers.join(', ') || '—'),
      line('Channels', order.master?.channels != null ? String(order.master.channels) : (mindModel === 'service' ? String((order.services || []).reduce((sum, service) => sum + (Number(service.channels) || 0), 0)) : '—')),
      line('UBoss jobs', jobs || '—'),
      line('MIND model', mindModel || '—'),
      line('Main number', order.master?.mainNumber ? nanp(order.master.mainNumber) : '—'),
      line('Voice plan', order.addOn ? `Added · ${order.addOn}` : (String(order.status || '').toLowerCase() === 'completed' ? 'Missing' : 'Pending')),
      line('Pre-authorized', order.preauthorized == null || order.preauthorized === '' ? '--' : (order.preauthorized ? 'Yes' : 'No')),
      line('Card', order.cardLast4 ? `••${order.cardLast4}` : '—')
    );
    if (order.error) body.append(line('Last error', order.error));
    if (order.email) {
      const link = document.createElement('a');
      link.href = `${boot.errorsBase}customer=${encodeURIComponent(order.email)}`;
      link.textContent = 'SIP errors for this customer';
      body.append(link);
    }
    openDrawer('order-drawer');
  }

  document.querySelectorAll('#orders-table tbody tr.order-row').forEach((row) => {
    row.addEventListener('click', () => openOrder(Number(row.getAttribute('data-index'))));
    row.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openOrder(Number(row.getAttribute('data-index')));
      }
    });
  });

  qInput?.addEventListener('input', applyFilter);
  statusInput?.addEventListener('change', applyFilter);
  testsInput?.addEventListener('change', () => testsInput.form?.requestSubmit());
  document.getElementById('open-stopped')?.addEventListener('click', () => openDrawer('stopped-drawer'));
  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => closeDrawer(el.getAttribute('data-close')));
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeDrawer('order-drawer');
      closeDrawer('stopped-drawer');
    }
  });
  applyFilter();
})();
