# ROVVELA NEXT — Инструкция по деплою на Netlify, секретам и подключению домена

Эта инструкция описывает самостоятельную публикацию **ROVVELA NEXT** (TanStack Start + Nitro SSR + API + Supabase + WebFP/WayForPay) на **Netlify**, настройку всех переменных окружения и подключение собственного домена `https://rovvela.com` с HTTPS.

---

## 1. Подготовка проекта перед публикацией

В корне проекта уже настроены готовые production-файлы:
- `netlify.toml` — команда сборки `npm run build`, директория публикации `dist`, `NODE_VERSION = "22"`, `NITRO_PRESET = "netlify"`, заголовки безопасности (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`) и кэширование `/assets/*`.
- `vite.config.ts` — автоматически включает Nitro preset `netlify` при наличии `NITRO_PRESET=netlify` или `NETLIFY=true`, собирая фронтенд в `dist/` и SSR + `/api/*` в Netlify Functions (`.netlify/functions-internal/`).
- `.env.example` — полный шаблон переменных окружения без реальных секретов.

---

## 2. Способы деплоя на Netlify

### Способ А — через GitHub / GitLab / Bitbucket (рекомендуется)

1. Распакуйте архив `rovela-next-supabase-netlify.zip` и загрузите проект в ваш приватный репозиторий GitHub.
   > Убедитесь, что файл `.env` **не** попал в Git (он указан в `.gitignore`).
2. Зайдите на [https://app.netlify.com](https://app.netlify.com) → **Add new site** → **Import an existing project**.
3. Подключите ваш репозиторий.
4. Netlify автоматически прочитает `netlify.toml`, но проверьте параметры:
   - **Build command**: `npm run build`
   - **Publish directory**: `dist`
   - **Node version**: `22`
5. Перед первым запуском (или сразу после него) добавьте переменные окружения из **Раздела 3** ниже и нажмите **Trigger deploy → Clear cache and deploy site**.

### Способ Б — через Netlify CLI (из локального терминала)

```bash
npm install
npm install -g netlify-cli
netlify login
netlify init
# Добавьте переменные окружения в Netlify Dashboard (Site configuration -> Environment variables)
NITRO_PRESET=netlify npm run build
netlify deploy --prod
```

---

## 3. Полный список переменных окружения и секретов (Netlify)

Перейдите в **Netlify Dashboard → Site configuration → Environment variables → Add a variable**.

### А. Публичные переменные клиента (безопасны для браузера, защищены PostgreSQL RLS)

| Переменная | Обязательна | Описание |
|---|---|---|
| `VITE_APP_URL` | Рекомендуется | Публичный канонический URL (`https://rovvela.com`) для SEO canonical и Open Graph. |
| `VITE_SUPABASE_URL` | **Да** | Project URL вашего проекта Supabase (`https://<ref>.supabase.co`). |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | **Да** | Publishable (`anon`) ключ Supabase из `Project Settings → API`. |

### Б. Строго серверные секреты (НИКОГДА не добавлять префикс `VITE_`!)

В Netlify рекомендуется отмечать секретные ключи флагом **Contains secret values** и областью **Functions / Builds** (или All scopes без `VITE_`).

| Переменная | Обязательна | Описание |
|---|---|---|
| `APP_URL` | **Да** | Боевой URL вашего сайта без `/` в конце, например `https://rovvela.com`. Используется для `returnUrl` и `serviceUrl` вебхуков WebFP. |
| `SUPABASE_URL` | **Да** | Тот же Project URL Supabase (`https://<ref>.supabase.co`). |
| `SUPABASE_SERVICE_ROLE_KEY` | **Да** | `service_role` / `secret` ключ Supabase для серверной проверки JWT-токенов, записи платежей в PostgreSQL и автоподтверждения бронирований по вебхуку. |
| `PAYMENT_PROVIDER` | **Да** | `test_sandbox` (до подключения ключей) или `wayforpay` (синоним `webfp`). |
| `PAYMENT_MODE` | **Да** | **Оставьте `test`** до полного тестирования платежей, вебхуков и возвратов! Переключайте на `live` только после успешных тестовых прогонов. |
| `PAYMENT_PROVIDER_FEE_PCT` | Опционально | Процент эквайринга для расчёта чистой прибыли платформы (по умолчанию `2`). |
| `PAYMENT_WEBHOOK_SECRET` | Рекомендуется | Случайная строка от 32 символов для подписи sandbox-вебхуков. |
| `WAYFORPAY_MERCHANT_ACCOUNT` | Для WebFP | Идентификатор мерчанта WebFP / WayForPay (в тесте можно использовать тестовый мерчант из кабинета WayForPay). |
| `WAYFORPAY_SECRET_KEY` | Для WebFP | Секретный ключ мерчанта WebFP / WayForPay для HMAC-MD5 подписи форм, вебхуков, `CHECK_STATUS` и `REFUND`. |
| `WAYFORPAY_MERCHANT_DOMAIN` | Опционально | Домен мерчанта (если отличается от хоста в `APP_URL`). |
| `WAYFORPAY_USE_INVOICE_API` | Опционально | `false` (по умолчанию используется подписанная форма `/pay`) или `true` для запроса `CREATE_INVOICE`. |
| `WAYFORPAY_PAYOUTS_ENABLED` | Опционально | `false` (по умолчанию ручное подтверждение банковского перевода с номером квитанции; `true` только при подключённом договоре P2P_ACCOUNT). |
| `RESEND_API_KEY` | Опционально | API-ключ [Resend](https://resend.com) для реальной отправки транзакционных писем (если не задан, уведомления честно сохраняются в кабинете со статусом `queued_unconfigured`). |
| `EMAIL_FROM` | Опционально | Адрес отправителя, например `ROVVELA <noreply@rovvela.com>` (требует верификации домена `rovvela.com` у почтового провайдера). |
| `EMAIL_WEBHOOK_URL` | Опционально | Альтернативный HTTPS-вебхук для отправки email вместо Resend. |
| `LIQPAY_PUBLIC_KEY` / `LIQPAY_PRIVATE_KEY` | Опционально | Только если вы решите использовать LiqPay вместо WebFP/WayForPay. |
| `PAYOUT_API_URL` / `PAYOUT_API_KEY` | Опционально | Внешний API автоматических выплат владельцам (если не используется ручное подтверждение). |

---

## 4. Настройка WebFP (WayForPay) после публикации на Netlify

1. После успешного деплоя откройте в браузере:
   `https://<ваш-домен>/api/system/integrations`
2. Проверьте JSON-ответ:
   - `supabaseConfigured: true`
   - `supabaseServerConfigured: true`
   - `paymentStorage.engine: "supabase_postgres"`
   - `paymentMode: "test"`
   - `wayforpayWebhookUrl: "https://<ваш-домен>/api/webhooks/payments?provider=wayforpay"`
3. В кабинете WayForPay (WebFP) пропишите **Service URL (Callback URL)**:
   `https://<ваш-домен>/api/webhooks/payments?provider=wayforpay`
   (также поддерживаются алиасы `/api/webhooks/wayforpay` и `/api/webhooks/webfp`).
4. Проведите полный тестовый платёж в режиме `PAYMENT_MODE=test` и убедитесь, что заказ появился в таблице `public.payments` и `public.payment_transactions` в Supabase, а бронирование перешло в `confirmed`.
5. Только после проверки переключите `PAYMENT_MODE=live` в переменных окружения Netlify и перезапустите деплой.

---

## 5. Подключение собственного домена и HTTPS на Netlify

1. В **Netlify Dashboard → Domain management → Add a domain** введите ваш домен (`rovvela.com` и при необходимости `www.rovvela.com`). В `netlify.toml` уже подготовлено 301-перенаправление `www.rovvela.com` → `https://rovvela.com`.
2. Настройте DNS-записи у вашего регистратора доменов:
   - **Вариант 1 (Netlify DNS — самый простой)**: перенесите NS-серверы домена на 4 NS-записи, которые выдаст Netlify.
   - **Вариант 2 (внешний DNS — Cloudflare / регистратор)**:
     - Для корневого домена (`@` / `rovvela.com`): создайте **A-запись** на IP балансировщика Netlify или ALIAS/ANAME на `<ваш-сайт>.netlify.app`.
     - Для `www`: создайте **CNAME-запись** `www` → `<ваш-сайт>.netlify.app`.
3. В **Netlify → Domain management → HTTPS** нажмите **Verify DNS configuration** и **Provision certificate** — Netlify бесплатно выпустит и будет автоматически продлевать SSL-сертификат Let's Encrypt.
4. Включите **Force HTTPS** (автоматический редирект `http://` → `https://`).
5. После активации домена обновите:
   - Переменные `APP_URL=https://rovvela.com` и `VITE_APP_URL=https://rovvela.com` в Netlify (и сделайте redeploy).
   - **Site URL** (`https://rovvela.com`) и **Redirect URLs** (`https://rovvela.com/**`, `https://www.rovvela.com/**`) в **Supabase → Authentication → URL Configuration**.

---

## 6. Финальный чек-лист перед открытием сайта пользователям

- [ ] Все 5 SQL-миграций применены в Supabase (`public.listings` содержит 42 демо-объекта).
- [ ] В Supabase Auth настроены `Site URL`, `Redirect URLs`, Email confirmation и (при необходимости) Google OAuth + свой SMTP.
- [ ] В Supabase Storage видны все 4 бакета (`listing-photos`, `user-avatars`, `documents`, `support-attachments`).
- [ ] Вашему аккаунту назначена роль `admin` через SQL-запрос в `public.profiles`.
- [ ] В Netlify добавлены `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL`.
- [ ] `/api/health` возвращает `{"ok": true, "storage": "supabase_postgres", "persistent": true}`.
- [ ] Проверен вход, создание объявления с загрузкой фото в `listing-photos`, бронирование (включая защиту от двойного бронирования), тестовая оплата WebFP и вход в ROVVELA CONTROL.
