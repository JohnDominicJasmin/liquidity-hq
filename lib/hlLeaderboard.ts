/* Reads the Hyperliquid leaderboard without holding it. The file is one undocumented JSON of about 40 MB; this reads the body in chunks, cuts out one
 * row at a time, keeps two fields of each and only the largest `keep` accounts. Pure (no network, no database) so a test can feed it a stream. */
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export interface Account { address: string; balance: number }

/** The largest `keep` accounts of a leaderboard body, read in chunks. Accepts `{"leaderboardRows":[...]}` or a bare array. `rows` counts every usable row. */
export async function topLeaderboard(body: ReadableStream<Uint8Array>, keep: number): Promise<{ top: Account[]; rows: number }> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let top: Account[] = [];
  let rows = 0;
  let depth = 0, rowDepth = 0, inStr = false, esc = false, buf: string | null = null;
  const take = (text: string) => {
    try {
      const r = JSON.parse(text) as { ethAddress?: unknown; accountValue?: unknown };
      const balance = Number(r.accountValue);
      if (typeof r.ethAddress === 'string' && ADDRESS.test(r.ethAddress) && Number.isFinite(balance) && balance > 0) {
        top.push({ address: r.ethAddress.toLowerCase(), balance });
        rows += 1;
        if (top.length > keep * 2) top = top.sort((a, b) => b.balance - a.balance).slice(0, keep);
      }
    } catch { /* a row that does not parse is not a row */ }
  };
  for (;;) {
    const { value, done } = await reader.read();
    const chunk = done ? dec.decode() : dec.decode(value, { stream: true });
    let from = 0;
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') { inStr = true; continue; }
      if (c === '{' || c === '[') {
        if (depth === 0 && rowDepth === 0) rowDepth = c === '[' ? 2 : 3; // a bare array: rows are its objects (depth 2); an object: rows sit one array deeper (depth 3)
        depth += 1;
        if (c === '{' && depth === rowDepth && buf === null) { buf = ''; from = i; }
      } else if (c === '}' || c === ']') {
        if (c === '}' && depth === rowDepth && buf !== null) { take(buf + chunk.slice(from, i + 1)); buf = null; }
        depth -= 1;
      }
    }
    if (buf !== null) { buf += chunk.slice(from); from = 0; }
    if (done) break;
  }
  return { top: top.sort((a, b) => b.balance - a.balance).slice(0, keep), rows };
}
