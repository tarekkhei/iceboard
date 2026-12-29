(function () {
  const json = (url, options) => fetch(url, Object.assign({
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' }
  }, options)).then(async (res) => {
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || body.message || ('HTTP ' + res.status));
    return body;
  });

  function money(cents) {
    return (Number(cents || 0) / 100).toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });
  }

  const accessRoot = document.getElementById('access-list');
  const accessQuery = document.getElementById('access-q');
  const accessState = document.getElementById('access-state');
  if (accessRoot && accessQuery && accessState) {
    const apply = () => {
      const needle = accessQuery.value.trim().toLowerCase();
      const state = accessState.value;
      let shown = 0;
      accessRoot.querySelectorAll('[data-grant]').forEach((card) => {
        const matchState = !state || card.getAttribute('data-state') === state;
        const matchText = !needle || (card.getAttribute('data-search') || '').includes(needle);
        const visible = matchState && matchText;
        card.hidden = !visible;
        if (visible) shown += 1;
      });
      const count = document.getElementById('access-count');
      if (count) count.textContent = shown + ' shown';
    };
    accessQuery.addEventListener('input', apply);
    accessState.addEventListener('change', apply);
  }

  document.querySelectorAll('[data-access]').forEach((button) => {
    button.addEventListener('click', () => {
      const approved = button.getAttribute('data-access') === 'approve';
      if (!approved && !window.confirm('Revoke marketplace access for this account? Their console closes on their next visit.')) return;
      button.disabled = true;
      json('/api/portal/marketplace/access', {
        method: 'POST',
        body: JSON.stringify({ accountId: button.getAttribute('data-account'), approved })
      }).then(() => window.location.reload()).catch((err) => {
        button.disabled = false;
        window.alert(err.message);
      });
    });
  });

  document.querySelectorAll('[data-sandbox]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const extra = Number(form.elements.extraCalls.value);
      if (!window.confirm('Grant ' + extra + ' extra sandbox calls this month? A grant can\'t be taken back.')) return;
      const button = form.querySelector('button');
      button.disabled = true;
      json('/api/portal/marketplace/sandbox-extension', {
        method: 'POST',
        body: JSON.stringify({ accountId: form.getAttribute('data-account'), extraCalls: extra })
      }).then(() => window.location.reload()).catch((err) => {
        button.disabled = false;
        window.alert(err.message);
      });
    });
  });

  document.querySelectorAll('[data-broadworks]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const input = form.elements.broadworksEnterprise;
      const value = input.value.trim();
      if (!value && input.defaultValue && !window.confirm('Unlink this account from BroadWorks enterprise ' + input.defaultValue + '?')) return;
      const button = form.querySelector('button');
      button.disabled = true;
      json('/api/portal/marketplace/access', {
        method: 'POST',
        body: JSON.stringify({ accountId: form.getAttribute('data-account'), broadworksEnterprise: value })
      }).then(() => window.location.reload()).catch((err) => {
        button.disabled = false;
        window.alert(err.message);
      });
    });
  });

  const confirmRoot = document.getElementById('billing-confirm');
  const confirmBtn = document.getElementById('billing-confirm-go');
  const billingBoot = document.getElementById('billing-actions');
  if (!confirmRoot || !confirmBtn || !billingBoot || !window.bootstrap) return;
  let actions = {};
  try { actions = JSON.parse(billingBoot.textContent || '{}'); } catch { actions = {}; }
  let pending = null;
  const modal = new window.bootstrap.Modal(confirmRoot);

  function openConfirm(action) {
    const spec = actions[action.key];
    if (!spec) return;
    pending = { key: action.key, email: action.email || '' };
    document.getElementById('billing-confirm-title').textContent = spec.title;
    document.getElementById('billing-confirm-month').textContent = spec.month;
    const accounts = (spec.accounts || []).filter((row) => !action.email || row.email === action.email);
    const amount = accounts.reduce((sum, row) => sum + (Number(row.cents) || 0), 0);
    document.getElementById('billing-confirm-amount').textContent = money(amount);
    const list = document.getElementById('billing-confirm-accounts');
    list.innerHTML = '';
    accounts.forEach((row) => {
      const item = document.createElement('li');
      item.textContent = row.email + ' · ' + money(row.cents);
      list.appendChild(item);
    });
    document.getElementById('billing-confirm-empty').hidden = accounts.length > 0;
    confirmBtn.disabled = accounts.length === 0;
    confirmBtn.textContent = spec.confirm || 'Post';
    modal.show();
  }

  document.querySelectorAll('[data-bill-action]').forEach((button) => {
    button.addEventListener('click', () => openConfirm({
      key: button.getAttribute('data-bill-action'),
      email: button.getAttribute('data-email') || ''
    }));
  });

  function postBilling(action) {
    const spec = actions[action.key];
    if (!spec || confirmBtn.disabled) return Promise.resolve();
    const body = { month: spec.month };
    if (action.email) body.email = action.email;
    confirmBtn.disabled = true;
    return json(spec.url, { method: 'POST', body: JSON.stringify(body) })
      .then(() => window.location.reload())
      .catch((err) => {
        confirmBtn.disabled = false;
        window.alert(err.message);
      });
  }

  confirmBtn.addEventListener('click', () => postBilling(pending));

  const linkForm = document.getElementById('bill-account');
  if (linkForm) {
    linkForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const message = document.getElementById('bill-account-msg');
      json('/api/portal/marketplace/billing/account', {
        method: 'POST',
        body: JSON.stringify({
          email: linkForm.elements.email.value,
          mindAccount: linkForm.elements.mindAccount.value
        })
      }).then(() => window.location.reload()).catch((err) => {
        if (message) message.textContent = err.message;
      });
    });
  }
})();
