const ZERO_DECIMAL_CURRENCIES = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'JPY',
  'KMF',
  'KRW',
  'MGA',
  'PYG',
  'RWF',
  'UGX',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
]);

export function roundCurrencyAmount(amount: number): number {
  return Math.round((Number(amount) || 0) * 100) / 100;
}

export function toMinorUnits(amount: number, currency: string): number {
  const code = (currency || 'USD').toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) {
    return Math.round(amount);
  }
  return Math.round(amount * 100);
}

export function fromMinorUnits(amountMinor: number, currency: string): number {
  const code = (currency || 'USD').toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) {
    return Math.round(amountMinor);
  }
  return roundCurrencyAmount(amountMinor / 100);
}
