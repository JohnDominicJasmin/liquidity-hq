/* ONE FILE TO A BACKBLAZE B2 BUCKET WITH A WRITE-ONLY KEY (the second backup copy). B2's native API: authorize with the key (Basic keyId:applicationKey), get an
 * upload URL for the bucket the key is limited to, upload the bytes with their SHA-1. A key with only writeFiles can do these three and nothing else: it cannot
 * list, read or delete. Returns the provider's file id and size, or an error reason; never throws. */
import { createHash } from 'node:crypto';

const AUTH_URL = 'https://api.backblazeb2.com/b2api/v3/b2_authorize_account';

export async function uploadToB2(i: { keyId: string; appKey: string; bucket: string; name: string; body: Buffer; timeoutMs?: number }): Promise<{ ok: true; fileId: string; bytes: number } | { ok: false; reason: string }> {
  const t = i.timeoutMs ?? 20_000;
  try {
    const auth = await fetch(AUTH_URL, { headers: { Authorization: `Basic ${Buffer.from(`${i.keyId}:${i.appKey}`).toString('base64')}` }, signal: AbortSignal.timeout(t) });
    if (!auth.ok) return { ok: false, reason: `authorize ${auth.status}` };
    const a = await auth.json() as { authorizationToken?: string; apiInfo?: { storageApi?: { apiUrl?: string; allowed?: { buckets?: Array<{ id?: string; name?: string }> } } } };
    const api = a.apiInfo?.storageApi;
    const bucketId = api?.allowed?.buckets?.find(b => b.name === i.bucket)?.id;
    if (!a.authorizationToken || !api?.apiUrl || !bucketId) return { ok: false, reason: 'the key is not limited to the named bucket' };
    const up = await fetch(`${api.apiUrl}/b2api/v3/b2_get_upload_url`, { method: 'POST', headers: { Authorization: a.authorizationToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ bucketId }), signal: AbortSignal.timeout(t) });
    if (!up.ok) return { ok: false, reason: `upload url ${up.status}` };
    const u = await up.json() as { uploadUrl?: string; authorizationToken?: string };
    if (!u.uploadUrl || !u.authorizationToken) return { ok: false, reason: 'no upload url' };
    const res = await fetch(u.uploadUrl, {
      method: 'POST',
      headers: { Authorization: u.authorizationToken, 'X-Bz-File-Name': encodeURIComponent(i.name), 'Content-Type': 'application/octet-stream', 'X-Bz-Content-Sha1': createHash('sha1').update(i.body).digest('hex'), 'Content-Length': String(i.body.length) },
      body: new Uint8Array(i.body),
      signal: AbortSignal.timeout(t * 3),
    });
    if (!res.ok) return { ok: false, reason: `upload ${res.status}` };
    const f = await res.json() as { fileId?: string; contentLength?: number };
    return { ok: true, fileId: String(f.fileId ?? ''), bytes: Number(f.contentLength ?? i.body.length) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.name : 'unknown' };
  }
}
