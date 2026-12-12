# ROVVELA NEXT — Пошаговая настройка Supabase (БД, Auth, RLS, Storage, Realtime)

Эта инструкция описывает полный самостоятельный запуск бэкенда **ROVVELA NEXT** в вашем собственном проекте **Supabase** (PostgreSQL + Authentication + Row Level Security + Storage + Realtime).

---

## Шаг 1. Создание проекта Supabase

1. Перейдите на [https://supabase.com](https://supabase.com) и войдите в аккаунт.
2. Нажмите **New Project**.
3. Заполните параметры:
   - **Name**: `rovela-next` (или любое удобное имя).
   - **Database Password**: сгенерируйте надёжный пароль и сохраните его в менеджере паролей.
   - **Region**: выберите ближайший к Украине европейский регион — **Central EU (Frankfurt / `eu-central-1`)** или **West EU (Warsaw / Ireland)**.
4. Дождитесь завершения инициализации базы данных (1–2 минуты).

---

## Шаг 2. Применение всех SQL-миграций (строго по порядку)

В проекте ROVVELA NEXT подготовлены **5 последовательных SQL-миграций** в папке `supabase/migrations/`:

| № | Файл | Что создаёт |
|---|---|---|
| 1 | `supabase/migrations/202604120001_initial_schema.sql` | 20 таблиц PostgreSQL (`profiles`, `listings`, `listing_photos`, `listing_amenities`, `bookings` с защитой от двойного бронирования `btree_gist`, `availability`, `seasonal_prices`, `favorites`, `reviews`, `notifications`, `messages`, `payments`, `payment_transactions`, `owner_payouts`, `platform_commissions`, `advertising_campaigns`, `listing_promotions`, `admin_logs`, `support_requests`, `platform_settings`), индексы, триггеры `updated_at`, публикация Realtime. |
| 2 | `supabase/migrations/202604120002_rls_and_security.sql` | Row Level Security (RLS) на всех 20 таблицах, функция `public.is_admin()`, триггер автоматического создания `profiles` при регистрации (`handle_new_auth_user`), защита от самоповышения роли до `admin` (`prevent_profile_privilege_escalation`), публичное представление `public_host_profiles`, правило «отзывы только после завершённого проживания». |
| 3 | `supabase/migrations/202604120003_booking_and_payment_rpcs.sql` | Атомарные серверные RPC-функции: `create_booking_atomic` (бронирование + блокировка дат без гонок), `cancel_booking_atomic` (отмена + освобождение дат), `confirm_booking_payment_atomic` (подтверждение оплаты из вебхука). |
| 4 | `supabase/migrations/202604120004_storage_buckets.sql` | 4 бакета Supabase Storage (`listing-photos`, `user-avatars`, `documents`, `support-attachments`) и политики доступа `storage.objects` с изоляцией по папке `{auth.uid()}/...`. |
| 5 | `supabase/migrations/202604120005_seed_demo_listings.sql` | Начальные настройки платформы, глобальная комиссия 10%, 8 демонстрационных профилей владельцев (`is_demo = true`) и все **42 демонстрационных объекта** (33 витринных объекта на карте Украины со статусом `demo` и `is_demo = true`, фото, удобства и сезонные цены). Идемпотентный скрипт (`ON CONFLICT DO NOTHING`). |

### Способ А — через Supabase Dashboard (SQL Editor, без CLI)

1. В левом меню Supabase откройте **SQL Editor** → **New query**.
2. Откройте файл `supabase/migrations/202604120001_initial_schema.sql`, скопируйте весь текст, вставьте в редактор и нажмите **Run**.
3. Повторите шаг 2 строго по очереди для:
   - `202604120002_rls_and_security.sql`
   - `202604120003_booking_and_payment_rpcs.sql`
   - `202604120004_storage_buckets.sql`
   - `202604120005_seed_demo_listings.sql`
4. Убедитесь, что каждый запрос завершился без ошибок (`Success`).

### Способ Б — через Supabase CLI (рекомендуется для CI/CD)

```bash
npx supabase login
npx supabase link --project-ref <ВАШ_PROJECT_REF>
npx supabase db push
```

---

## Шаг 3. Настройка авторизации (Supabase Auth)

Откройте **Authentication** → **URL Configuration**:

1. **Site URL**: укажите будущий основной домен (`https://rovvela.com`, либо временный URL Netlify `https://<site>.netlify.app` до подключения домена).
2. **Redirect URLs**: добавьте разрешённые адреса возврата после входа/подтверждения почты/восстановления пароля:
   - `http://localhost:3000/**`
   - `https://<ваш-сайт>.netlify.app/**`
   - `https://rovvela.com/**`
   - `https://www.rovvela.com/**`

### Email + Пароль

1. Откройте **Authentication** → **Providers** → **Email**.
2. Включите **Enable Email provider**.
3. Включите **Confirm email** (подтверждение почты обязательно для бронирования, загрузки фото и доступа к HOST/CONTROL).
4. Для продакшна рекомендуется подключить свой SMTP (Resend / Postmark / Mailgun) в **Project Settings → Auth → SMTP Settings**, так как встроенный SMTP Supabase имеет лимит ~2–4 письма в час.

### Google OAuth (по желанию, для кнопки «Увійти через Google»)

1. В [Google Cloud Console](https://console.cloud.google.com/apis/credentials) создайте **OAuth 2.0 Client ID (Web application)**.
2. В **Authorized redirect URIs** добавьте callback URL из Supabase:
   `https://<ВАШ_PROJECT_REF>.supabase.co/auth/v1/callback`
3. В Supabase откройте **Authentication → Providers → Google**, включите провайдер и вставьте `Client ID` и `Client Secret`.

---

## Шаг 4. Проверка Supabase Storage (файловое хранилище)

После выполнения миграции `202604120004_storage_buckets.sql` откройте раздел **Storage** в Supabase Dashboard и убедитесь, что созданы все **4 бакета**:

| Бакет | Тип доступа | Лимит файла | Назначение |
|---|---|---|---|
| `listing-photos` | **Public** (чтение публичное, запись/удаление только владельцем `{uid}/...` или админом) | 10 МБ (`jpg`, `png`, `webp`) | Фотографии объектов в ROVVELA HOST (включая автоматическую конвертацию HEIC→JPG в браузере) |
| `user-avatars` | **Public** (запись/удаление только `{uid}/...`) | 5 МБ (`jpg`, `png`, `webp`) | Аватары пользователей и владельцев |
| `documents` | **Private** (чтение и запись только `{uid}/...` или админом через signed URL) | 10 МБ (`jpg`, `png`, `webp`, `pdf`) | Документы верификации владельцев и юридические приложения |
| `support-attachments` | **Private** (чтение и запись только `{uid}/...` или админом через signed URL) | 10 МБ (`jpg`, `png`, `webp`, `pdf`) | Вложения к обращениям в службу поддержки |

> **Безопасность Storage**: клиент никогда не загружает файлы в чужие папки. Политики RLS на `storage.objects` проверяют `(storage.foldername(name))[1] = auth.uid()::text`, а серверный маршрут `/api/uploads/validate` дополнительно проверяет реальные magic-bytes файла до загрузки.

---

## Шаг 5. Назначение первого администратора ROVVELA CONTROL

По соображениям безопасности **никто не может назначить себе роль `admin` через браузер или API** — это блокируется триггером `prevent_profile_privilege_escalation` в PostgreSQL.

1. Зарегистрируйтесь на сайте ROVVELA NEXT (или войдите через Google) под вашим администраторским email и подтвердите почту.
2. В **Supabase SQL Editor** выполните запрос (подставив ваш реальный email):

```sql
update public.profiles
set role = 'admin', status = 'active'
where lower(email) = lower('ваш-admin-email@example.com');
```

3. Обновите страницу ROVVELA NEXT — в меню ролей появится раздел **ROVVELA CONTROL** (`/control`), и серверные API (`/api/payments/audit`, `/api/payouts/dispatch`, `/api/payments/refund`) признают ваш JWT-токен как администраторский напрямую из таблицы `public.profiles`.

---

## Шаг 6. Получение API-ключей Supabase

Откройте **Project Settings** → **API** (или **API Keys**):

1. **Project URL** (`https://<project-ref>.supabase.co`) → используется в:
   - `VITE_SUPABASE_URL` (клиент)
   - `SUPABASE_URL` (сервер)
2. **Publishable / `anon` key** (`sb_publishable_...` или `eyJ...`) → используется в:
   - `VITE_SUPABASE_PUBLISHABLE_KEY` (клиент — безопасен при включённом RLS)
3. **Secret / `service_role` key** (`sb_secret_...` или `eyJ...`) → используется **ТОЛЬКО** в:
   - `SUPABASE_SERVICE_ROLE_KEY` (строго серверная переменная Netlify; **НИКОГДА** не добавляйте префикс `VITE_` и не вставляйте в клиентский код!).

---

## Шаг 7. Управление демонстрационными объектами (42 объекта)

- Все 42 стартовых объекта из `202604120005_seed_demo_listings.sql` помечены флагом `is_demo = true` (а 33 витринных объекта на карте — статусом `status = 'demo'`).
- Они **не конфликтуют** с реальными объявлениями владельцев (`is_demo = false`, `status = 'published'`).
- Когда платформа наполнится реальными объектами, вы сможете скрыть или удалить демо-объекты одним SQL-запросом без потери реальных данных:

```sql
-- Скрыть демо-витрину в настройках платформы:
update public.platform_settings set show_demo_listings = false where id = 'global';

-- Или полностью удалить только демо-объекты:
delete from public.listings where is_demo = true;
```
