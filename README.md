# Бюджет — веб-приложение для таблицы МОбса

React + Vite + TypeScript + Tailwind CSS v4 + shadcn/ui + TanStack Query + Recharts.

Работает напрямую с вашей Google Таблицей (тот же формат, что у бота МОбс): вход через Google,
запросы идут из браузера в Google Sheets API. Единственная серверная часть — маленький воркер
Cloudflare для продления входа (папка `worker/`), он не видит ни таблицу, ни данные. Таблицу видит
только тот, у кого есть к ней доступ в Google.

## Что умеет

| Было в боте/таблице | В приложении |
|---|---|
| «еда 100 сбер», «зп 15000» | Расход / Доход: сумма, категория кнопками, счёт, дата, примечание |
| «перевод 1000 яд сбер» | Перевод: пишется как у бота — две строки «Перевод» (+сумма / −сумма) |
| «ком 100», «ком 10%» | Комиссия: суммой или процентом (по умолчанию от последней операции) |
| Автосписание комиссии (лист «Счета») | Добавляется строка «Комиссия» автоматически, если включено у счёта |
| Возвраты и долги (минус-расход) | Галочка «Возврат» в форме расхода |
| «удали» | «Отменить» во всплывашке сразу после добавления + удаление любой записи в истории |
| Изменение транзакций | Изменение любой записи (кроме перевода — его удалить и создать заново) |
| «баланс», «баланс все», «баланс сбер» | Экран «Счета»: итог, балансы, дельта месяца; нажмите на счёт — его история |
| Лимиты (лист «Категории») | Прогресс трат по категориям с лимитом за текущий месяц |
| Лист «Сводка» | Экран «Сводка»: доходы/расходы/дельта по месяцам, график, категории, расход в день |

Перед изменением или удалением строки приложение перечитывает её из таблицы и сверяет —
если бот или вы успели что-то поменять, операция отменяется, а не удаляет чужую строку.

## 1. Настройка Google Cloud (один раз)

1. https://console.cloud.google.com → выберите проект (можно `calcium-petal-398717`).
2. **APIs & Services → Library**: включите **Google Sheets API**, **Google Picker API** и **Google Drive API**.
3. **OAuth consent screen** (Google Auth Platform): тип *External*, приложение «Бюджет»,
   в **Audience → Test users** добавьте свою почту. В статусе *Testing* войти сможете только вы, но
   продление входа Google отзывает через 7 дней. Чтобы не входить каждую неделю, после публикации
   сайта (раздел 4) переведите приложение в *In production*.
4. **Credentials → Create credentials → OAuth client ID → Web application.**
   Authorized JavaScript origins: `http://localhost:5173`. Скопируйте Client ID.

5. **Data Access → Add or remove scopes**: `.../auth/drive.file`, `.../auth/drive.appdata`, `openid`,
   `.../auth/userinfo.email`.
6. **Credentials → Create credentials → API key**: API restrictions — Google Picker API,
   Application restrictions — Websites, `http://localhost:5173/*`. Скопируйте ключ.
7. Номер проекта (Project number) — на главной странице консоли, карточка Project info.
8. Для продления входа нужен Client secret того же OAuth-клиента (Credentials → ваш клиент).
   Его не вписывают в `.env.local`: он нужен только воркеру, см. раздел 3.

Если раньше создавали ключ для `http://localhost:8000` — просто добавьте в него ещё и `http://localhost:5173`.

## 2. Запуск

```bash
npm install
cp .env.example .env.local   # и впишите Client ID, API key и номер проекта
npm run dev                  # http://localhost:5173
```

При первом входе Google предупредит, что приложение не проверено, — для личного приложения
в режиме Testing это нормально: «Продолжить». Затем выберите таблицу бюджета в окне Google Диска.

Другие команды: `npm run build` — сборка в `dist/`, `npm test` — тесты расчётов.

## 3. Продление входа

Токен Google живёт около часа. Продлевать его умеет только сервер, который знает Client secret.
Есть два варианта, нужен один. Его адрес указывается в `VITE_AUTH_URL`.

### Google Apps Script (открывается без VPN)

Скрипт работает в вашем аккаунте Google. Refresh-токены он хранит в своих свойствах, браузер
получает только случайный ключ к ним.

1. https://script.google.com → **Новый проект**. Замените содержимое `Код.gs` на `apps-script/Code.gs`
   и сохраните.
2. Настройки проекта (шестерёнка) → **Свойства скрипта**: добавьте `GOOGLE_CLIENT_ID` и
   `GOOGLE_CLIENT_SECRET`.
3. В редакторе выберите функцию `check` → **Выполнить** и разрешите доступ. В журнале должно
   появиться «Всё готово».
4. **Начать развертывание → Новое развертывание → Веб-приложение**. Запуск от имени: **от моего
   имени**, доступ: **все** (не «все, у кого есть аккаунт Google»).
5. Впишите адрес вида `https://script.google.com/macros/s/…/exec` в `VITE_AUTH_URL`.

Чтобы обновить код с тем же адресом: **Управление развертываниями → Изменить → Новая версия**.
Новое развертывание получит другой адрес.

### Cloudflare Worker

`workers.dev` может не открываться без VPN. Воркер хранит у себя
только Client secret и обменивает код входа на refresh-токен. Refresh-токен он шифрует своим
ключом и отдаёт браузеру, сам ничего не хранит. Браузер хранит только зашифрованную строку.

Локально:

```bash
cp worker/.dev.vars.example worker/.dev.vars   # впишите Client ID, Client secret и SEAL_KEY
cd worker && npx wrangler dev                  # http://localhost:8787
```

В `.env.local` приложения: `VITE_AUTH_URL=http://localhost:8787`. Пустое значение — вход без
продления, как раньше.

В Cloudflare (бесплатный план):

```bash
cd worker
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put SEAL_KEY
npx wrangler deploy
```

В `worker/wrangler.toml` в `ALLOWED_ORIGINS` перечислите через запятую адреса сайта, с которых
разрешён вход. В `VITE_AUTH_URL` сайта впишите адрес воркера (`https://budget-auth.<аккаунт>.workers.dev`).
Если сменить SEAL_KEY, все устройства один раз войдут заново.

## 4. Публикация на GitHub Pages

Сборку и выкладку делает `.github/workflows/pages.yml` при каждом push в `main`, вручную —
Actions → Pages → Run workflow. Сайт открывается по адресу `https://<логин>.github.io/<репозиторий>/`.

1. Создайте репозиторий на GitHub и запушьте в него код. На бесплатном плане Pages работает
   только для публичного репозитория.
2. Settings → Pages → Source: **GitHub Actions**.
3. Settings → Secrets and variables → Actions → вкладка Variables: заведите `VITE_GOOGLE_CLIENT_ID`,
   `VITE_GOOGLE_API_KEY`, `VITE_GOOGLE_APP_ID`, `VITE_AUTHOR` и `VITE_AUTH_URL` с теми же
   значениями, что в `.env.local`. `VITE_AUTH_URL` — адрес скрипта или воркера, не `localhost`.
4. Google Cloud Console:
   - OAuth-клиент → Authorized JavaScript origins: `https://<логин>.github.io` (без пути);
   - API key → Website restrictions: `https://<логин>.github.io/*`.
5. Google Auth Platform → **Branding**: Home page `https://<логин>.github.io/<репозиторий>/`,
   Privacy policy `https://<логин>.github.io/<репозиторий>/privacy.html`, Authorized domains
   `<логин>.github.io`. Логотип не загружайте: с ним Google потребует проверку. Затем
   **Audience → Publish app**.
6. Если используете воркер: добавьте `https://<логин>.github.io` в `ALLOWED_ORIGINS` в `worker/wrangler.toml`
   и выполните `npx wrangler deploy`.

Путь сайта берётся из имени репозитория. Для репозитория `<логин>.github.io` сайт живёт в корне.
Локально собрать с тем же путём: `BASE_PATH=/budget2.0/ npm run build`. В Git Bash добавьте
`MSYS_NO_PATHCONV=1` перед командой, иначе путь превратится в путь Windows.

## 5. На iPhone

Для iPhone сайт должен открываться по https, например с GitHub Pages (раздел 4). Откройте его
в Safari: «Поделиться» → «На экран Домой».

## Важно

- Приложение видит только таблицу, которую вы выбрали в нём (доступ `drive.file`). Сменить таблицу: шестерёнка → «Сменить».
- Выбранная таблица и скрытые счета хранятся в скрытой папке приложения на Google Диске
  (доступ `drive.appdata`): их не видно в Диске, таблица не меняется, на новом устройстве они
  подтянутся после входа.
- С сервером входа (раздел 3) вход продлевается сам. Без него токен живёт около часа, потом нужно нажать «Войти».
- Если сервер входа недоступен, вход идёт напрямую через Google и держится около часа. Когда сервер
  снова доступен, продление возвращается само.
- Без сети приложение показывает последние данные, новые записи уходят в таблицу, когда появится связь.
- Client ID, API key и номер проекта не секретные: API key ограничен адресами сайта и Picker API.
  Client secret и SEAL_KEY секретные: только в `worker/.dev.vars` (не коммитится) и в секретах Cloudflare.
- Если параллельно работает бот МОбс, он пишет в свою таблицу. Чтобы видеть одно и то же,
  выберите в приложении ту же таблицу, что у бота.

## Структура

```
src/
  lib/budget.ts      модель данных и все расчёты (чистые функции, покрыты тестами)
  lib/sheets.ts      клиент Google Sheets API
  lib/auth.tsx       вход через Google (Google Identity Services) и продление входа
  lib/authServer.ts  запросы к серверу входа (скрипт Google или воркер)
  lib/settings.ts    настройки: выбранная таблица и скрытые счета, синхронизация с Drive
  lib/drive.ts       файл настроек в скрытой папке приложения на Google Диске
  lib/outbox.ts      очередь записей, сделанных без сети
  hooks/useBudget.ts загрузка данных и операции записи (TanStack Query)
  components/        экраны: Счета, История, Сводка, формы добавления
  components/ui/     компоненты shadcn/ui
apps-script/         скрипт Google: обмен кода входа и продление токена
worker/              Cloudflare Worker: обмен кода входа и продление токена
```
