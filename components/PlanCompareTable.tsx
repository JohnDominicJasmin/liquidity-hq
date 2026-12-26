'use client';
/* The Free / Pro table of /upgrade (#1630, the approved design). Rows and numbers from lib/planCompare.ts. */
import { useLabels } from '@/lib/labels';
import { PLAN_COMPARE, type CompareCell } from '@/lib/planCompare';

export default function PlanCompareTable() {
  const { t } = useLabels();
  const cell = (c: CompareCell): string => {
    switch (c.kind) {
      case 'yes': return t('UPGRADE_CMP_YES');
      case 'no': return t('UPGRADE_CMP_NO');
      case 'everyCoin': return t('UPGRADE_CMP_EVERY_COIN');
      case 'number': return String(c.n);
      case 'coins': return c.coins.join(', ');
      case 'tfFrom': return t('UPGRADE_CMP_TF_FROM', { tf: c.tf });
    }
  };
  return (
    <div className="uo-cmp" data-testid="upgrade-compare">
      <table>
        <thead><tr><th scope="col">{t('UPGRADE_CMP_HEAD')}</th><th scope="col" className="f">{t('UPGRADE_CMP_FREE')}</th><th scope="col" className="p">{t('UPGRADE_CMP_PRO')}</th></tr></thead>
        {PLAN_COMPARE.map((g, gi) => (
          <tbody key={g.id}>
            <tr className="g"><th scope="colgroup">{t(g.labelKey)}</th><td className="f" /><td className="p" /></tr>
            {g.rows.map(r => (
              <tr key={r.id} data-row={r.id}><th scope="row">{t(r.labelKey)}</th><td className="f">{cell(r.free)}</td><td className="p">{cell(r.pro)}</td></tr>
            ))}
            {/* The Pro column's band ends a little below its last row, as in the picture. */}
            {gi === PLAN_COMPARE.length - 1 && <tr className="z" aria-hidden="true"><th /><td className="f" /><td className="p" /></tr>}
          </tbody>
        ))}
      </table>
      <p className="uo-both">{t('UPGRADE_CMP_BOTH')}</p>
    </div>
  );
}
