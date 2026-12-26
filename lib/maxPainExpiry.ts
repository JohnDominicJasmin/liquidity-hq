/* Row 223: the expiry a max pain number belongs to, named wherever the number is said. Deribit settles at 08:00 UTC, so the contract's
   date is the UTC date. AI text is English: "27 Dec 2026". */
export function maxPainExpiryText(expiryMs: number | null | undefined): string | null {
  if (expiryMs == null || !Number.isFinite(expiryMs)) return null;
  return new Date(expiryMs).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
