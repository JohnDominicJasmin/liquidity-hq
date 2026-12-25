'use client';
import { useState, useEffect } from 'react';
import { SECRETS, Secret } from '@/lib/secrets';
import { SECRET_LABEL_KEYS, framedPlayText } from '@/lib/secretsLabels';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';
import PageHint from '@/components/PageHint';
import { useAuth } from '@/components/AuthProvider';
import { PLAYS_NAME } from '@/lib/accountStorage';
import { adoptIntoAccount, useAccountNotes } from '@/lib/useAccountNotes';
import { useKeptChoice, useKeptText } from '@/lib/useKeptChoice';

type Cat = 'all' | 'hunt' | 'time' | 'trap' | 'psych' | 'fav';

const CAT_LABEL_KEYS: Record<string, LabelKey> = {
  hunt: 'PLAYBOOK_CAT_HUNT', time: 'PLAYBOOK_CAT_TIME', trap: 'PLAYBOOK_CAT_TRAP', psych: 'PLAYBOOK_CAT_PSYCH',
};
const CAT_CLS: Record<string, string>    = { hunt: 'cat-hunt', time: 'cat-time', trap: 'cat-trap', psych: 'cat-psych' };
/** Starred plays of a visitor who is not signed in, and where every star lived before 142cm. */
const DEVICE_STARS = 'pb-favs';

function deviceStars(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(DEVICE_STARS) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

export default function LiquidityPlaybook() {
  const { t }                = useLabels();
  // V10 (navigation plan): the search, category or range picked stays when the visitor comes back (lib/useKeptChoice.ts).
  const [query, setQuery]   = useKeptText('playbook-query');
  const [cat, setCat]       = useKeptChoice<Cat>('playbook-cat', 'all', ['all', 'hunt', 'time', 'trap', 'psych', 'fav']);
  const { user }            = useAuth();
  const [local, setLocal]   = useState<number[]>([]);

  /* 142cm: signed in, the stars are saved to the account. The ones starred in this browser before are added to it once. This runs BEFORE the account list is read
     (effects run in the order written), so they are part of that read. */
  useEffect(() => {
    if (!user?.id) { setLocal(deviceStars()); return; }
    const old = deviceStars();
    if (old.length === 0) return;
    adoptIntoAccount('plays', PLAYS_NAME, user.id, old.map(n => ({ id: String(n) })));
    try { localStorage.removeItem(DEVICE_STARS); } catch { /* storage blocked */ }
  }, [user?.id]);
  const { notes, save, saveFailed, retry } = useAccountNotes<{ id: string }>('plays', PLAYS_NAME, user?.id);
  const favs = user ? notes.map(n => Number(n.id)) : local;

  const toggleFav = (n: number) => {
    if (user) {
      save(favs.includes(n) ? notes.filter(x => x.id !== String(n)) : [...notes, { id: String(n) }]);
      return;
    }
    const next = local.includes(n) ? local.filter(x => x !== n) : [...local, n];
    setLocal(next);
    try { localStorage.setItem(DEVICE_STARS, JSON.stringify(next)); } catch { /* storage blocked */ }
  };

  // The name and text a visitor reads are the translated ones, and so is what the search looks through.
  const nameOf = (s: Secret) => { const k = SECRET_LABEL_KEYS[s.n]; return k ? t(k.name) : s.name; };
  const textOf = (s: Secret) => { const k = SECRET_LABEL_KEYS[s.n]; return framedPlayText(s.n, k ? t(k.text) : s.text, t('PLAYBOOK_FRAMING')); };

  const filtered = SECRETS.filter(s => {
    const mc = cat === 'all' || (cat === 'fav' ? favs.includes(s.n) : s.cat === cat);
    const q = query.toLowerCase();
    const mq = !query || nameOf(s).toLowerCase().includes(q) || textOf(s).toLowerCase().includes(q) || String(s.n).includes(query);
    return mc && mq;
  });

  return (
    <div className="playbook-term-wrap">
      <PageHint pageKey="playbook" title={t('PLAYBOOK_HINT_TITLE')} body={t('PLAYBOOK_HINT_BODY')} />
      <div style={{ padding: '1rem 0 0.5rem' }}>
        {/* #1740 item 3: an <h1>, not a styled <div>. Same change as /about in #1741, and the same
            nothing-moves rules: fs-section and weight 700 carried explicitly, the browser's default
            h1 margin zeroed.

            This page earns it more than any other. Measured on the qa build (fb6419e): /playbook
            serves 2,171 words to a client that runs no JavaScript - more than any other public page,
            /learn included - and had no heading at all. A crawler got the richest page on the site
            with nothing telling it what the page was about. */}
        <h1 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', margin: '0 0 2px' }}>{t('PLAYBOOK_PAGE_TITLE')}</h1>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 14 }}>{t('PLAYBOOK_SUBTITLE', { count: SECRETS.length })}<span data-testid="playbook-folklore-note" style={{ display: 'block', marginTop: 2 }}>{t('PLAYBOOK_FOLKLORE_NOTE')}</span></div>
      </div>

      <input
        className="bible-search"
        placeholder={t('PLAYBOOK_SEARCH_PLACEHOLDER')}
        value={query}
        onChange={e => setQuery(e.target.value)}
      />

      <div className="cat-filter">
        {(['all', 'hunt', 'time', 'trap', 'psych', 'fav'] as Cat[]).map(c => (
          <button
            key={c}
            className={`cf cf-${c}${cat === c ? ' on' : ''}`}
            onClick={() => setCat(c)}
            aria-pressed={cat === c}
          >
            {c === 'all' ? t('PLAYBOOK_CAT_ALL') : c === 'fav' ? (favs.length ? t('PLAYBOOK_CAT_FAV_COUNT', { count: favs.length }) : t('PLAYBOOK_CAT_FAV_EMPTY')) : t(CAT_LABEL_KEYS[c])}
          </button>
        ))}
      </div>

      {saveFailed && (
        <div role="alert" style={{ fontSize: 'var(--fs-caption)', color: 'var(--amber)', padding: '6px 0' }}>
          {t('TRADE_JOURNAL_NOTES_NOT_SAVED')}{' '}
          <button type="button" onClick={retry} style={{ background: 'none', border: 'none', padding: '4px 0', minHeight: 24, cursor: 'pointer', color: 'var(--accent)', textDecoration: 'underline', font: 'inherit' }}>{t('COMMON_TRY_AGAIN')}</button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="empty">{cat === 'fav' ? t('PLAYBOOK_NO_FAVS') : t('PLAYBOOK_NO_MATCHES')}</div>
      ) : (
        filtered.map(s => {
          const isFav = favs.includes(s.n);
          return (
            <div key={s.n} className="secret">
              <div className="s-num">
                {t('PLAYBOOK_PLAY_NUMBER', { n: s.n })}
                <span className="s-num-right">
                  <span className={`cat-badge ${CAT_CLS[s.cat]}`}>{t(CAT_LABEL_KEYS[s.cat])}</span>
                  <button
                    data-testid="playbook-star"
                    className={`pb-star${isFav ? ' on' : ''}`}
                    onClick={() => toggleFav(s.n)}
                    aria-pressed={isFav}
                    aria-label={isFav ? t('PLAYBOOK_UNSAVE_TITLE') : t('PLAYBOOK_SAVE_TITLE')}
                    title={isFav ? t('PLAYBOOK_UNSAVE_TITLE') : t('PLAYBOOK_SAVE_TITLE')}
                  >★</button>
                </span>
              </div>
              <div className="s-name">{nameOf(s)}</div>
              <div className="s-text">{textOf(s)}</div>
            </div>
          );
        })
      )}
    </div>
  );
}
