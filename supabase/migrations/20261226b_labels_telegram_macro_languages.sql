-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Row 185: the four Telegram macro reminder texts in vi, pt-BR, tr, es, id and ar (they fell back to English there).
-- vi, pt-BR, tr, es, id, ar; upserts only. md5 of each value:
--   TG_MACRO_EVENT_SOON vi 3e11f55f2e2091d68604f96643052743
--   TG_MACRO_ESTIMATE vi 40c0e8e4b5ae26187852f77dc96d5556
--   TG_MACRO_PREV vi 81c7f80b61a7f2d728ccfe5b526b4457
--   TG_MACRO_HIGH_IMPACT vi 6f9abe926f0c7a9af99ab57d666292f6
--   TG_MACRO_EVENT_SOON pt-BR d26b634955520f3eb40154bb0217830b
--   TG_MACRO_ESTIMATE pt-BR cd57ceb2069f470c569ed0dd9d1fc258
--   TG_MACRO_PREV pt-BR e0da47f65ddff1ca6df3195d01dc516a
--   TG_MACRO_HIGH_IMPACT pt-BR e63c4694c25ad5c44464daf634ee1fb1
--   TG_MACRO_EVENT_SOON tr 4119da0d8f171a9cb9e751e1eb540a2a
--   TG_MACRO_ESTIMATE tr cb8bf106a1340fbdcc6f00531421ab32
--   TG_MACRO_PREV tr 782c08407701ec3f12fbd617dad194c3
--   TG_MACRO_HIGH_IMPACT tr bab5af7a3dde548cc08b6728516f49aa
--   TG_MACRO_EVENT_SOON es aa653161205ce7abeaff0073d27d6146
--   TG_MACRO_ESTIMATE es a7fb62b9c11f6d21d36ddb4ccda630bf
--   TG_MACRO_PREV es e0da47f65ddff1ca6df3195d01dc516a
--   TG_MACRO_HIGH_IMPACT es f7fa696e84206b3f4af454365086ea48
--   TG_MACRO_EVENT_SOON id 07b5de7dab6f71dcba4fd19e38badbb0
--   TG_MACRO_ESTIMATE id 9518b7221d7b06c6e13b991bac1fb867
--   TG_MACRO_PREV id 0e49fc93d028e7b5d779cf84d15544d1
--   TG_MACRO_HIGH_IMPACT id 5747de459f6972dcbd287c6782e4b0f0
--   TG_MACRO_EVENT_SOON ar 66aeb53e12bfeabce7203f8e5839eeff
--   TG_MACRO_ESTIMATE ar e0d1ae72af345fcd6dc3090f3c06a282
--   TG_MACRO_PREV ar 03691c6651338230f4d4865c278abf85
--   TG_MACRO_HIGH_IMPACT ar c92b0ccd080c96ca3373471269daf062

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('TG_MACRO_EVENT_SOON','vi','<b>Sự kiện vĩ mô sau ~{mins} phút</b>'),
  ('TG_MACRO_ESTIMATE','vi','Dự báo: <b>{value}</b>'),
  ('TG_MACRO_PREV','vi','Trước: {value}'),
  ('TG_MACRO_HIGH_IMPACT','vi','<i>Công bố có tác động lớn</i>'),
  ('TG_MACRO_EVENT_SOON','pt-BR','<b>Evento macro em ~{mins} min</b>'),
  ('TG_MACRO_ESTIMATE','pt-BR','Estimativa: <b>{value}</b>'),
  ('TG_MACRO_PREV','pt-BR','Anterior: {value}'),
  ('TG_MACRO_HIGH_IMPACT','pt-BR','<i>Divulgação de alto impacto</i>'),
  ('TG_MACRO_EVENT_SOON','tr','<b>~{mins} dk içinde makro olay</b>'),
  ('TG_MACRO_ESTIMATE','tr','Beklenti: <b>{value}</b>'),
  ('TG_MACRO_PREV','tr','Önceki: {value}'),
  ('TG_MACRO_HIGH_IMPACT','tr','<i>Yüksek etkili açıklama</i>'),
  ('TG_MACRO_EVENT_SOON','es','<b>Evento macro en ~{mins} min</b>'),
  ('TG_MACRO_ESTIMATE','es','Estimación: <b>{value}</b>'),
  ('TG_MACRO_PREV','es','Anterior: {value}'),
  ('TG_MACRO_HIGH_IMPACT','es','<i>Publicación de alto impacto</i>'),
  ('TG_MACRO_EVENT_SOON','id','<b>Peristiwa makro dalam ~{mins} mnt</b>'),
  ('TG_MACRO_ESTIMATE','id','Perkiraan: <b>{value}</b>'),
  ('TG_MACRO_PREV','id','Sebelumnya: {value}'),
  ('TG_MACRO_HIGH_IMPACT','id','<i>Rilis berdampak tinggi</i>'),
  ('TG_MACRO_EVENT_SOON','ar','<b>حدث اقتصادي كلي خلال ~{mins} دقيقة</b>'),
  ('TG_MACRO_ESTIMATE','ar','التقدير: <b>{value}</b>'),
  ('TG_MACRO_PREV','ar','السابق: {value}'),
  ('TG_MACRO_HIGH_IMPACT','ar','<i>إصدار عالي التأثير</i>')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('TG_MACRO_EVENT_SOON','vi','<b>Sự kiện vĩ mô sau ~{mins} phút</b>'),
  ('TG_MACRO_ESTIMATE','vi','Dự báo: <b>{value}</b>'),
  ('TG_MACRO_PREV','vi','Trước: {value}'),
  ('TG_MACRO_HIGH_IMPACT','vi','<i>Công bố có tác động lớn</i>'),
  ('TG_MACRO_EVENT_SOON','pt-BR','<b>Evento macro em ~{mins} min</b>'),
  ('TG_MACRO_ESTIMATE','pt-BR','Estimativa: <b>{value}</b>'),
  ('TG_MACRO_PREV','pt-BR','Anterior: {value}'),
  ('TG_MACRO_HIGH_IMPACT','pt-BR','<i>Divulgação de alto impacto</i>'),
  ('TG_MACRO_EVENT_SOON','tr','<b>~{mins} dk içinde makro olay</b>'),
  ('TG_MACRO_ESTIMATE','tr','Beklenti: <b>{value}</b>'),
  ('TG_MACRO_PREV','tr','Önceki: {value}'),
  ('TG_MACRO_HIGH_IMPACT','tr','<i>Yüksek etkili açıklama</i>'),
  ('TG_MACRO_EVENT_SOON','es','<b>Evento macro en ~{mins} min</b>'),
  ('TG_MACRO_ESTIMATE','es','Estimación: <b>{value}</b>'),
  ('TG_MACRO_PREV','es','Anterior: {value}'),
  ('TG_MACRO_HIGH_IMPACT','es','<i>Publicación de alto impacto</i>'),
  ('TG_MACRO_EVENT_SOON','id','<b>Peristiwa makro dalam ~{mins} mnt</b>'),
  ('TG_MACRO_ESTIMATE','id','Perkiraan: <b>{value}</b>'),
  ('TG_MACRO_PREV','id','Sebelumnya: {value}'),
  ('TG_MACRO_HIGH_IMPACT','id','<i>Rilis berdampak tinggi</i>'),
  ('TG_MACRO_EVENT_SOON','ar','<b>حدث اقتصادي كلي خلال ~{mins} دقيقة</b>'),
  ('TG_MACRO_ESTIMATE','ar','التقدير: <b>{value}</b>'),
  ('TG_MACRO_PREV','ar','السابق: {value}'),
  ('TG_MACRO_HIGH_IMPACT','ar','<i>إصدار عالي التأثير</i>')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
