export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

let runtimeFiscalLocale = 'en-US';
let runtimeFiscalCurrency = 'USD';

export function setRuntimeFiscalFormat(locale?: string, currency?: string) {
  if (locale && locale.trim()) runtimeFiscalLocale = locale.trim();
  if (currency && currency.trim()) runtimeFiscalCurrency = currency.trim().toUpperCase();
}

export function getRuntimeFiscalFormat(): { locale: string; currency: string } {
  return { locale: runtimeFiscalLocale, currency: runtimeFiscalCurrency };
}

export function formatCurrency(amount: number, currencyOverride?: string, localeOverride?: string): string {
  const n = Number(amount) || 0;
  const locale = localeOverride || runtimeFiscalLocale;
  const currency = currencyOverride || runtimeFiscalCurrency;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: Math.abs(n) >= 1000 && Number.isInteger(n) ? 0 : 2,
    }).format(n);
  } catch {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2,
    }).format(n);
  }
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(runtimeFiscalLocale || 'en-US').format(Number(value) || 0);
}

export function formatDateShort(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function getInitials(name?: string | null): string {
  if (!name) return 'AT';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}
