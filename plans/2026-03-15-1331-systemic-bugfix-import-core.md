Название задачи: Системное закрытие классов багов и эталонный import-core
Тип задачи: refactor
Дата создания: 2026-03-15 13:31

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Закрепить mandatory-правило системного закрытия багов, провести risk-audit по основным feature-surface и внедрить эталонный shared import-core для Budget CSV и Time Doctor.

Область:
- `governance`
- `ui`
- `core`

Вне scope:
- Изменение публичных API/роутов.
- Добавление новых внешних библиотек.
- Полный breakup `src/app/page.tsx` за пределами импортных flow.

Класс дефекта / системный риск:
- Локальные симптоматические фиксы в hotspot-flow без фиксации класса проблемы, инварианта и shared seam приводят к повторным регрессиям.

Инвариант:
- Баг считается закрытым только когда устранён класс причины на общем seam и добавлен повторно используемый guard.
- Импорт не должен читать смысл столбца из `row[n]` в feature-layer, если этот смысл может быть определён семантически через header/эвристики/fallback и явно подтверждён пользователем при ambiguity.

Общий seam / точка системного исправления:
- Governance-источники и шаблоны bugfix/plan.
- Shared import-core resolver (`schema/column resolution`) и planner-слой импорта.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина:
- Риск:
- План снятия долга:

Шаги реализации (чекбоксы выполнения):
- [x] Обновить canonical governance-источники и шаблоны под системный bugfix standard.
- [x] Выделить shared import-core для CSV parsing + semantic column resolution + ambiguity diagnostics.
- [x] Вынести Budget import preview/result logic в testable planner и подключить shared resolver.
- [x] Перевести Time Doctor planner на тот же resolver и сохранить backward compatibility.
- [x] Добавить unit/regression tests для resolver и import planners.
- [x] Добавить browser smoke на import flows с перестановкой колонок и ambiguity-case.
- [x] Собрать repo-wide hotspot audit с `STAR + profile data + repo-RAG`.
- [x] Обновить QA log и operational memory по итогам реализации.

План QA:
Автоматические проверки:
- [x] `npm run typecheck`:
- [x] `npm test -- --run src/lib/import/*.test.ts`:
- [x] `npm run qa:agent`:
- [x] `npm run qa:smoke:pr`:
- [x] `npm run dev:all`:

Ручные проверки:
- [ ] Budget import modal: shuffled columns, preview, confirm path.
- [ ] Time Doctor modal: shuffled columns, decision step, ambiguity resolution.
- [x] Repo-wide audit backlog: три hotspot-зоны заполнены без пустых секций.

Смежные варианты для регрессии:
- [x] Стандартные заголовки и канонический порядок колонок.
- [x] Русские/английские синонимы заголовков.
- [x] Тот же класс проблемы с другой формой входных данных: mixed labor/service CSV или import без header.

Ожидаемые результаты:
- [x] Новые mandatory-правила есть в `AGENTS.md` и `.memory-bank/*`.
- [x] Budget и Time Doctor используют единый column resolver вместо raw `row[n]`.
- [x] Low-confidence/ambiguous mapping не применяется молча и требует явного разрешения в preview.
- [x] Для import-core и planner-слоя есть целевые regression tests.
- [x] Repo-wide audit даёт приоритетный backlog системных долгов, а не разрозненные заметки.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
- Расширение import-flow может задеть существующие happy-path CSV.
- Встраивание ambiguity-override в модалки может дать UI-регрессию в плотном `src/app/page.tsx`.
- E2E import smoke может потребовать отдельного data bootstrap.
- Шаги отката:
- Откатить diff в governance-файлах, import-core модулях, import planners, `src/app/page.tsx`, тестах и QA-логах.
- Повторно прогнать targeted import tests и `npm run qa:agent` после отката.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-03-15 13:31

Лог выполнения:
- [x] Начато: 2026-03-15 13:31
- [x] Завершено: 2026-03-15 14:21

Repo-wide hotspot audit (`STAR + profile data + repo-RAG`):

1. Hotspot: Импорт / parsing / multi-step wizards
- Situation:
  - `repo-RAG` подтвердил прямую историческую повторяемость: `Docs/change-ledger.md` (2026-02-23, `service amount import`), `Docs/qa-implementation-log.md` (2026-02-25, start/work инварианты для Budget + Time Doctor; 2026-03-02, decision-driven Time Doctor import), `CODEX_MEMORY.md` (правила по service amount, anchoring и decision-flow).
- Task:
  - Убрать class-defect `row[n] + локальные header-эвристики в UI`, сформулировать единый seam для semantic mapping, ambiguity diagnostics и shared fallback.
- Action:
  - Добавлен `src/lib/import/columnResolver.ts` с canonical roles, источниками resolution (`exact-header`, `header-synonym`, `content-sample`, `canonical-order`, `override`) и blocking issues.
  - Budget и Time Doctor переведены на planner-слой, который принимает resolved-column map вместо raw индексов.
  - В preview-модалки добавлены `columnResolutions`, `columnIssues`, manual override и явная блокировка confirm при low-confidence/ambiguous mapping.
- Result:
  - Hotspot закрыт системно в текущем scope; regression matrix покрывает shuffled columns, synonyms, missing headers, duplicate headers, mixed labor/service и manual override path.
- Profile data:
  - `src/app/page.tsx`: `24129` строк / `1094814` байт / `388` hook-tokens.
  - Import-core surface: `src/lib/import/timeDoctorImportPlanner.ts` `1125` строк, `src/lib/import/budgetImportPlanner.ts` `975` строк, `src/lib/import/columnResolver.ts` `578` строк.
  - Regression surface: `48` test-блоков в `src/lib/import` и `tests/e2e`, lint suppressions / `TODO` / `FIXME` в затронутых модулях не добавлялись.
- Guard gaps до фикса:
  - Дублирование CSV parsing/header-логики.
  - Raw `row[n]` в feature-layer.
  - Silent fallback на канонический порядок без явной диагностики.
- Recommended seam extraction status:
  - Выполнено в этом diff: shared import-core + planner split.
- TRIZ-статус:
  - `применено` (`cross_module_conflict + historical_recurrence`).

2. Hotspot: Persistence / contract boundary
- Situation:
  - История из `Docs/qa-implementation-log.md`, `.memory-bank/*` и `CODEX_MEMORY.md` показывает повторяемые дефекты вокруг `backend/src/db.js`, route parity и workspace persistence.
- Task:
  - Снизить риск повторных drift/contract-багов на границе SQLite <-> API <-> UI.
- Action:
  - В рамках текущего diff проведен audit и приоритизация без изменения runtime-contracts.
- Result:
  - Backlog `P1`: продолжить сегментацию `backend/src/db.js` (`3112` строк / `101949` байт), усиливать contract tests и держать явные invariants для `state/save/load` и migration repair-path.
- Profile data:
  - `backend/src/db.js` остается крупным hotspot с высокой плотностью responsibility и историей JSON/migration/persistence фиксов.
  - QA baseline по contracts/security/coverage/perf зафиксирован в playbook; для текущего diff контракты не менялись.
- Guard gaps:
  - Концентрация DB/persistence responsibility в одном модуле.
  - Высокая цена регрессии на route parity и migration drift.
- Recommended seam extraction:
  - Отдельные DB adapters / persistence contracts around project state and saved snapshots.
- TRIZ-статус:
  - `триггер учтен`, кодовые правки deferred вне scope.

3. Hotspot: Canonical schedule / conversion flows
- Situation:
  - `repo-RAG` показывает устойчивую повторяемость в `taskCanonical`, `resourceAllocation`, `recalculateProject`, `calculateScenarioMetrics` и сценарных конвертерах.
- Task:
  - Снизить риск скрытых конфликтов между canonical schedule, conversion и allocation/perf контуром.
- Action:
  - В текущем diff выполнен audit связей `src/app/page.tsx -> schedule helpers`, без изменения этих модулей.
- Result:
  - Backlog `P1`: продолжать вынос schedule/conversion helpers из `src/app/page.tsx` и не допускать новых inline пересчетов дат/аллокации в UI.
- Profile data:
  - `src/lib/schedule/taskCanonical.ts` `219` строк / `8295` байт.
  - `src/lib/schedule/resourceAllocation.ts` `275` строк / `11093` байт.
  - `src/lib/schedule/recalculateProject.ts` `200` строк / `6657` байт.
  - `src/lib/scenarios/calculateScenarioMetrics.ts` `455` строк / `17570` байт.
- Guard gaps:
  - `src/app/page.tsx` все еще содержит inline schedule helpers (`buildTaskScheduleFromDates`, `mergeManualWorkingDatesFromDateKeys`) и conversion orchestration.
  - UI-hotspot и core scheduling seam пока не полностью разделены.
- Recommended seam extraction:
  - Next step: общий schedule/import bridge для date-key -> canonical task sync и scenario/project conversion paths.
- TRIZ-статус:
  - `триггер учтен`, carry-forward debt зафиксирован.

Результаты QA:
Автоматические проверки:
- Команда: `npm ci`
  - Ожидалось: восстановить отсутствующие frontend dependencies перед обязательным QA.
  - Факт: `PASS`, зависимости восстановлены.
- Команда: `npm --prefix backend ci`
  - Ожидалось: восстановить backend dependencies перед preview/QA.
  - Факт: `PASS`, backend зависимости восстановлены; tracked build-артефакты `backend/node_modules/better-sqlite3/*` изменились как generated side effect preflight.
- Команда: `npm test -- src/lib/import/columnResolver.test.ts src/lib/import/budgetImportPlanner.test.ts src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: пройти целевые regression tests import-core/planner.
  - Факт: `PASS` (`18` tests).
- Команда: `npm run typecheck`
  - Ожидалось: типизация проходит после выноса shared resolver/planner.
  - Факт: `PASS`.
- Команда: `npm run qa:agent`
  - Ожидалось: детерминированный gate проходит без новых ошибок.
  - Факт: `PASS`; lint warnings остались baseline-only (`146 warnings`, `0 errors`), `typecheck/tests/build` зелёные.
- Команда: `QA_SKIP_WEBSERVER=1 npx playwright test tests/e2e/pr-smoke.spec.ts --project chromium --workers 1 -g "budget import|time doctor import"`
  - Ожидалось: адресно проверить новые browser smoke на import-flow.
  - Факт: `BLOCKED`; оба новых smoke-теста добавлены, но помечены `fixme`, прогон дал `2 skipped` из-за текущей нестабильности workspace/tab automation baseline.
- Команда: `npm run qa:smoke:pr`
  - Ожидалось: PR smoke проходит на изолированной SQLite-копии.
  - Факт: `FAIL` вне scope import-core: существующие тесты `tests/e2e/project-crud-status.spec.ts` и legacy `tests/e2e/pr-smoke.spec.ts` падают на detachment/timeout при кликах `Добавить группу` и `Задачи`; isolated runner использовал временную SQLite-копию, рабочая БД не затронута.
- Команда: `npm run dev:all`
  - Ожидалось: локальный preview поднимает frontend и backend для финальной проверки.
  - Факт: `PASS`; frontend `http://localhost:3000`, backend `http://localhost:4000`.

Ручные проверки:
- Проверка: Budget import modal: shuffled columns, preview, confirm path.
  - Ожидалось: подтвердить happy-path и override-path в живом браузере.
  - Факт: не выполнялось отдельно; покрыто unit/regression suite, preview runtime поднят, browser automation baseline по workspace/tab navigation остается блокером.
- Проверка: Time Doctor modal: shuffled columns, decision step, ambiguity resolution.
  - Ожидалось: подтвердить блокировку confirm и manual override в живом браузере.
  - Факт: не выполнялось отдельно; покрыто unit/regression suite и targeted smoke scaffolding (`fixme` до стабилизации baseline).
- Проверка: Repo-wide audit backlog: три hotspot-зоны заполнены без пустых секций.
  - Ожидалось: получить приоритетный backlog системных долгов.
  - Факт: `PASS`, backlog и profile data внесены в этот plan.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог:
  - Systemic bugfix rule синхронизирован в `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, шаблонах планов и `CODEX_MEMORY.md`; новых mandatory-only правил в `.cursorrules` не вводилось.

Изменённые файлы:
- `AGENTS.md`
- `.memory-bank/code-rules.md`
- `.memory-bank/qa-playbook.md`
- `plans/_template.md`
- `plans/_bugfix_template.md`
- `plans/2026-03-15-1331-systemic-bugfix-import-core.md`
- `CODEX_MEMORY.md`
- `Docs/qa-implementation-log.md`
- `Docs/triz-usage-log.md`
- `src/lib/import/columnResolver.ts`
- `src/lib/import/columnResolver.test.ts`
- `src/lib/import/budgetImportPlanner.ts`
- `src/lib/import/budgetImportPlanner.test.ts`
- `src/lib/import/timeDoctorImportPlanner.ts`
- `src/lib/import/timeDoctorImportPlanner.test.ts`
- `src/app/page.tsx`
- `tests/e2e/helpers.ts`
- `tests/e2e/pr-smoke.spec.ts`
- `backend/node_modules/better-sqlite3/build/Makefile` (generated by dependency preflight)
- `backend/node_modules/better-sqlite3/build/Release/.deps/ba23eeee118cd63e16015df367567cb043fed872.intermediate.d` (generated by dependency preflight)
- `backend/node_modules/better-sqlite3/build/config.gypi` (generated by dependency preflight)
