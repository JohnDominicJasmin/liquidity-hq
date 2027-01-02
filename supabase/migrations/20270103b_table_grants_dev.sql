-- Table grants follow what the app uses (dev project; tables lhq_dev_hl_census and lhq_dev_labels).
-- Both tables are read and written only by the server (the service role). No browser or signed-in client reads them.
--
-- Way back, if ever needed:
--   grant all on public.lhq_dev_hl_census to anon, authenticated;
--   grant select, references, trigger on public.lhq_dev_labels to anon, authenticated;

revoke all on public.lhq_dev_hl_census from anon, authenticated;
revoke all on public.lhq_dev_labels from anon, authenticated;
