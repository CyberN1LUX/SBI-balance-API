const BALANCE_RE = /Available\s+Balance\s+in\s+A\/c\s+([^\s:]+)\s*:\s*Rs\.?\s*\*?\s*([\d,]+(?:\.\d{1,2})?)\s*\*?/i;
const TX_RE = /^(\d{2}\/\d{2}\/\d{4})(?:\s*,\s*(\d{1,2}:\d{2}(?::\d{2})?))?\s*:\s*([\d,]+(?:\.\d{1,2})?)\s*(DR|CR)\s*[, ]?\s*(.*)$/i;

/**
 * Parses SBI balance text such as:
 * "Dear Customer,\n\nAvailable Balance in A/c xxx888: Rs. *0.00*"
 */
export function parseBalance(text) {
  if (typeof text !== 'string') return null;
  const match = text.match(BALANCE_RE);
  if (!match) return null;
  return {
    account: match[1],
    balance: match[2].replace(/,/g, ''),
    rawLine: match[0],
  };
}

/**
 * Parses SBI mini statement text such as:
 * "25/12/2026, 21:44\nAvailable Balance in A/c xxx888: Rs. 0.00\n24/12/2026: 626.03 DR,BY TRFR"
 */
export function parseStatement(text) {
  if (typeof text !== 'string') return null;
  const balance = parseBalance(text);
  const transactions = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = line.match(TX_RE);
    if (!match) continue;
    transactions.push({
      date: match[1],
      ...(match[2] ? { time: match[2] } : {}),
      amount: match[3].replace(/,/g, ''),
      type: match[4].toUpperCase(),
      narration: (match[5] || '').trim(),
    });
  }
  if (!balance && transactions.length === 0) return null;
  return {
    account: balance?.account ?? null,
    balance: balance?.balance ?? null,
    transactions,
    statement: text.trim(),
  };
}

export function isStatementText(text) {
  return Boolean(parseStatement(text));
}

export function isBalanceText(text) {
  return Boolean(parseBalance(text));
}
