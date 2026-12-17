-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The quiet line under the Scanner and Markets titles: how old the figures are, as a relative time. New keys.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('DATA_UPDATED_SECONDS','ar','تم التحديث قبل {n} ث'),
('DATA_UPDATED_SECONDS','en','Updated {n} s ago'),
('DATA_UPDATED_SECONDS','ko','{n}초 전 업데이트'),
('DATA_UPDATED_SECONDS','ru','Обновлено {n} с назад'),
('DATA_UPDATED_SECONDS','zh','{n} 秒前更新'),
('DATA_UPDATED_MINUTES','ar','تم التحديث قبل {n} د'),
('DATA_UPDATED_MINUTES','en','Updated {n} min ago'),
('DATA_UPDATED_MINUTES','ko','{n}분 전 업데이트'),
('DATA_UPDATED_MINUTES','ru','Обновлено {n} мин назад'),
('DATA_UPDATED_MINUTES','zh','{n} 分钟前更新'),
('DATA_UPDATED_HOURS','ar','تم التحديث قبل {n} س'),
('DATA_UPDATED_HOURS','en','Updated {n} h ago'),
('DATA_UPDATED_HOURS','ko','{n}시간 전 업데이트'),
('DATA_UPDATED_HOURS','ru','Обновлено {n} ч назад'),
('DATA_UPDATED_HOURS','zh','{n} 小时前更新')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('DATA_UPDATED_SECONDS','ar','تم التحديث قبل {n} ث'),
('DATA_UPDATED_SECONDS','en','Updated {n} s ago'),
('DATA_UPDATED_SECONDS','ko','{n}초 전 업데이트'),
('DATA_UPDATED_SECONDS','ru','Обновлено {n} с назад'),
('DATA_UPDATED_SECONDS','zh','{n} 秒前更新'),
('DATA_UPDATED_MINUTES','ar','تم التحديث قبل {n} د'),
('DATA_UPDATED_MINUTES','en','Updated {n} min ago'),
('DATA_UPDATED_MINUTES','ko','{n}분 전 업데이트'),
('DATA_UPDATED_MINUTES','ru','Обновлено {n} мин назад'),
('DATA_UPDATED_MINUTES','zh','{n} 分钟前更新'),
('DATA_UPDATED_HOURS','ar','تم التحديث قبل {n} س'),
('DATA_UPDATED_HOURS','en','Updated {n} h ago'),
('DATA_UPDATED_HOURS','ko','{n}시간 전 업데이트'),
('DATA_UPDATED_HOURS','ru','Обновлено {n} ч назад'),
('DATA_UPDATED_HOURS','zh','{n} 小时前更新')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
