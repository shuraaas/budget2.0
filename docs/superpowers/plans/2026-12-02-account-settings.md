# Настройка счетов: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** панель настройки счетов в приложении: добавить, удалить (только без операций), назначить основным, включить и выключить.

**Architecture:** чистые функции для строк и проверок в `src/lib/accounts.ts`, запись через `src/lib/sheets.ts`, мутации в `useBudget.ts`, UI в `src/components/AccountSettings.tsx`, открывается шестерёнкой в шапке `AccountsPage`.

**Tech Stack:** React 19, TanStack Query, Google Sheets API v4, shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-account-settings-design.md`

## Global Constraints

- Таблица в локали ru_RU: разделитель аргументов в формулах `;`.
- Формула баланса строки N: `=FN+SUMIFS('Доходы'!$E$2:$E;'Доходы'!$C$2:$C;DN)-SUMIFS('Расходы'!$F$2:$F;'Расходы'!$D$2:$D;DN)`.
- Флаги «Вкл» (B) и «Основной» (C) пишутся числами 1 и 0.
- Без комментариев в коде.

## Review Focus

- Название нового счёта с пробелами по краям или в другом регистре, чем существующее: считается дублем.
- Название, начинающееся с `=`, `+`, `-`, `@`: пишется как текст, не формула.
- Строка счёта сдвинулась после загрузки (кто-то удалил счёт в таблице): запись отменяется с понятной ошибкой.
- Удаление счёта, по которому операция появилась после загрузки: проверка по свежим данным.
- ID в листе не числа или пустые: следующий ID считается только по числовым.

---

### Task 1: Чистые функции счетов

**Files:** Create `src/lib/accounts.ts`, `src/lib/accounts.test.ts`

**Produces:**
- `nextAccountId(accounts: Account[]): number`
- `balanceFormula(row: number): string`
- `newAccountRow(a: NewAccount, id: number): Row` где `NewAccount = { name: string; synonyms: string[]; start: number; currency: string }`; столбец G пустой.
- `validateNewAccount(accounts: Account[], name: string): string | null`
- `mainChanges(accounts: Account[], target: Account): FlagChange[]` где `FlagChange = { row: number; name: string; enabled?: boolean; main?: boolean }`
- `opsCount(data: BudgetData, name: string): number`

- [ ] Тесты: `nextAccountId` для ID 27850, 44799, 'abc' даёт 44800, для пустого списка 1; `balanceFormula(14)` равна строке из Global Constraints с N=14; `newAccountRow` даёт `[id, 1, 0, name, 'а, б', start, '', 0, 0, 0, 0, currency]`, имя `=x` пишется как `'=x`; `validateNewAccount` для `' '` даёт «Введите название», для ` наличные ` при существующем «Наличные» даёт «Счёт с таким названием уже есть»; `mainChanges` для выключенного target даёт `{enabled: true, main: true}` у target и `{main: false}` у прежнего основного; `opsCount` считает расходы и доходы по точному названию.
- [ ] `npx vitest run src/lib/accounts.test.ts` падает, затем реализация, затем проходит.

### Task 2: Запись в таблицу и мутации

**Files:** Modify `src/lib/sheets.ts`, `src/hooks/useBudget.ts`

**Produces:** в `sheets.ts` `writeCells(cells: { range: string; value: Cell }[]): Promise<void>` (values:batchUpdate, USER_ENTERED). В `useBudgetMutations` мутации `addAccount(NewAccount)`, `setAccountFlags(FlagChange[])`, `deleteAccount(Account)`.

- [ ] `addAccount`: append строки, затем `writeCells` формулы баланса в G возвращённой строки.
- [ ] `setAccountFlags`: для каждой строки `readRow(SHEETS.accounts, row, 'D')`, сверка D с `name`, иначе ошибка «Таблица изменилась…»; затем один `writeCells`.
- [ ] `deleteAccount`: `fetchAll`, `opsCount` по свежим данным больше 0 даёт ошибку с числом операций; сверка строки; `deleteRows`.
- [ ] `npm run build` проходит.

### Task 3: Панель настройки

**Files:** Create `src/components/AccountSettings.tsx`; Modify `src/components/AccountsPage.tsx`

- [ ] Шестерёнка в `PageHeader` открывает Sheet «Настройка счетов»: строки со звездой, названием и балансом, переключателем и кнопкой удаления; форма добавления.
- [ ] Основной нельзя выключить: переключатель недоступен, подсказка.
- [ ] Удаление: при `opsCount > 0` диалог «По счёту N операций, удалить нельзя» с кнопкой «Выключить»; иначе подтверждение «Удалить счёт?».
- [ ] Проверка в браузере на реальной таблице: добавить тестовый счёт, сделать основным, выключить, вернуть основной, удалить тестовый счёт.
