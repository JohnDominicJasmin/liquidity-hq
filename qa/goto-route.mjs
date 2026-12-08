/* ONE navigation step for the measuring tools (#1413). Six tools listed /refund while it answered a redirect to /terms, and filed the Terms page's numbers under "Refunds".
 * A tool must not measure one page under another page's name. Not a ban on redirects: the ones the site means to have are listed here. */
export const INTENDED_REDIRECTS = Object.freeze({
  '/prices': '/markets', // cut as a duplicate page
});

const trim = (p) => (p.length > 1 ? p.replace(/\/+$/, '') : p);

/** page.goto, then refuse a page other than the one asked for. Returns goto's response. */
export async function gotoRoute(page, url, options) {
  const response = await page.goto(url, options);
  const asked = trim(new URL(url).pathname);
  const got = trim(new URL(page.url()).pathname);
  const expected = INTENDED_REDIRECTS[asked] ?? asked;
  if (got !== expected) throw new Error(`asked for ${asked} and landed on ${got}: not measured, so ${got} is never reported as ${asked}`);
  return response;
}
