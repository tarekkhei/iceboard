'use strict';

/**
 * Port of AccountExclusionQueryBuilder. Active CONTAINS patterns come from the
 * JSON rules file. :p_include_test_accounts = 1 bypasses them.
 */
const ParameterName = 'p_include_test_accounts';
const Marker = '/*__ACCOUNT_EXCLUSION__*/';
const PatternParameterPrefix = 'p_excl_';

function isSupported(matchType) {
  return String(matchType || '').trim().toLowerCase() === 'contains';
}

function apply(sql, accountAlias = 'a') {
  if (!sql || !String(sql).trim()) return sql;
  if (sql.includes(Marker) || sql.toLowerCase().includes(':' + ParameterName)) return sql;
  const placeholder = `\n  ${Marker}:${accountAlias}\n`;
  const insertAt = findInsertIndex(sql);
  return insertAt >= 0
    ? sql.slice(0, insertAt) + placeholder + sql.slice(insertAt)
    : sql.trimEnd() + placeholder;
}

function expand(sql, activeContainsPatterns) {
  if (!sql || !sql.includes(Marker)) return sql;
  let result = sql;
  while (true) {
    const start = result.indexOf(Marker);
    if (start < 0) break;
    let alias = 'a';
    let end = start + Marker.length;
    if (end < result.length && result[end] === ':') {
      let aliasEnd = end + 1;
      while (aliasEnd < result.length && /[A-Za-z0-9_]/.test(result[aliasEnd])) aliasEnd += 1;
      alias = result.slice(end + 1, aliasEnd);
      end = aliasEnd;
    }
    result = result.slice(0, start) + buildPredicate(activeContainsPatterns, alias) + result.slice(end);
  }
  return result;
}

function buildPredicate(activeContainsPatterns, accountAlias = 'a') {
  const patterns = uniquePatterns(activeContainsPatterns);
  if (patterns.length === 0) {
    return `\n  AND (NVL(:${ParameterName}, 0) = 1 OR 1 = 1)`;
  }
  const lines = ['', '  AND (', `        NVL(:${ParameterName}, 0) = 1`, '        OR NOT ('];
  patterns.forEach((pattern, i) => {
    if (i > 0) lines.push('             OR');
    lines.push(`            ${patternMatchClause(PatternParameterPrefix + i, accountAlias)}`);
  });
  lines.push('        )');
  return lines.join('\n') + '\n      )';
}

function buildExcludedAccountsCountSql(activeContainsPatterns) {
  const patterns = uniquePatterns(activeContainsPatterns);
  if (patterns.length === 0) return 'SELECT 0 AS CNT FROM dual';
  const likes = patterns.map((_, i) => patternMatchClause(PatternParameterPrefix + i, 'a')).join('\n             OR ');
  return `
SELECT COUNT(DISTINCT a.id) AS CNT
FROM accounts a
WHERE a.providercode = :p_provider
  AND (
             ${likes}
      )`;
}

function normalizeContainsPatterns(rules) {
  const seen = new Set();
  const out = [];
  for (const rule of rules || []) {
    const pattern = Array.isArray(rule) ? rule[0] : (rule.pattern ?? rule.Pattern);
    const matchType = Array.isArray(rule) ? rule[1] : (rule.matchType ?? rule.MatchType);
    const active = Array.isArray(rule) ? rule[2] : (rule.isActive ?? rule.IsActive);
    if (!active) continue;
    if (!isSupported(matchType)) continue;
    const text = String(pattern || '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

function patternMatchClause(parameterName, accountAlias) {
  return `(
              UPPER(NVL(${accountAlias}.accountname, CHR(0))) LIKE '%' || UPPER(:${parameterName}) || '%'
              OR UPPER(NVL(${accountAlias}.code, CHR(0))) LIKE '%' || UPPER(:${parameterName}) || '%'
              OR EXISTS (
                  SELECT 1
                  FROM acctcontacts cx
                  WHERE cx.accountid = ${accountAlias}.id
                    AND UPPER(TRIM(NVL(cx.firstname, '') || ' ' || NVL(cx.middlename, '') || ' ' || NVL(cx.lastname, '')))
                        LIKE '%' || UPPER(:${parameterName}) || '%'
              )
            )`;
}

function uniquePatterns(patterns) {
  const seen = new Set();
  const out = [];
  for (const raw of patterns || []) {
    const text = String(raw || '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

function findInsertIndex(sql) {
  const ranked = indexOfLineStart(sql, ') ranked');
  if (ranked >= 0) return ranked;
  const groupBy = indexOfLineStart(sql, 'GROUP BY');
  if (groupBy >= 0) return groupBy;
  const orderBy = indexOfLineStart(sql, 'ORDER BY');
  if (orderBy >= 0) return orderBy;
  return -1;
}

function indexOfLineStart(sql, token) {
  const idx = sql.toLowerCase().lastIndexOf(token.toLowerCase());
  if (idx < 0) return -1;
  let at = idx;
  while (at > 0 && (sql[at - 1] === ' ' || sql[at - 1] === '\t')) at -= 1;
  return at;
}

module.exports = {
  ParameterName,
  Marker,
  PatternParameterPrefix,
  apply,
  expand,
  buildPredicate,
  buildExcludedAccountsCountSql,
  normalizeContainsPatterns,
  isSupported
};
