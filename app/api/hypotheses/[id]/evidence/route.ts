import { readJsonCapped, BODY_CAPS } from '@/lib/requestBody';
import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { T } from '@/lib/tables';
import { TEXT_LIMITS, limitRefusal } from '@/lib/ownRowLimits';
import { getUserCompat } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { bearerToken } from '@/lib/bearerToken';
import { sealUndo, openUndo } from '@/lib/undoSeal';

function sb(token: string) {
  return userClient(token);
}

function auth(req: NextRequest) {
  return bearerToken(req.headers) ?? '';
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = auth(req);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data: authData } = await getUserCompat(token);
  if (!authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const { data, error } = await sb(token)
    .from(T.hypothesis_evidence)
    .select('*')
    .eq('hypothesis_id', id)
    .eq('user_id', authData.user.id)
    .order('created_at', { ascending: false });

  if (error) return apiError('hypotheses/[id]/evidence', error);
  return NextResponse.json({ evidence: data ?? [] });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = auth(req);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data: authData } = await getUserCompat(token);
  const userId = authData.user?.id;
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;

  // Verify the target hypothesis actually belongs to the caller before
  // attaching evidence to it. RLS on hypothesis_evidence only scopes by the
  // evidence row's OWN user_id (which is always the caller's own id here),
  // so without this check a caller could attach their own evidence to
  // someone else's hypothesis just by guessing/enumerating its id.
  const { data: hyp, error: hypErr } = await sb(token)
    .from(T.hypotheses)
    .select('id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (hypErr) return apiError('hypotheses/[id]/evidence', hypErr);
  if (!hyp) return NextResponse.json({ error: 'Hypothesis not found' }, { status: 404 });

  const capped = await readJsonCapped(req, BODY_CAPS.evidence);
  if (capped.tooLarge) return NextResponse.json({ error: 'Request body too large' }, { status: 413 });
  const body = (capped.value ?? {}) as {
    type?: string;
    content?: string;
    source?: string;
  };

  /* typeof first, as on the hypothesis POST (PM audit B12). */
  if (typeof body.content !== 'string' || !body.content.trim() || typeof body.type !== 'string' || !body.type
      || (body.source != null && typeof body.source !== 'string')) {
    return NextResponse.json({ error: 'type and content are required' }, { status: 400 });
  }
  if (!['supporting','against','neutral'].includes(body.type)) {
    return NextResponse.json({ error: 'type must be supporting, against, or neutral' }, { status: 400 });
  }
  if (body.content.length > TEXT_LIMITS.evidenceContent || (body.source?.length ?? 0) > TEXT_LIMITS.evidenceSource) {
    return NextResponse.json({ error: 'TOO_LONG', message: `Evidence up to ${TEXT_LIMITS.evidenceContent} characters, source up to ${TEXT_LIMITS.evidenceSource}.` }, { status: 400 });
  }

  const { data, error } = await sb(token)
    .from(T.hypothesis_evidence)
    .insert({
      hypothesis_id: id,
      user_id: userId,
      type: body.type,
      content: body.content.trim(),
      source: body.source?.trim() || null,
    })
    .select()
    .single();

  if (error) {
    const refusal = limitRefusal(error);
    if (refusal) return NextResponse.json({ error: refusal.error, message: refusal.message }, { status: refusal.status });
    return apiError('hypotheses/[id]/evidence', error);
  }
  return NextResponse.json({ evidence: data }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const token = auth(req);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data: authData } = await getUserCompat(token);
  if (!authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const evidenceId = req.nextUrl.searchParams.get('evidenceId');
  if (!evidenceId) return NextResponse.json({ error: 'evidenceId required' }, { status: 400 });

  /* Same fix as the parent route's DELETE, found by the same sweep. .eq('user_id')
     is the ownership filter, so deleting somebody else's evidence row matches
     zero rows - and PostgREST calls that success. Not reported by QA; found by
     grepping every .delete() in app/api after they caught the hypotheses one. */
  const { data, error } = await sb(token)
    .from(T.hypothesis_evidence)
    .delete()
    .eq('id', evidenceId)
    .eq('user_id', authData.user.id)
    .select('id, hypothesis_id, user_id, type, content, source, created_at');
  if (error) return apiError('hypotheses/[id]/evidence', error);
  if (!data?.length) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  /* THE UNDO (PM, 2026-12-26): the page sends this delete at once, and its Undo sends the row back through PATCH below. The row comes back sealed (lib/undoSeal.ts),
     so the browser cannot change what is put back; null when the server has no key (the Undo then says it could not undo). */
  return NextResponse.json({ ok: true, restore: sealUndo('evidence', data[0] as Record<string, unknown>) });
}

/* PUTS BACK EVIDENCE THE DELETE ABOVE REMOVED, from its sealed value: within a minute, for the account that deleted it, onto the same hypothesis, which must still be
   the caller's. Same id and time, so it returns to its place. A value used twice fails on the id (the row is already back), so it works once. Anything else is 409. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = auth(req);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data: authData } = await getUserCompat(token);
  const userId = authData.user?.id;
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  const capped = await readJsonCapped(req, BODY_CAPS.evidence);
  if (capped.tooLarge) return NextResponse.json({ error: 'Request body too large' }, { status: 413 });
  const row = openUndo('evidence', (capped.value as { restore?: unknown } | null)?.restore);
  if (!row || row.user_id !== userId || row.hypothesis_id !== id || typeof row.id !== 'string' || typeof row.content !== 'string' || typeof row.type !== 'string') {
    return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });
  }
  const { data: hyp, error: hypErr } = await sb(token).from(T.hypotheses).select('id').eq('id', id).eq('user_id', userId).maybeSingle();
  if (hypErr) return apiError('hypotheses/[id]/evidence', hypErr);
  if (!hyp) return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });

  const { data, error } = await sb(token)
    .from(T.hypothesis_evidence)
    .insert({ id: row.id, hypothesis_id: id, user_id: userId, type: row.type, content: row.content, source: typeof row.source === 'string' ? row.source : null, created_at: typeof row.created_at === 'string' ? row.created_at : undefined })
    .select()
    .single();
  if (error) {
    if (error.code === '23505') return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });   // already back
    const refusal = limitRefusal(error);
    if (refusal) return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });
    return apiError('hypotheses/[id]/evidence', error);
  }
  return NextResponse.json({ ok: true, evidence: data });
}
