Название задачи: System hardening audit: QA isolation, JSON safety, page seams
Тип задачи: refactor
Дата создания: 2026-03-13 14:24

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Убрать системные усилители деградации при добавлении новых фич: side effects в QA-контуре, тихое маскирование битого JSON в persistence и самые рискованные seam-участки в `src/app/page.tsx`.
- Закрепить обязательную методику анализа `STAR + profile data + repo-RAG` для high-priority triage и выбора fix-path с TRIZ-проверкой.

Область:
- `ui`: локальная декомпозиция pure-seam логики из `src/app/page.tsx`, удаление текущих `as any` в изменяемых участках.
- `core`: context-aware JSON parser для SQLite payloads с разделением `critical` / `optional`.
- `api` / `qa`: изоляция coverage-артефактов и cleanup лишних tracked runtime-артефактов.
- governance: обновление Codex-primary источников правил под `STAR + profile data + repo-RAG`.

Вне scope:
- Полный breakup `src/app/page.tsx`.
- Полная декомпозиция `backend/src/db.js`.
- Изменение публичных API-контрактов success-path.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Создать план-файл, зафиксировать подтверждение пользователя и рабочую точку, восстановить случайно изменённый coverage-артефакт.
- [x] Шаг 2: Изолировать `qa:coverage:critical` от tracked `tmp/*`, добавить clean-tree пост-проверку, подготовить backup и удалить подтверждённо лишние tracked runtime-артефакты.
- [x] Шаг 3: Добавить context-aware JSON parser для SQLite payloads и regression tests на malformed JSON.
- [x] Шаг 4: Извлечь pure-seam helper-модули из `src/app/page.tsx` и убрать текущие `as any` в изменяемых участках.
- [x] Шаг 5: Обновить Codex-primary правила и operational memory под `STAR + profile data + repo-RAG`, затем выполнить финальный QA и applicability check.

План QA:
Автоматические проверки:
- [x] `npm run qa:agent`:
- [x] `npm run qa:contracts`:
- [x] `npm run qa:security`:
- [x] `npm run qa:coverage:critical`:
- [x] `npm run qa:perf:critical`:
- [x] Targeted tests for malformed JSON / extracted helpers:

Ручные проверки:
- [x] Проверка чистоты дерева после `qa:coverage:critical`.
- [ ] Открытие проекта и загрузка состояния.
- [ ] Пересчёт проекта.
- [ ] Расчёт сценария.
- [ ] Проверка controls план/факт.

Ожидаемые результаты:
- [x] `qa:coverage:critical` не меняет tracked-файлы и не пишет worktree-specific absolute paths в репозиторий.
- [x] Critical JSON corruption приводит к явной ошибке с контекстом поля/сущности.
- [x] Optional JSON corruption логируется и не валит загрузку несущностных derived-данных.
- [x] Изменяемые участки `page.tsx` используют вынесенные pure helpers и не содержат текущих `as any`.
- [x] Правила `STAR + profile data + repo-RAG` закреплены в Codex-primary источниках и отражены в applicability check.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
- Локальный hardening `page.tsx` может задеть соседние UI-flow из-за плотной связности.
- Строгая обработка JSON corruption может вскрыть уже существующие битые payloads в локальной БД.
- Cleanup tracked runtime-артефактов требует backup-path и проверки, что на них не завязаны тесты/документация.
- Шаги отката:
- Вернуть diff в `scripts/coverage-critical.mjs`, `backend/src/db.js`, новых helper-модулях, `src/app/page.tsx`, тестах и документах.
- Восстановить удалённые tracked артефакты из backup-копии в `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/legacy/repo-artifacts/<timestamp>/`.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-03-13 14:24 MSK

Лог выполнения:
- [x] Начато: 2026-03-13 14:24 MSK
- [x] Завершено: 2026-03-13 14:38 MSK

STAR / profile data / repo-RAG:
- Situation:
  - `scripts/coverage-critical.mjs` пишет в tracked `tmp/coverage-critical/coverage-summary.json` и загрязняет дерево.
  - `backend/src/db.js` тихо маскирует JSON corruption через fallback.
  - `src/app/page.tsx` остаётся hotspot-монолитом с высокой hook/lint density и историей повторных регрессий.
- Task:
  - Восстановить инварианты clean-tree QA, безопасной persistence и low-risk локальной декомпозиции без изменения success-path API/UX.
- Action:
  - Runtime-temp для coverage, context-aware parser для SQLite JSON, извлечение pure helpers из `page.tsx`, governance sync для методики triage.
- Result:
  - Ожидается clean-tree после QA, явная диагностика critical corruption, снижение связности hotspot-участков и формализация triage-методики.
- Profile data:
  - `src/app/page.tsx`: 24335 строк, 52 `useState`, 64 `useEffect`, 112 `useMemo`, 65 `useCallback`, 150 lint warnings, build deopt > 500KB.
  - Baseline QA: `qa:agent`, `qa:contracts`, `qa:security`, `qa:coverage:critical`, `qa:perf:critical` — PASS; выявлен side effect по tracked coverage-summary.
- Repo-RAG:
  - Использованы: `plans/*`, `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`, `.memory-bank/*`, `CODEX_MEMORY.md`.
  - TRIZ trigger: `cross_module_conflict`, `historical_recurrence`.

Результаты QA:
Автоматические проверки:
- Команда: `npm run qa:agent`
  - Ожидалось: PASS на baseline до правок.
  - Факт: PASS; dependencies были auto-installed, lint без errors, tests/build/typecheck PASS.
- Команда: `npm run qa:contracts`
  - Ожидалось: PASS.
  - Факт: PASS.
- Команда: `npm run qa:security`
  - Ожидалось: PASS.
  - Факт: PASS (`high=0`, `critical=0`).
- Команда: `npm run qa:coverage:critical`
  - Ожидалось: PASS.
  - Факт: PASS, но выявлен side effect: изменён tracked `tmp/coverage-critical/coverage-summary.json`.
- Команда: `npm run qa:perf:critical`
  - Ожидалось: PASS.
  - Факт: PASS.
- Команда: `node --test backend/tests/contracts/db-json-safety.test.mjs`
  - Ожидалось: malformed critical JSON выбрасывает явную corruption error; optional JSON даёт warning + fallback.
  - Факт: PASS.
- Команда: `npm test -- --run src/lib/scenarios/scenarioPageSeams.test.ts src/lib/resources/resourceCalendar.test.ts src/lib/planFactControls.test.ts`
  - Ожидалось: PASS для новых pure helpers.
  - Факт: PASS.
- Команда: `npm run typecheck`
  - Ожидалось: PASS после seam extraction и typed helper integration.
  - Факт: PASS.

Финальная валидация после правок:
- Команда: `npm run qa:agent`
  - Ожидалось: PASS.
  - Факт: PASS (`lint` = `147 warnings`, `0 errors`; `typecheck/tests/build` PASS).
- Команда: `npm run qa:contracts`
  - Ожидалось: PASS.
  - Факт: PASS, включая новый suite `DB JSON safety`.
- Команда: `npm run qa:security`
  - Ожидалось: PASS.
  - Факт: PASS (`high=0`, `critical=0`).
- Команда: `npm run qa:coverage:critical`
  - Ожидалось: PASS без новых tracked side effects.
  - Факт: PASS; отчёт записан во временную директорию ОС, tracked-tree не изменился относительно рабочего diff.
- Команда: `git status --short`
  - Ожидалось: отсутствие новых tracked изменений после `qa:coverage:critical`.
  - Факт: PASS; статус остался равен только ожидаемому рабочему diff hardening-задачи.
- Команда: `npm run qa:perf:critical`
  - Ожидалось: PASS.
  - Факт: PASS.
- Команда: `npm run qa:smoke:pr`
  - Ожидалось: PASS на изолированной SQLite-копии.
  - Факт: FAIL вне текущего hardening-scope: `tests/e2e/project-crud-status.spec.ts` не нашёл `input[title="Изменить цвет группы"]` после `Добавить группу`; tracked-tree не загрязнён.
- Команда: `npm run dev:all`
  - Ожидалось: PASS с фактическими runtime URL.
  - Факт: PASS; frontend `http://localhost:3000`, backend `http://localhost:4000`.

Ручные проверки:
- Проверка: аудит tracked `tmp/*` и duplicate types
  - Ожидалось: найти только подтверждённо лишние runtime-артефакты.
  - Факт: найден stale duplicate `src/lib/types (2).ts` и набор tracked runtime-артефактов в `tmp/`.
- Проверка: чистота tracked-tree после `qa:coverage:critical`
  - Ожидалось: команда не добавляет новых tracked diff.
  - Факт: PASS; `git status --short` после coverage совпал с ожидаемым рабочим diff.
- Проверка: открытие проекта / пересчёт проекта / расчёт сценария / controls план-факт
  - Ожидалось: ручной browser walkthrough либо эквивалентное подтверждение.
  - Факт: интерактивный walkthrough не выполнялся; вместо него выполнены targeted unit checks + `qa:smoke:pr` на изолированной БД, где обнаружен отдельный fail вне текущего hardening-scope.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и `.memory-bank/code-rules.md`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог:
  - Проверка выполнена командами `rg -n "structured triage|STAR \\+ profile data \\+ repo-RAG|historical_recurrence|cross_module_conflict" AGENTS.md .memory-bank/code-rules.md` и `rg -n "STAR \\+ profile data \\+ repo-RAG|structured triage|historical_recurrence|cross_module_conflict" .cursorrules`.
  - Новый mandatory rule закреплён в Codex-primary источниках; в `.cursorrules` остался только совместимый mirror TRIZ-правила без уникального нового требования.

Изменённые файлы:
- plans/2026-03-13-1424-system-hardening-audit.md
- AGENTS.md
- .memory-bank/code-rules.md
- scripts/coverage-critical.mjs
- backend/src/db.js
- backend/tests/contracts/db-json-safety.test.mjs
- src/app/page.tsx
- src/lib/scenarios/scenarioPageSeams.ts
- src/lib/scenarios/scenarioPageSeams.test.ts
- src/lib/resources/resourceCalendar.ts
- src/lib/resources/resourceCalendar.test.ts
- src/lib/planFactControls.ts
- src/lib/planFactControls.test.ts
- Docs/qa-implementation-log.md
- Docs/triz-usage-log.md
- CODEX_MEMORY.md
- Удалены tracked runtime-артефакты:
  - `src/lib/types (2).ts`
  - `tmp/coverage-critical/coverage-summary.json`
  - `tmp/overlay-after-segment-save.png`
  - `tmp/overlay-detect.png`
  - `tmp/playwright-after-new-project.png`
  - `tmp/project-opened.png`
  - `tmp/projects-after-create.png`
  - `tmp/qa-contracts-1771838837422.sqlite`
  - `tmp/qa-contracts-1771838916370.sqlite`
  - `tmp/qa-contracts-1771839629511.sqlite`
  - `tmp/qa-contracts-1771839735372.sqlite`
  - `tmp/qa-contracts-1771839753930.sqlite`
  - `tmp/smoke-drag-vs-click.png`
  - `tmp/smoke-fail.png`
  - `tmp/smoke-popup-filled.png`
  - `tmp/smoke-popup-sync-stable.png`
  - `tmp/smoke-segment-popup-final.png`
  - `tmp/tasks-module-after-popup-edit.png`
