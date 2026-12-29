-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The bot and two page titles in the reader's language (PM 2026-12-29): four bot messages name the Connect Telegram button exactly as the app shows it
-- in that language (ALERTS_CONNECT_TELEGRAM_TITLE: ko 텔레그램 연결, zh 连接 Telegram, ru Подключить Telegram); the bot's welcome line; the /upgrade tab;
-- the line a sign-in error the app does not know shows. en, ko, ru, zh; upserts only. 28 rows. The en rows of the four bot messages are unchanged.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
--   TG_BOT_NOT_LINKED ko: 이 채팅은 연결되어 있지 않습니다. 앱에서 알림을 열고 Connect Telegram을 누르세요.
--   TG_BOT_NOT_LINKED zh: 此聊天未连接。在应用中打开“提醒”并点击 Connect Telegram。
--   TG_BOT_NOT_LINKED ru: Этот чат не подключён. Откройте «Оповещения» в приложении и нажмите Connect Telegram.
--   TG_WH_DISCONNECTED ko: 연결이 해제되었습니다. 이 채팅은 더 이상 LiquidityHQ 알림을 받지 않습니다. 다시 연결하려면 앱에서 알림을 열고 Connect Telegram을 누르세요.
--   TG_WH_DISCONNECTED zh: 已断开。此聊天将不再接收 LiquidityHQ 提醒。如需重新连接，请在应用中打开“提醒”并点击 Connect Telegram。
--   TG_WH_DISCONNECTED ru: Отключено. Этот чат больше не получает оповещения LiquidityHQ. Чтобы подключить его снова, откройте «Оповещения» в приложении и нажмите Connect Telegram.
--   TG_WH_LINK_EXPIRED ko: ⚠️ 링크가 만료되었거나 이미 사용되었습니다. 앱에서 Connect Telegram을 눌러 새 링크를 받으세요.
--   TG_WH_LINK_EXPIRED zh: ⚠️ 该链接已过期或已被使用。请在应用中点击 Connect Telegram 获取新链接。
--   TG_WH_LINK_EXPIRED ru: ⚠️ Ссылка устарела или уже использована. Нажмите Connect Telegram в приложении, чтобы получить новую.
--   TG_WH_WELCOME_BODY ko: 이 채팅을 연결하려면 앱에서 알림을 열고 Connect Telegram을 누르세요. 설정을 마무리하는 링크가 나옵니다.
--   TG_WH_WELCOME_BODY zh: 要连接此聊天，请在应用中打开“提醒”并点击 Connect Telegram。它会给出一个完成设置的链接。
--   TG_WH_WELCOME_BODY ru: Чтобы подключить этот чат, откройте «Оповещения» в приложении и нажмите Connect Telegram. Вы получите ссылку, которая завершит настройку.
-- md5 of each value:
--   TAB_TITLE_UPGRADE en e22ac25b066b201473de7aa700ef5d92
--   TAB_TITLE_UPGRADE ko 7ab69980fb42400b3b3e80008d6dc74d
--   TAB_TITLE_UPGRADE ru a49106cadab8ae1ff6a37e7ccea9c665
--   TAB_TITLE_UPGRADE zh c6db8605a2b080640378ef6ad0d2fe0c
--   AUTH_ERR_UNKNOWN en 78987f1eff490d1e3c6760eb4b1975f0
--   AUTH_ERR_UNKNOWN ko df9cc88df1d1ca172816aaaecb99efe4
--   AUTH_ERR_UNKNOWN ru 0c5babcadde330d6c77765dcbfa3559c
--   AUTH_ERR_UNKNOWN zh 4f1341d2392586f2f118b75599de99f6
--   TG_WH_WELCOME_TITLE en 8afd45f3d7354ba1b5947272dceb8da2
--   TG_WH_WELCOME_TITLE ko 8b380ef897e2b179c26f983942f62c47
--   TG_WH_WELCOME_TITLE ru 628d8946026efba0e218c212f60b15cb
--   TG_WH_WELCOME_TITLE zh e0835b318abdb6440eca197dce7ff543
--   TG_BOT_NOT_LINKED en 8a24fc7d1d1a280845474bff773bf497
--   TG_BOT_NOT_LINKED ko 925701dd746b3815f64d91c320176666
--   TG_BOT_NOT_LINKED ru a24f5cb3b2f3e4b7dcb281704303a919
--   TG_BOT_NOT_LINKED zh 6dcf20c18906ff6c27e9d138c75c7ff9
--   TG_WH_DISCONNECTED en 9b8aa366cdea8d1a88079ece05ad9dc0
--   TG_WH_DISCONNECTED ko e16953973384879c8430843cd25102ba
--   TG_WH_DISCONNECTED ru edeaa8befb11f582c3a2b1c7399530f5
--   TG_WH_DISCONNECTED zh 2ce16a2d724bd3911734ba0381e430aa
--   TG_WH_LINK_EXPIRED en d5b85b4041e1a8250d4946df25c25033
--   TG_WH_LINK_EXPIRED ko 8f3b56cd3ee9149bf5fbc2955281ba2c
--   TG_WH_LINK_EXPIRED ru f6b2039456013f75221b4bb0b77a3adb
--   TG_WH_LINK_EXPIRED zh c6551222715a913ce510a02626a73a6f
--   TG_WH_WELCOME_BODY en 761f444b150557dc53ec12d783530400
--   TG_WH_WELCOME_BODY ko 0e68a196d8a798c85d02e55b1dfa4c5b
--   TG_WH_WELCOME_BODY ru 7330b8d6bab7291d16aea099e3bc8cac
--   TG_WH_WELCOME_BODY zh ddbe33f99bb24df82d83abbccd68cad2

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('TAB_TITLE_UPGRADE','en','Pricing'),
  ('TAB_TITLE_UPGRADE','ko','요금제'),
  ('TAB_TITLE_UPGRADE','ru','Тарифы'),
  ('TAB_TITLE_UPGRADE','zh','定价'),
  ('AUTH_ERR_UNKNOWN','en','That did not work. Try again in a moment, or sign in again.'),
  ('AUTH_ERR_UNKNOWN','ko','처리하지 못했습니다. 잠시 후 다시 시도하거나 다시 로그인하세요.'),
  ('AUTH_ERR_UNKNOWN','ru','Не получилось. Попробуйте ещё раз чуть позже или войдите снова.'),
  ('AUTH_ERR_UNKNOWN','zh','操作未成功。请稍后重试，或重新登录。'),
  ('TG_WH_WELCOME_TITLE','en','👋 Welcome to <b>LiquidityHQ</b>!'),
  ('TG_WH_WELCOME_TITLE','ko','👋 <b>LiquidityHQ</b>에 오신 것을 환영합니다!'),
  ('TG_WH_WELCOME_TITLE','ru','👋 Добро пожаловать в <b>LiquidityHQ</b>!'),
  ('TG_WH_WELCOME_TITLE','zh','👋 欢迎使用 <b>LiquidityHQ</b>！'),
  ('TG_BOT_NOT_LINKED','en','This chat is not connected. Open Alerts in the app and press Connect Telegram.'),
  ('TG_BOT_NOT_LINKED','ko','이 채팅은 연결되어 있지 않습니다. 앱에서 알림을 열고 텔레그램 연결을 누르세요.'),
  ('TG_BOT_NOT_LINKED','ru','Этот чат не подключён. Откройте «Оповещения» в приложении и нажмите «Подключить Telegram».'),
  ('TG_BOT_NOT_LINKED','zh','此聊天未连接。在应用中打开“提醒”并点击“连接 Telegram”。'),
  ('TG_WH_DISCONNECTED','en','Disconnected. This chat will not receive LiquidityHQ alerts. Open Alerts in the app and press Connect Telegram to link it again.'),
  ('TG_WH_DISCONNECTED','ko','연결이 해제되었습니다. 이 채팅은 더 이상 LiquidityHQ 알림을 받지 않습니다. 다시 연결하려면 앱에서 알림을 열고 텔레그램 연결을 누르세요.'),
  ('TG_WH_DISCONNECTED','ru','Отключено. Этот чат больше не получает оповещения LiquidityHQ. Чтобы подключить его снова, откройте «Оповещения» в приложении и нажмите «Подключить Telegram».'),
  ('TG_WH_DISCONNECTED','zh','已断开。此聊天将不再接收 LiquidityHQ 提醒。如需重新连接，请在应用中打开“提醒”并点击“连接 Telegram”。'),
  ('TG_WH_LINK_EXPIRED','en','⚠️ That link has expired or was already used. Press Connect Telegram in the app for a new one.'),
  ('TG_WH_LINK_EXPIRED','ko','⚠️ 링크가 만료되었거나 이미 사용되었습니다. 앱에서 Connect Telegram을 눌러 새 링크를 받으세요.'),
  ('TG_WH_LINK_EXPIRED','ru','⚠️ Ссылка устарела или уже использована. Нажмите «Подключить Telegram» в приложении, чтобы получить новую.'),
  ('TG_WH_LINK_EXPIRED','zh','⚠️ 该链接已过期或已被使用。请在应用中点击“连接 Telegram”获取新链接。'),
  ('TG_WH_WELCOME_BODY','en','To connect this chat, open Alerts in the app and press Connect Telegram. It gives you a link that finishes the setup.'),
  ('TG_WH_WELCOME_BODY','ko','이 채팅을 연결하려면 앱에서 알림을 열고 텔레그램 연결을 누르세요. 설정을 마무리하는 링크가 나옵니다.'),
  ('TG_WH_WELCOME_BODY','ru','Чтобы подключить этот чат, откройте «Оповещения» в приложении и нажмите «Подключить Telegram». Вы получите ссылку, которая завершит настройку.'),
  ('TG_WH_WELCOME_BODY','zh','要连接此聊天，请在应用中打开“提醒”并点击“连接 Telegram”。它会给出一个完成设置的链接。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('TAB_TITLE_UPGRADE','en','Pricing'),
  ('TAB_TITLE_UPGRADE','ko','요금제'),
  ('TAB_TITLE_UPGRADE','ru','Тарифы'),
  ('TAB_TITLE_UPGRADE','zh','定价'),
  ('AUTH_ERR_UNKNOWN','en','That did not work. Try again in a moment, or sign in again.'),
  ('AUTH_ERR_UNKNOWN','ko','처리하지 못했습니다. 잠시 후 다시 시도하거나 다시 로그인하세요.'),
  ('AUTH_ERR_UNKNOWN','ru','Не получилось. Попробуйте ещё раз чуть позже или войдите снова.'),
  ('AUTH_ERR_UNKNOWN','zh','操作未成功。请稍后重试，或重新登录。'),
  ('TG_WH_WELCOME_TITLE','en','👋 Welcome to <b>LiquidityHQ</b>!'),
  ('TG_WH_WELCOME_TITLE','ko','👋 <b>LiquidityHQ</b>에 오신 것을 환영합니다!'),
  ('TG_WH_WELCOME_TITLE','ru','👋 Добро пожаловать в <b>LiquidityHQ</b>!'),
  ('TG_WH_WELCOME_TITLE','zh','👋 欢迎使用 <b>LiquidityHQ</b>！'),
  ('TG_BOT_NOT_LINKED','en','This chat is not connected. Open Alerts in the app and press Connect Telegram.'),
  ('TG_BOT_NOT_LINKED','ko','이 채팅은 연결되어 있지 않습니다. 앱에서 알림을 열고 텔레그램 연결을 누르세요.'),
  ('TG_BOT_NOT_LINKED','ru','Этот чат не подключён. Откройте «Оповещения» в приложении и нажмите «Подключить Telegram».'),
  ('TG_BOT_NOT_LINKED','zh','此聊天未连接。在应用中打开“提醒”并点击“连接 Telegram”。'),
  ('TG_WH_DISCONNECTED','en','Disconnected. This chat will not receive LiquidityHQ alerts. Open Alerts in the app and press Connect Telegram to link it again.'),
  ('TG_WH_DISCONNECTED','ko','연결이 해제되었습니다. 이 채팅은 더 이상 LiquidityHQ 알림을 받지 않습니다. 다시 연결하려면 앱에서 알림을 열고 텔레그램 연결을 누르세요.'),
  ('TG_WH_DISCONNECTED','ru','Отключено. Этот чат больше не получает оповещения LiquidityHQ. Чтобы подключить его снова, откройте «Оповещения» в приложении и нажмите «Подключить Telegram».'),
  ('TG_WH_DISCONNECTED','zh','已断开。此聊天将不再接收 LiquidityHQ 提醒。如需重新连接，请在应用中打开“提醒”并点击“连接 Telegram”。'),
  ('TG_WH_LINK_EXPIRED','en','⚠️ That link has expired or was already used. Press Connect Telegram in the app for a new one.'),
  ('TG_WH_LINK_EXPIRED','ko','⚠️ 링크가 만료되었거나 이미 사용되었습니다. 앱에서 Connect Telegram을 눌러 새 링크를 받으세요.'),
  ('TG_WH_LINK_EXPIRED','ru','⚠️ Ссылка устарела или уже использована. Нажмите «Подключить Telegram» в приложении, чтобы получить новую.'),
  ('TG_WH_LINK_EXPIRED','zh','⚠️ 该链接已过期或已被使用。请在应用中点击“连接 Telegram”获取新链接。'),
  ('TG_WH_WELCOME_BODY','en','To connect this chat, open Alerts in the app and press Connect Telegram. It gives you a link that finishes the setup.'),
  ('TG_WH_WELCOME_BODY','ko','이 채팅을 연결하려면 앱에서 알림을 열고 텔레그램 연결을 누르세요. 설정을 마무리하는 링크가 나옵니다.'),
  ('TG_WH_WELCOME_BODY','ru','Чтобы подключить этот чат, откройте «Оповещения» в приложении и нажмите «Подключить Telegram». Вы получите ссылку, которая завершит настройку.'),
  ('TG_WH_WELCOME_BODY','zh','要连接此聊天，请在应用中打开“提醒”并点击“连接 Telegram”。它会给出一个完成设置的链接。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
