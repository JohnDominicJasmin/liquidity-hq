# Auth mail templates: subjects and how to apply

The five templates in this folder pick their text by the language saved at sign-up (`user_metadata.lang`, which the sign-in page sends for ko, zh and ru). Any other value, or none, gives English. `printf "%v"` turns a missing or non-string value into a string first, so the comparison can never fail and stop a mail.

Who gets English: anyone who signed up in English, signed up with Google (no `lang` is saved there), or changed the language after signing up. The mail follows the language chosen at sign-up, not the current one.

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

**Password changed (security notification)** (password-changed.html)

```
{{ $l := printf "%v" .Data.lang }}{{ if eq $l "ko" }}LiquidityHQ 비밀번호가 변경되었습니다{{ else if eq $l "zh" }}您的 LiquidityHQ 密码已更改{{ else if eq $l "ru" }}Пароль LiquidityHQ изменён{{ else }}Your LiquidityHQ password was changed{{ end }}
```

## Applying (by hand, dev project first)

1. Dashboard, project wdtjhrilakoitfcezxpx (dev): Authentication, Email Templates. For each of the five: paste the file's whole content into the body and the line above into the subject. Save.
2. Send each mail to a test account signed up in each language (ko, zh, ru, en) and one with no language. Check the text, the subject, the button link, and that nothing like {{ or <no value> shows.
3. Then the same on prod (qdpwhnvmhqgzijuwopso).

The templates on the projects today were not read from the dashboard for this change; compare before replacing.
