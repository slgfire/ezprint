/** Verifies the check digit shared by EAN-8, UPC-A, EAN-13, and GTIN-14. */
export function isGtin(value: string) {
  if (!/^(?:\d{8}|\d{12,14})$/.test(value) || /^0+$/.test(value)) return false;
  const digits = [...value.padStart(14, '0')].map(Number);
  const sum = digits.slice(0, 13).reduce((total, digit, index) => total + digit * (index % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === digits[13];
}

/**
 * Returns one spelling per product: the same number is printed as UPC-A with 12 and as EAN-13 with 13 digits.
 * Anything else is rejected. Boxes also carry batch and shipping codes, which differ between boxes of the same
 * filament and would therefore never be recognized again.
 */
export function normalizeBarcode(value: string): string | null {
  const digits = value.replace(/[\s-]/g, '');
  if (!isGtin(digits)) return null;
  return digits.length === 8 ? digits : digits.padStart(14, '0').replace(/^0(?=\d{13}$)/, '');
}
