-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM-B50: a visitor whose network cannot reach Binance is on the backup price feed all the time, and the 'Backup feed' pill above every page told them so as if it were a fault. The backup feed is working data: a plain note at the foot of the page. 'Delayed' stays a chip at the top. New key; the old ones stay. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('FEED_STATUS_BACKUP_NOTE','ar','الأسعار من مصدر احتياطي، حتى {time}.'),
('FEED_STATUS_BACKUP_NOTE','en','Prices are from a backup feed, as of {time}.'),
('FEED_STATUS_BACKUP_NOTE','ko','가격은 보조 피드 기준입니다 ({time} 시점).'),
('FEED_STATUS_BACKUP_NOTE','ru','Цены поступают из резервного источника, на {time}.'),
('FEED_STATUS_BACKUP_NOTE','zh','价格来自备用数据源，截至 {time}。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('FEED_STATUS_BACKUP_NOTE','ar','الأسعار من مصدر احتياطي، حتى {time}.'),
('FEED_STATUS_BACKUP_NOTE','en','Prices are from a backup feed, as of {time}.'),
('FEED_STATUS_BACKUP_NOTE','ko','가격은 보조 피드 기준입니다 ({time} 시점).'),
('FEED_STATUS_BACKUP_NOTE','ru','Цены поступают из резервного источника, на {time}.'),
('FEED_STATUS_BACKUP_NOTE','zh','价格来自备用数据源，截至 {time}。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
