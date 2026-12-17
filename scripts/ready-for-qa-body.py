#!/usr/bin/env python3
"""Assemble the "Ready for QA" issue body and keep it under GitHub's 65,536-character limit.

WHY THIS EXISTS. The workflow used to append every pending PR's "How to test" text to one body, with no ceiling. The December 2026 batch had 235 PRs and the issue
call failed with "Body is too long (maximum is 65536 characters)" - which is the Ready-for-QA announcement not happening at all, the one outcome this workflow exists to
prevent. So the list of PRs is never cut; the HOW-TO TEXT is, evenly, and each cut block points to its PR.

Input files (all optional, under $WORK, default /tmp), written by the workflow's earlier step:
  head.md                  the opening lines
  prs.txt                  one PR number per line, in order
  pr/<N>.title.md          the "### #N - title" heading and the "already on qa" note
  pr/<N>.howto.md          the PR's "How to test" text (or the no-section line)
  tail.md                  merges with no PR number, direct commits, the range and the served-commit notes
Output: $WORK/body.md. The limit in characters is $BODY_LIMIT (default 64000, a margin under 65536).
"""
import os

WORK = os.environ.get('WORK', '/tmp')
LIMIT = int(os.environ.get('BODY_LIMIT', '64000'))


def rd(path):
    p = os.path.join(WORK, path)
    if not os.path.exists(p):
        return ''
    with open(p, encoding='utf-8') as f:
        return f.read()


def cut_text(text, keep):
    """The first `keep` characters of text, ended at a line break when that loses less than half of it."""
    if len(text) <= keep:
        return text
    part = text[:keep]
    nl = part.rfind('\n')
    if nl >= keep // 2:
        part = part[:nl]
    return part.rstrip()


def assemble(head, prs, titles, howtos, tail, limit):
    waiting = '## What is waiting\n\n' if prs else ''

    def heading(n):
        # the "### #N - title" line alone, without the "already on qa" note that repeats under every PR
        return titles[n].split('\n\n', 1)[0].rstrip() + '\n\n'

    def marker(n):
        return "\n\n_...cut to fit GitHub's body limit. The full steps are in #%s._\n\n" % n

    note = ("> **Some \"How to test\" text below is cut so this issue fits GitHub's size limit** (65,536 characters). "
            "Every PR is still listed; each cut block says where the full steps are. "
            "Every PR here is already on `qa`: test it there, and skip any step that says to check out its branch.\n\n")

    def build(cap, shown=None):
        """cap None = everything in full; cap = how-to characters kept per PR (compact headings); shown = list only the first N PRs."""
        parts = [head]
        if cap is not None:
            parts.append(note)
        parts.append(waiting)
        todo = prs if shown is None else prs[:shown]
        for n in todo:
            how = howtos[n].rstrip()
            if cap is None:
                parts.append(titles[n] + how + '\n\n')
            elif len(how) <= cap:
                parts.append(heading(n) + how + '\n\n')
            else:
                parts.append(heading(n) + cut_text(how, cap) + marker(n))
        if shown is not None and shown < len(prs):
            parts.append("_...and %d more PR(s) not listed here: run `git log --merges origin/staging..origin/qa` for the rest._\n\n" % (len(prs) - shown))
        parts.append(tail)
        return ''.join(parts)

    full = build(None)
    if len(full) <= limit:
        return full, None
    lo, hi = 0, max((len(h.rstrip()) for h in howtos.values()), default=0)
    best = None
    while lo <= hi:
        mid = (lo + hi) // 2
        if len(build(mid)) <= limit:
            best = mid
            lo = mid + 1
        else:
            hi = mid - 1
    if best is not None:
        return build(best), best
    # Even with every how-to cut to nothing it does not fit (hundreds of PRs): keep the head and the tail, list as many PR headings as fit.
    lo, hi, fit = 0, len(prs), 0
    while lo <= hi:
        mid = (lo + hi) // 2
        if len(build(0, mid)) <= limit:
            fit = mid
            lo = mid + 1
        else:
            hi = mid - 1
    return build(0, fit), 0


def main():
    head = rd('head.md')
    prs = [l.strip() for l in rd('prs.txt').splitlines() if l.strip()]
    titles = {n: rd('pr/%s.title.md' % n) for n in prs}
    howtos = {n: rd('pr/%s.howto.md' % n) for n in prs}
    tail = rd('tail.md')
    body, cap = assemble(head, prs, titles, howtos, tail, LIMIT)
    with open(os.path.join(WORK, 'body.md'), 'w', encoding='utf-8') as f:
        f.write(body)
    print('body: %d characters, %d PR(s)%s' % (len(body), len(prs), (', how-to text cut to %d characters each' % cap) if cap is not None else ''))


if __name__ == '__main__':
    main()
