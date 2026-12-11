'use strict';

function escapeCell(value) {
  if (value == null || value === '') return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function toCsv(headers, rows) {
  const lines = [headers.join(',')];
  for (const row of rows) lines.push(row.map(escapeCell).join(','));
  return `\uFEFF${lines.join('\n')}\n`;
}

function sendCsv(res, filename, headers, rows, { excel = false } = {}) {
  const name = excel ? filename.replace(/\.csv$/i, '.xlsx') : filename;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(toCsv(headers, rows));
}

module.exports = { escapeCell, toCsv, sendCsv };
