'use strict';

const fs = require('fs');
const path = require('path');
const { normalizeContainsPatterns, isSupported } = require('./oracle/exclusion-builder');

const DEFAULTS = ['TEST', 'DEMO', 'QA', 'TRAINING', 'SAMPLE', 'DUMMY'];

function nowIso() {
  return new Date().toISOString();
}

function defaultRules() {
  const now = nowIso();
  return DEFAULTS.map((pattern, i) => ({
    id: i + 1,
    pattern,
    matchType: 'CONTAINS',
    isActive: true,
    description: `Exclude names containing ${pattern}`,
    createdBy: 'DASHBOARD',
    createdDate: now,
    lastUpdated: now
  }));
}

function createExclusionStore(filePath) {
  let chain = Promise.resolve();
  function lock(work) {
    const run = chain.then(work, work);
    chain = run.then(() => undefined, () => undefined);
    return run;
  }

  function ensure() {
    if (fs.existsSync(filePath)) return;
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(defaultRules(), null, 2));
  }

  function readAll() {
    ensure();
    const text = fs.readFileSync(filePath, 'utf8');
    if (!text.trim()) return [];
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [];
  }

  function writeAll(rules) {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(rules, null, 2));
  }

  function activePatterns() {
    return normalizeContainsPatterns(readAll());
  }

  return {
    getActiveContainsPatterns() {
      return activePatterns();
    },
    async search({ search, isActive, page = 1, pageSize = 50 } = {}) {
      return lock(async () => {
        let rules = readAll();
        if (search && String(search).trim()) {
          const q = String(search).trim().toLowerCase();
          rules = rules.filter((r) => r.pattern.toLowerCase().includes(q)
            || String(r.description || '').toLowerCase().includes(q));
        }
        if (isActive != null) rules = rules.filter((r) => r.isActive === isActive);
        rules.sort((a, b) => a.pattern.localeCompare(b.pattern, undefined, { sensitivity: 'base' }) || a.id - b.id);
        const p = page < 1 ? 1 : page;
        const size = pageSize < 1 ? 50 : Math.min(pageSize, 200);
        return { items: rules.slice((p - 1) * size, (p - 1) * size + size), totalCount: rules.length, page: p, pageSize: size };
      });
    },
    async getById(id) {
      return lock(async () => readAll().find((r) => r.id === Number(id)) || null);
    },
    async create(rule) {
      return lock(async () => {
        validate(rule);
        const rules = readAll();
        const pattern = rule.pattern.trim();
        const existing = rules.find((r) => r.pattern.trim().toLowerCase() === pattern.toLowerCase());
        if (existing) return existing;
        const now = nowIso();
        const created = {
          id: rules.length === 0 ? 1 : Math.max(...rules.map((r) => Number(r.id))) + 1,
          pattern,
          matchType: normalizeMatch(rule.matchType),
          isActive: rule.isActive !== false,
          description: rule.description ? String(rule.description).trim() : null,
          createdBy: rule.createdBy && String(rule.createdBy).trim() ? String(rule.createdBy).trim() : 'DASHBOARD',
          createdDate: now,
          lastUpdated: now
        };
        rules.push(created);
        writeAll(rules);
        return created;
      });
    },
    async update(id, rule) {
      return lock(async () => {
        validate(rule);
        const rules = readAll();
        const idx = rules.findIndex((r) => r.id === Number(id));
        if (idx < 0) return null;
        rules[idx] = {
          ...rules[idx],
          pattern: rule.pattern.trim(),
          matchType: normalizeMatch(rule.matchType),
          isActive: !!rule.isActive,
          description: rule.description ? String(rule.description).trim() : null,
          lastUpdated: nowIso()
        };
        writeAll(rules);
        return rules[idx];
      });
    },
    async remove(id) {
      return lock(async () => {
        const rules = readAll();
        const next = rules.filter((r) => r.id !== Number(id));
        if (next.length === rules.length) return false;
        writeAll(next);
        return true;
      });
    },
    async setActive(id, isActive) {
      return lock(async () => {
        const rules = readAll();
        const idx = rules.findIndex((r) => r.id === Number(id));
        if (idx < 0) return null;
        rules[idx] = { ...rules[idx], isActive: !!isActive, lastUpdated: nowIso() };
        writeAll(rules);
        return rules[idx];
      });
    },
    preview(includeTestAccounts) {
      const patterns = activePatterns();
      const lines = [
        '-- Test / Demo account exclusion filter',
        '-- Fields: ACCOUNTS.ACCOUNTNAME, ACCOUNTS.CODE, ACCTCONTACTS first/middle/last name',
        '-- Match type: CONTAINS (from account-exclusion-rules.json)',
        ''
      ];
      if (includeTestAccounts) {
        lines.push('-- Status: BYPASSED', '-- Include Test / Demo Accounts is checked.', '-- Exclusion rules are NOT applied to KPIs, charts, tables, or exports.');
        if (patterns.length) {
          lines.push('', '-- Active rules (ignored while bypassed):');
          for (const p of patterns) lines.push(`--   CONTAINS '${p.replace(/'/g, "''")}'`);
        }
        return lines.join('\n');
      }
      if (!patterns.length) {
        lines.push('-- Status: NO ACTIVE RULES', '-- No accounts are excluded.');
        return lines.join('\n');
      }
      lines.push('-- Status: APPLIED (Include Test / Demo Accounts is unchecked)', '-- Active patterns:');
      for (const p of patterns) lines.push(`--   CONTAINS '${p.replace(/'/g, "''")}'`);
      lines.push('', 'AND (', '      :p_include_test_accounts = 1', '      OR NOT (');
      patterns.forEach((p, i) => {
        const lit = p.replace(/'/g, "''");
        if (i > 0) lines.push('           OR');
        lines.push(`          UPPER(NVL(a.accountname, CHR(0))) LIKE '%' || UPPER('${lit}') || '%'`);
      });
      lines.push('      )', ')');
      return lines.join('\n');
    }
  };
}

function normalizeMatch(matchType) {
  return !matchType || !String(matchType).trim() ? 'CONTAINS' : String(matchType).trim().toUpperCase();
}

function validate(rule) {
  if (!rule || !String(rule.pattern || '').trim()) {
    const error = new Error('Pattern is required.');
    error.status = 400;
    throw error;
  }
  const matchType = normalizeMatch(rule.matchType);
  if (!isSupported(matchType)) {
    const error = new Error(`Match type '${matchType}' is not supported yet. Use CONTAINS.`);
    error.status = 400;
    throw error;
  }
}

module.exports = { createExclusionStore, defaultRules };
