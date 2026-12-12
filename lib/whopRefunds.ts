/* The payment a stored refund or dispute event is about, read defensively: the body shapes of these events have not been recorded here yet, so three places are tried (`data.payment.id`, `data.payment_id`, and
 * `data.id` when it is itself a payment id) and anything else is null, which the /ops list counts as "could not be matched" and never hides. */
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const obj = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export function paymentIdOfRefundEvent(body: unknown): string | null {
  const data = obj(obj(body)?.data);
  const fromPayment = str(obj(data?.payment)?.id);
  if (fromPayment) return fromPayment;
  const direct = str(data?.payment_id);
  if (direct) return direct;
  const own = str(data?.id);
  return own && own.startsWith('pay_') ? own : null;
}
