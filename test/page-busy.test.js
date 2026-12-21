'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { isInPageHash } = require('../public/js/page-busy');

test('in-page hash links do not count as a full navigation', () => {
  assert.equal(isInPageHash('#sn-queue', '/portal/servicenow'), true);
  assert.equal(isInPageHash('#sn-daily', '/portal/servicenow'), true);
  assert.equal(isInPageHash('#sn-overview', '/portal/servicenow?interval=day'), true);
  assert.equal(isInPageHash('/portal/servicenow#sn-queue', '/portal/servicenow'), true);
  assert.equal(isInPageHash('/portal/servicenow?interval=week#sn-daily', '/portal/servicenow?interval=week'), true);
  assert.equal(isInPageHash('/portal/orders', '/portal/servicenow'), false);
  assert.equal(isInPageHash('/portal/servicenow#sn-queue', '/portal/orders'), false);
  assert.equal(isInPageHash('/dashboard', '/dashboard'), false);
  assert.equal(isInPageHash('', '/portal/servicenow'), false);
});

test('the nav click handler skips the busy overlay for hash links', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app.js'), 'utf8');
  const click = source.slice(source.indexOf('document.querySelectorAll("a.nav-link, a.nav-sublink")'));
  assert.match(click, /inPageHash\(link\)/);
  const guard = click.indexOf('if (inPageHash(link))');
  const busy = click.indexOf('overlay?.classList.remove("d-none")');
  assert.ok(guard >= 0 && busy > guard);
  assert.match(click, /return;/);
});
