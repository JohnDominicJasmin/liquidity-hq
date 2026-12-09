-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Bounty PM-B3 (#1185): the terminal bars called the dashboard Overview (top) and Desk (bottom) and the scanner Scan, while the menu and the page say Dashboard and Scanner. One name each. Same keys, rows replaced in place. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TNAV_DESK_LABEL','ar','لوحة التحكم'),
('TNAV_DESK_LABEL','en','Dashboard'),
('TNAV_DESK_LABEL','ko','대시보드'),
('TNAV_DESK_LABEL','ru','Панель'),
('TNAV_DESK_LABEL','zh','仪表盘'),
('TNAV_DESK_TAB_LABEL','ar','لوحة التحكم'),
('TNAV_DESK_TAB_LABEL','en','Dashboard'),
('TNAV_DESK_TAB_LABEL','ko','대시보드'),
('TNAV_DESK_TAB_LABEL','ru','Панель'),
('TNAV_DESK_TAB_LABEL','zh','仪表盘'),
('TNAV_SCAN_LABEL','ar','الماسح'),
('TNAV_SCAN_LABEL','en','Scanner'),
('TNAV_SCAN_LABEL','ko','스캐너'),
('TNAV_SCAN_LABEL','ru','Сканер'),
('TNAV_SCAN_LABEL','zh','扫描器')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TNAV_DESK_LABEL','ar','لوحة التحكم'),
('TNAV_DESK_LABEL','en','Dashboard'),
('TNAV_DESK_LABEL','ko','대시보드'),
('TNAV_DESK_LABEL','ru','Панель'),
('TNAV_DESK_LABEL','zh','仪表盘'),
('TNAV_DESK_TAB_LABEL','ar','لوحة التحكم'),
('TNAV_DESK_TAB_LABEL','en','Dashboard'),
('TNAV_DESK_TAB_LABEL','ko','대시보드'),
('TNAV_DESK_TAB_LABEL','ru','Панель'),
('TNAV_DESK_TAB_LABEL','zh','仪表盘'),
('TNAV_SCAN_LABEL','ar','الماسح'),
('TNAV_SCAN_LABEL','en','Scanner'),
('TNAV_SCAN_LABEL','ko','스캐너'),
('TNAV_SCAN_LABEL','ru','Сканер'),
('TNAV_SCAN_LABEL','zh','扫描器')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
