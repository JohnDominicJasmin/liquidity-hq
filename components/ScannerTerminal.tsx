'use client';
import FeedDownNotice from '@/components/FeedDownNotice';
import CoinHeatmap from '@/components/CoinHeatmap';
import DrawdownChart from '@/components/DrawdownChart';
import MultiTFSqueezeView from '@/components/MultiTFSqueezeView';
import SignalAccuracy from '@/components/SignalAccuracy';
import SetupScanner from '@/components/SetupScanner';
import AccumulationTracker from '@/components/AccumulationTracker';
import DistributionTracker from '@/components/DistributionTracker';
import PageHint from '@/components/PageHint';
import DataAge from '@/components/DataAge';
import { useLabels } from '@/lib/labels';
import { SHOW_PERFORMANCE_STATS } from '@/lib/flags';

export default function ScannerTerminal() {
  const { t } = useLabels();
  return (
    <div className="scanner-term-wrap">
      <PageHint
        pageKey="scanner"
        title={t('SCANNER_HINT_TITLE')}
        body={t('SCANNER_HINT_BODY')}
      />
      {/* For screen readers and search engines only, same as /calc: the page needs a heading that names it,
          and the hint collapses to a chip for returning visitors so it cannot be that heading. */}
      <h1 className="sr-only">{t('SCANNER_HINT_TITLE')}</h1>
      {/* How old the figures are, at the top of the page where it is seen (the Setup list's own title sits far below the other panels). */}
      <DataAge style={{ marginBottom: 8 }} />
      <FeedDownNotice />
      <AccumulationTracker />
      <DistributionTracker />
      <CoinHeatmap />
      <DrawdownChart />
      <MultiTFSqueezeView />
      {SHOW_PERFORMANCE_STATS && <SignalAccuracy />}
      <SetupScanner />
    </div>
  );
}
