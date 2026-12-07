-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The words on a page's own error screen (#2875 item 8).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('PAGE_ERROR_BODY','ar','تعذّر تحميل هذه الصفحة. لم يُفقد أي شيء حفظته. حاول مرة أخرى أو تحقق من اتصالك.'),
('PAGE_ERROR_BODY','en','This page didn''t load. Nothing you saved is lost. Try again, or check your connection.'),
('PAGE_ERROR_BODY','ko','페이지를 불러오지 못했습니다. 저장한 내용은 그대로입니다. 다시 시도하거나 인터넷 연결을 확인하세요.'),
('PAGE_ERROR_BODY','ru','Эта страница не загрузилась. Сохранённые данные не пропали. Попробуйте ещё раз или проверьте подключение.'),
('PAGE_ERROR_BODY','zh','页面未能加载。您保存的内容不会丢失。请重试，或检查网络连接。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('PAGE_ERROR_BODY','ar','تعذّر تحميل هذه الصفحة. لم يُفقد أي شيء حفظته. حاول مرة أخرى أو تحقق من اتصالك.'),
('PAGE_ERROR_BODY','en','This page didn''t load. Nothing you saved is lost. Try again, or check your connection.'),
('PAGE_ERROR_BODY','ko','페이지를 불러오지 못했습니다. 저장한 내용은 그대로입니다. 다시 시도하거나 인터넷 연결을 확인하세요.'),
('PAGE_ERROR_BODY','ru','Эта страница не загрузилась. Сохранённые данные не пропали. Попробуйте ещё раз или проверьте подключение.'),
('PAGE_ERROR_BODY','zh','页面未能加载。您保存的内容不会丢失。请重试，或检查网络连接。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
