# Публікація ROVVELA на GitHub Pages

Цей документ описує запуск **ROVVELA** як статичного SPA-застосунку через **GitHub Pages** без використання Netlify або інших сторонніх хостингів.

## 1. Архітектура збірки для GitHub Pages

- Кореневий `index.html` + точка входу `src/main.spa.tsx`
- Окрема конфігурація `vite.pages.config.ts` (`npm run build:pages`)
- Вихідна папка: `dist/`
- Автоматичне визначення `base` (як для адреси виду `https://<username>.github.io/<repo>/`, так і для кореневого або власного домену)
- Автоматична генерація `dist/.nojekyll` та `dist/404.html` для коректної роботи прямих посилань і оновлення вкладених сторінок (`/listing/...`, `/host/...`, `/control/...`, `/auth/callback`)

## 2. Як увімкнути GitHub Pages у репозиторії

1. Відкрийте ваш репозиторій ROVVELA на GitHub.
2. Перейдіть у **Settings → Pages**.
3. У блоці **Build and deployment → Source** оберіть **GitHub Actions**.
4. Workflow `.github/workflows/deploy-pages.yml` запускається автоматично при кожному `push` у гілку `main` або вручну через **Actions → Deploy ROVVELA to GitHub Pages → Run workflow**.

## 3. Змінні середовища (Supabase)

У **Settings → Secrets and variables → Actions → Variables** (вкладка **Variables**) додайте лише публічні змінні клієнта:

| Змінна | Обов'язково | Опис |
|---|---|---|
| `VITE_SUPABASE_URL` | Так (для реальної БД та входу) | URL вашого проєкту Supabase (`https://<ref>.supabase.co`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Так (для реальної БД та входу) | Публічний (`anon` / `publishable`) ключ Supabase |
| `VITE_SUPABASE_PROJECT_ID` | Опціонально | Project Ref ID Supabase |
| `VITE_APP_URL` | Опціонально | Публічний URL сайту (за замовчуванням береться з GitHub Pages) |
| `VITE_BASE_PATH` | Не потрібно | Визначається автоматично через `actions/configure-pages` |

> **ВАЖЛИВО:** Ніколи не додавайте `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `RESEND_API_KEY`, `CRON_SECRET` чи інші приватні ключі у змінні `VITE_*`, `index.html` або GitHub Pages!

## 4. Налаштування Supabase Auth для адреси GitHub Pages

Щоб вхід через Email, Google, Apple або Facebook повертав користувача на сайт GitHub Pages, додайте у **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs**:

- `https://<ваш-логін>.github.io/<назва-репозиторію>/**`
- `https://<ваш-логін>.github.io/<назва-репозиторію>/auth/callback`
