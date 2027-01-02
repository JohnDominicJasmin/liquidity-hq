-- Table grants follow what the app uses (production project; tables lhq_hl_census and lhq_labels).
-- Both tables are read and written only by the server (the service role). No browser or signed-in client reads them.
--
-- Way back, if ever needed:
--   grant all on public.lhq_hl_census to anon, authenticated;
--   grant select, references, trigger on public.lhq_labels to anon, authenticated;

revoke all on public.lhq_hl_census from anon, authenticated;
revoke all on public.lhq_labels from anon, authenticated;
