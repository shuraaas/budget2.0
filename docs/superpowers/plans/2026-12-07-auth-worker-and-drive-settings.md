# Долгий вход через воркер и настройки в Drive — план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** вход держится без ежечасного «Войти», скрытые счета и выбранная таблица общие для всех устройств.

**Architecture:** Cloudflare Worker меняет код GIS на токены и выдаёт браузеру refresh-токен, зашифрованный AES-GCM; приложение обновляет access-токен через воркер. Настройки — `settings.json` в `appDataFolder` с локальной копией и флагом «не отправлено».

**Tech Stack:** Cloudflare Workers (без зависимостей, WebCrypto), React 19, Google Identity Services code client, Drive API v3, vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-auth-worker-and-drive-settings-design.md`

## Global Constraints

- Без комментариев в коде. Client secret не читать и не вписывать: только `.dev.vars` (в .gitignore) и `wrangler secret put`.
- Node 22 для vitest: `export PATH="/c/Users/CHE26/AppData/Roaming/nvm/v22.21.0:$PATH"`.
- Без `VITE_AUTH_URL` приложение работает старым часовым входом.
- Новый набор доступов: `drive.file`, `drive.appdata`, `openid`, `email`.
- База: lint 7 предупреждений, тесты 82 passed / 4 skipped.

## Review Focus

- Refresh-токен отозван или протух — воркер отвечает 401, приложение показывает «Войти», данные и очередь на месте (тест воркера + тест googleApi).
- Нет сети при обновлении токена — сессия не сбрасывается, офлайн-режим работает (тест googleApi).
- Два устройства со старыми локальными скрытыми счетами — при переносе списки объединяются, а не затирают друг друга (тест settings).
- Настройки изменены офлайн — уходят в Drive при появлении сети, чужая версия их не затирает (тест settings).
- Запрос с чужого Origin или без `X-Requested-With` — воркер отказывает (тест воркера).

---

### Task 1: Воркер

**Files:** Create `worker/src/index.ts`, `worker/src/seal.ts`, `worker/src/index.test.ts`, `worker/wrangler.toml`, `worker/.dev.vars.example`, `tsconfig.worker.json`; Modify `tsconfig.json`, `.gitignore`.

**Interfaces — Produces:**
- `seal(text: string, key: string): Promise<string>` (`v1.<iv>.<ct>`, base64url), `unseal(sealed: string, key: string): Promise<string>`.
- HTTP: `POST /exchange { code, redirectUri? } → { accessToken, expiresIn, scope, email, sealed | null }`; `POST /refresh { sealed } → { accessToken, expiresIn, scope }` или 401 `{ error: 'invalid_grant' }`; `POST /revoke { sealed } → { ok }`.

- [ ] Тесты: seal/unseal туда-обратно, чужой ключ — ошибка; 403 для чужого Origin; 400 без `X-Requested-With`; OPTIONS — CORS-заголовки; exchange отправляет `redirect_uri=postmessage`, возвращает email из id_token и sealed; exchange без refresh_token — `sealed: null`; refresh при `invalid_grant` — 401; битый sealed — 401; revoke зовёт Google revoke.
- [ ] Реализация, тесты зелёные, `tsc -b` проверяет воркер.

### Task 2: Вход через воркер

**Files:** Modify `src/lib/config.ts`, `src/lib/sheets.ts`, `src/lib/sheets.test.ts`, `src/lib/auth.tsx`, `.env.example`.

**Interfaces — Produces:**
- `config.authUrl` из `VITE_AUTH_URL`.
- `setAuthHandlers(getToken: () => Promise<string | null>, renew: () => Promise<string | null>)`.
- `googleApi<T>(url, init?)` — общий клиент Google API с повтором после 401.

- [ ] Тесты googleApi: 401 → renew → повтор с новым токеном; renew вернул null → AuthError; fetch упал → NetworkError.
- [ ] auth: code client при `authUrl`, обмен через воркер, `sealed` в localStorage, обновление за 5 минут до истечения / при запуске / при `online`, 401 воркера — токен и sealed сброшены, сессия остаётся; выход отзывает через воркер.

### Task 3: Настройки в Drive

**Files:** Create `src/lib/settings.ts`, `src/lib/settings.test.ts`, `src/lib/drive.ts`, `src/hooks/useSettings.ts`; Modify `src/lib/spreadsheet.tsx`, `src/hooks/useHiddenAccounts.ts`, `src/hooks/useOutbox.ts`, `src/App.tsx`, `src/components/SpreadsheetScreen.tsx`.

**Interfaces — Produces:**
- `interface Settings { version: 1; spreadsheet: { id: string; name: string } | null; hidden: Record<string, string[]>; updatedAt: number }`
- `createSettingsStore(io)` с `get()`, `subscribe()`, `update(fn)`, `applyRemote(s)`, `markClean(updatedAt)`, `reset()`.
- `syncSettings(store, drive: { read(): Promise<unknown | null>; write(s: Settings): Promise<void> })`.
- `readLegacy(get: (k) => string | null, keys: string[]): Settings | null`.

- [ ] Тесты: parse отбрасывает мусор; legacy собирает таблицу и скрытые счета; update ставит dirty; sync: dirty → write и clean; не dirty → applyRemote; перенос + удалённый файл → объединение; удалённого нет → write.
- [ ] Реализация, выбор таблицы и скрытые счета читают и пишут через store; синхронизация при входе, появлении сети и изменениях; выход очищает локальную копию.

### Task 4: Проверка

- [ ] tsc, lint, тесты, сборка.
- [ ] Браузер без `VITE_AUTH_URL`: старый вход и настройки работают.
- [ ] С воркером (`wrangler dev`, секрет вносит пользователь): вход, refresh-токен выдан, обновление токена, настройки в Drive.
