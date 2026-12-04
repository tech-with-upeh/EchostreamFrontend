/**
 * Money is stored and sent as integer minor units of its currency
 * (kobo for NGN, cents for USD). Never do arithmetic on formatted strings and
 * never treat the API's `amount_minor` as major units.
 */

const CURRENCY_EXPONENTS: Record<string, number> = {
  USD: 2,
  NGN: 2,
  EUR: 2,
  GBP: 2,
  CAD: 2,
  AUD: 2,
  JPY: 0,
};

export function currencyExponent(currency: string | null | undefined): number {
  return CURRENCY_EXPONENTS[(currency ?? "USD").toUpperCase()] ?? 2;
}

export function minorToMajor(
  amountMinor: number | null | undefined,
  currency: string | null | undefined,
): number {
  if (amountMinor == null) return 0;
  return amountMinor / 10 ** currencyExponent(currency);
}

export function formatMinorUnits(
  amountMinor: number | null | undefined,
  currency: string | null | undefined,
  locale = "en-US",
): string {
  const code = (currency ?? "USD").toUpperCase();
  const value = minorToMajor(amountMinor, code);
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: currencyExponent(code),
    }).format(value);
  } catch {
    return `${code} ${value.toFixed(currencyExponent(code))}`;
  }
}
