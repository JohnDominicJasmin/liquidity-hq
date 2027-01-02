# Auth mail templates: subjects and how to apply

Four of the templates in this folder (all but the password-changed notification, see below) pick their text by the language saved on the account (`user_metadata.lang`): the sign-in page sends it at sign-up for ko, zh and ru, and every language picked while signed in writes it again, English included (lib/useSaveLanguage.ts). Any other value, or none, gives English. `printf "%v"` turns a missing or non-string value into a string first, so the comparison can never fail and stop a mail.

Who gets English: anyone whose last language picked is English, and anyone who signed up with Google and has not picked a language while signed in since (no `lang` is saved at a Google sign-up). The mail follows the last language picked while signed in, not only the one chosen at sign-up.

The magic-link mail no longer offers a code: no screen in the app takes one.

## Subjects (paste each into its Subject field; Supabase subjects take the same template syntax)

**Confirm signup** (confirm-signup.html)

```
{{ $l := printf "%v" .Data.lang }}{{ if eq $l "ko" }}LiquidityHQ 가입 확인{{ else if eq $l "zh" }}确认您的 LiquidityHQ 注册{{ else if eq $l "ru" }}Подтвердите регистрацию в LiquidityHQ{{ else }}Confirm your LiquidityHQ account{{ end }}
```

**Magic link** (magic-link.html)

```
{{ $l := printf "%v" .Data.lang }}{{ if eq $l "ko" }}LiquidityHQ 로그인 링크{{ else if eq $l "zh" }}LiquidityHQ 登录链接{{ else if eq $l "ru" }}Ссылка для входа в LiquidityHQ{{ else }}Your LiquidityHQ sign-in link{{ end }}
```

**Reset password** (reset-password.html)

```
{{ $l := printf "%v" .Data.lang }}{{ if eq $l "ko" }}LiquidityHQ 비밀번호 재설정{{ else if eq $l "zh" }}重置 LiquidityHQ 密码{{ else if eq $l "ru" }}Сброс пароля LiquidityHQ{{ else }}Reset your LiquidityHQ password{{ end }}
```

**Change email address** (change-email-address.html)

```
{{ $l := printf "%v" .Data.lang }}{{ if eq $l "ko" }}LiquidityHQ 새 이메일 확인{{ else if eq $l "zh" }}确认 LiquidityHQ 新邮箱{{ else if eq $l "ru" }}Подтвердите новую почту для LiquidityHQ{{ else }}Confirm your new LiquidityHQ email{{ end }}
```

**Password changed (security notification): stays English for now** (password-changed.html)

`password-changed.html` is the English mail as it is today, subject `Your password was changed` (or whatever the dashboard holds now). Supabase's docs list `.Data` for templates in general but do not say that security notifications get it; if they do not, `.Data.lang` would stop the template and the mail would not send. So this one stays English until a test on the dev project shows the opposite. The language version is ready in `password-changed.by-language.html`, with this subject:

```
{{ $l := printf "%v" .Data.lang }}{{ if eq $l "ko" }}LiquidityHQ 비밀번호가 변경되었습니다{{ else if eq $l "zh" }}您的 LiquidityHQ 密码已更改{{ else if eq $l "ru" }}Пароль LiquidityHQ изменён{{ else }}Your LiquidityHQ password was changed{{ end }}
```

Test before using it: on the dev project paste `password-changed.by-language.html` and the subject above, change the password of a test account signed up on `/ru`, and check that the mail arrives in Russian. If it does not arrive, or arrives empty, put `password-changed.html` back.

## Applying (by hand, dev project first)

1. Dashboard, project wdtjhrilakoitfcezxpx (dev): Authentication, Email Templates. For each of the five: paste the file's whole content into the body and the line above into the subject. Save.
2. Send each mail to a test account signed up in each language (ko, zh, ru, en) and one with no language. Check the text, the subject, the button link, and that nothing like {{ or <no value> shows.
3. Then the same on prod (qdpwhnvmhqgzijuwopso).

The templates on the projects today were not read from the dashboard for this change; compare before replacing.
