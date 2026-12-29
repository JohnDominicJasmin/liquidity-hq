'use client';
import CorrelationCoinView from '@/components/CorrelationCoinView';

/* THE CORRELATION PAGE IS THE COIN VIEW (owner-approved picture, 28 Dec 2026): pick one coin and a range, see every other coin by how closely it moved,
 * with the grid of every pair and the closest pairs beside it. The matrix-first page it replaces (components/CorrelationTerminal.tsx) is no longer
 * routed; its price-reading rules moved to lib/useCorrelationReturns.ts. */
export default function CorrelationHeatmap() {
  return <CorrelationCoinView />;
}
