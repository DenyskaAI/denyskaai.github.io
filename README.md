# EduPlace (Clerk + Supabase)

Сайт для GitHub Pages: вхід через Clerk, дані в Supabase.

| Роль | Що може |
|---|---|
| Головний адмін | усе: користувачі, ролі, усі курси та групи |
| Учитель | свої курси, свої учні та групи, доступ до своїх курсів |
| Учень | проходить курси, до яких йому дали доступ |

## Вже зроблено
- Clerk: вхід за логіном і паролем, у токен додано `role: authenticated`.
- Supabase: таблиці, політики доступу, сховище картинок, функція `accounts` розгорнуті.
- Ключі вписані в `js/config.js`.

## Залишилось (тільки вручну в панелях)
1. **Supabase → Authentication → Sign In / Providers → Third-Party Auth → Add → Clerk**, домен `settling-stork-2626.clerk.accounts.dev`.
2. **Supabase → Edge Functions → Secrets** → `CLERK_SECRET_KEY` (Clerk → API keys → Secret key). Потрібен лише для створення учнів із сайту, зміни паролів і видалення.
3. **GitHub**: репозиторій, завантажити вміст папки, Settings → Pages → `main` / root.
4. **Перший адмін**: зареєструватись на сайті, потім у Supabase SQL Editor:
   `update public.profiles set role = 'admin' where username = 'ВАШ_ЛОГІН';`
5. У Clerk перемкнути Sign-up mode на Restricted.

Якщо сайт не на `https://deagorn.github.io`, додайте секрет `SITE_ORIGIN` (адреса без шляху).
Додавання `?demo` до адреси відкриває демо без Clerk і Supabase.
