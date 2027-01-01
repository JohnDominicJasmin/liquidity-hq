-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (PM, 31 Dec); NOT for this release's DEV or PROD. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The release that changes the Refund Policy, the Terms and the Privacy Policy (20261231g) goes live in January 2027: each page's "Last updated" line moves to January 2027. The keys the pages read (REFUND_LAST_UPDATED2, TERMS_LAST_UPDATED2, PRIVACY_LAST_UPDATED2), en ko zh ru, and ar where the key already has an ar row. Upsert only. If the go-live moves back into December, these rows go back to December 2026.
-- THE VALUES THESE ROWS REPLACE:
--   REFUND_LAST_UPDATED2 en: Last updated: December 2026
--   REFUND_LAST_UPDATED2 ko: 최종 업데이트: 2026년 12월
--   REFUND_LAST_UPDATED2 zh: 最后更新：2026年12月
--   REFUND_LAST_UPDATED2 ru: Обновлено: декабрь 2026
--   REFUND_LAST_UPDATED2 ar: آخر تحديث: ديسمبر 2026
--   TERMS_LAST_UPDATED2 en: Last updated: December 2026
--   TERMS_LAST_UPDATED2 ko: 최종 업데이트: 2026년 12월
--   TERMS_LAST_UPDATED2 zh: 最后更新：2026年12月
--   TERMS_LAST_UPDATED2 ru: Обновлено: декабрь 2026
--   TERMS_LAST_UPDATED2 ar: آخر تحديث: ديسمبر 2026
--   PRIVACY_LAST_UPDATED2 en: Last updated: December 2026
--   PRIVACY_LAST_UPDATED2 ko: 최종 업데이트: 2026년 12월
--   PRIVACY_LAST_UPDATED2 zh: 最后更新：2026年12月
--   PRIVACY_LAST_UPDATED2 ru: Обновлено: декабрь 2026
--   PRIVACY_LAST_UPDATED2 ar: آخر تحديث: ديسمبر 2026
-- md5 of each value:
--   REFUND_LAST_UPDATED2 en b1c1d63bd6c2b2ef33f71506e5412b65
--   REFUND_LAST_UPDATED2 ko 285db796231caaff976e59b289384d02
--   REFUND_LAST_UPDATED2 zh e19061da1c7a7869b54e1048d5c0556f
--   REFUND_LAST_UPDATED2 ru 0117b29d446eb5588d76ac12bffff7a1
--   REFUND_LAST_UPDATED2 ar 1de92ce13edceed3ece88dc99577c672
--   TERMS_LAST_UPDATED2 en b1c1d63bd6c2b2ef33f71506e5412b65
--   TERMS_LAST_UPDATED2 ko 285db796231caaff976e59b289384d02
--   TERMS_LAST_UPDATED2 zh e19061da1c7a7869b54e1048d5c0556f
--   TERMS_LAST_UPDATED2 ru 0117b29d446eb5588d76ac12bffff7a1
--   TERMS_LAST_UPDATED2 ar 1de92ce13edceed3ece88dc99577c672
--   PRIVACY_LAST_UPDATED2 en b1c1d63bd6c2b2ef33f71506e5412b65
--   PRIVACY_LAST_UPDATED2 ko 285db796231caaff976e59b289384d02
--   PRIVACY_LAST_UPDATED2 zh e19061da1c7a7869b54e1048d5c0556f
--   PRIVACY_LAST_UPDATED2 ru 0117b29d446eb5588d76ac12bffff7a1
--   PRIVACY_LAST_UPDATED2 ar 1de92ce13edceed3ece88dc99577c672

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('REFUND_LAST_UPDATED2','en','Last updated: January 2027'),
  ('REFUND_LAST_UPDATED2','ko','최종 업데이트: 2027년 1월'),
  ('REFUND_LAST_UPDATED2','zh','最后更新：2027年1月'),
  ('REFUND_LAST_UPDATED2','ru','Обновлено: январь 2027'),
  ('REFUND_LAST_UPDATED2','ar','آخر تحديث: يناير 2027'),
  ('TERMS_LAST_UPDATED2','en','Last updated: January 2027'),
  ('TERMS_LAST_UPDATED2','ko','최종 업데이트: 2027년 1월'),
  ('TERMS_LAST_UPDATED2','zh','最后更新：2027年1月'),
  ('TERMS_LAST_UPDATED2','ru','Обновлено: январь 2027'),
  ('TERMS_LAST_UPDATED2','ar','آخر تحديث: يناير 2027'),
  ('PRIVACY_LAST_UPDATED2','en','Last updated: January 2027'),
  ('PRIVACY_LAST_UPDATED2','ko','최종 업데이트: 2027년 1월'),
  ('PRIVACY_LAST_UPDATED2','zh','最后更新：2027年1月'),
  ('PRIVACY_LAST_UPDATED2','ru','Обновлено: январь 2027'),
  ('PRIVACY_LAST_UPDATED2','ar','آخر تحديث: يناير 2027')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('REFUND_LAST_UPDATED2','en','Last updated: January 2027'),
  ('REFUND_LAST_UPDATED2','ko','최종 업데이트: 2027년 1월'),
  ('REFUND_LAST_UPDATED2','zh','最后更新：2027年1月'),
  ('REFUND_LAST_UPDATED2','ru','Обновлено: январь 2027'),
  ('REFUND_LAST_UPDATED2','ar','آخر تحديث: يناير 2027'),
  ('TERMS_LAST_UPDATED2','en','Last updated: January 2027'),
  ('TERMS_LAST_UPDATED2','ko','최종 업데이트: 2027년 1월'),
  ('TERMS_LAST_UPDATED2','zh','最后更新：2027年1月'),
  ('TERMS_LAST_UPDATED2','ru','Обновлено: январь 2027'),
  ('TERMS_LAST_UPDATED2','ar','آخر تحديث: يناير 2027'),
  ('PRIVACY_LAST_UPDATED2','en','Last updated: January 2027'),
  ('PRIVACY_LAST_UPDATED2','ko','최종 업데이트: 2027년 1월'),
  ('PRIVACY_LAST_UPDATED2','zh','最后更新：2027年1月'),
  ('PRIVACY_LAST_UPDATED2','ru','Обновлено: январь 2027'),
  ('PRIVACY_LAST_UPDATED2','ar','آخر تحديث: يناير 2027')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
