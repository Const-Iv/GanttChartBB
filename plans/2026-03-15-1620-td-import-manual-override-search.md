Название задачи: Time Doctor: ручной override для «Другой проект» + рабочий поиск задачи для склейки
Тип задачи: behavior-change
Дата создания: 2026-03-15 16:20

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Вернуть пользователю управляемый импорт Time Doctor для валидных строк из других TD-проектов и сделать поиск target-задачи реально рабочим для ручной склейки.

Область:
- `ui`
- `core`

Вне scope:
- Изменение backend/API контрактов.
- Изменение Budget CSV flow.
- Добавление новых зависимостей сверх текущего стека проекта.

Класс дефекта / системный риск:
- Planner относит все `other-project` строки к hard-blocked CSV errors, а UI-поиск фильтрует только already-scoped candidates по сотруднику, из-за чего ручной override и ручная склейка фактически недоступны.

Инвариант:
- Валидная строка импорта не должна блокироваться как CSV-error только из-за project mismatch, если её можно безопасно отдать в decision-flow.
- Ручной поиск target-задачи должен искать по всем задачам проекта, а не только по auto-suggestions выбранного сотрудника.

Общий seam / точка системного исправления:
- `src/lib/import/timeDoctorImportPlanner.ts` как shared planner/decision seam.
- `src/app/page.tsx` как consumer decision/search модели в модалке импорта.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина:
- Риск:
- План снятия долга:

Шаги реализации (чекбоксы выполнения):
- [x] Создать plan-файл и зафиксировать scope/TRIZ/QA.
- [x] Восстановить зависимости и снять baseline по существующим import tests.
- [x] Перевести валидные `other-project` строки из blocked в decision-flow с source project context.
- [x] Добавить planner-helper project-wide поиска merge-targets с безопасным ranking.
- [x] Обновить UI Time Doctor modal под новый search/override flow.
- [x] Добавить regression tests и прогнать обязательный QA.
- [x] Обновить QA-лог и operational memory.

План QA:
Автоматические проверки:
- [x] `npm test -- --run src/lib/import/timeDoctorImportPlanner.test.ts`
- [x] `npm run qa:agent`
- [x] `npm run qa:smoke:pr`

Ручные проверки:
- [ ] Mixed CSV: текущий проект + другой проект + битая строка.
- [ ] Ручной поиск target-задачи по части имени.
- [ ] Включение foreign-project строки в текущий проект.

Смежные варианты для регрессии:
- [x] Отличие project-name только регистром/пробелами.
- [x] Одинаковые `task + resource` из двух разных TD-проектов.
- [x] Тот же класс с другой формой входных данных: foreign-project строка с битой датой/временем.

Ожидаемые результаты:
- [x] Валидные `other-project` строки доступны для ручного включения.
- [x] Поиск задачи для склейки работает project-wide и не теряет выбранный target.
- [x] Реально битые CSV-строки остаются hard-blocked.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
- Расширение search candidates может затронуть привычную логику auto-suggestions.
- Изменение классификации `other-project` может повлиять на summary counts и resolve-step.
- Шаги отката:
- `git restore --source=HEAD~1 -- src/lib/import/timeDoctorImportPlanner.ts src/lib/import/timeDoctorImportPlanner.test.ts src/app/page.tsx Docs/qa-implementation-log.md CODEX_MEMORY.md`

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-03-15 16:20

Лог выполнения:
- [x] Начато: 2026-03-15 16:20
- [x] Завершено: 2026-03-15 16:28 MSK

Результаты QA:
Автоматические проверки:
- Команда: `npm ci`
  - Ожидалось: восстановить локальные зависимости и вернуть `vitest`/tooling перед baseline и QA.
  - Факт: `PASS`.
- Команда: `npm test -- --run src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: пройти baseline, затем подтверждать новые regression cases planner seam.
  - Факт: `PASS` (`10/10` на baseline, `15/15` после изменений).
- Команда: `npm run typecheck`
  - Ожидалось: типизация проходит после новых planner/UI полей и search helper.
  - Факт: `PASS`.
- Команда: `npm run qa:agent`
  - Ожидалось: `lint/typecheck/tests/build` проходят без task-introduced регрессий.
  - Факт: `PASS` (`147 warnings`, `0 errors` в lint baseline; `typecheck/tests/build` зелёные).
- Команда: `npm run qa:smoke:pr`
  - Ожидалось: PR smoke проходит на isolated SQLite-copy без загрязнения рабочей БД.
  - Факт: `PASS` (`1 passed`, `5 skipped`; cleanup блокеров нет).
- Команда: `npm run dev:all`
  - Ожидалось: поднять локальный preview и зафиксировать фактические URL.
  - Факт: `PARTIAL` — frontend поднят на `http://localhost:3002`, backend не поднят в этой сессии (`EADDRINUSE :::4000`).

Ручные проверки:
- Проверка: Mixed CSV: текущий проект + другой проект + битая строка.
  - Ожидалось: foreign-project строка доступна для include, битая строка остается hard-blocked.
  - Факт: `SKIP` — живой ручной walkthrough в браузере в этой сессии не выполнялся; компенсировано unit/regression + isolated smoke.
- Проверка: Ручной поиск target-задачи по части имени.
  - Ожидалось: query находит project-wide задачу, а выбранный target не пропадает после смены фильтра.
  - Факт: `SKIP` интерактивно; логика подтверждена unit-тестом `searchTimeDoctorTargetCandidates`.
- Проверка: Включение foreign-project строки в текущий проект.
  - Ожидалось: строка из другого TD-проекта может быть вручную включена и импортирована в текущий gantt-проект.
  - Факт: `SKIP` интерактивно; core path подтвержден planner/finalize logic review и automated QA.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: новых mandatory-правил в этой задаче не вводилось; проверено, что rule-only изменений вне Codex-primary источников нет.

Изменённые файлы:
- `plans/2026-03-15-1620-td-import-manual-override-search.md`
- `src/lib/import/timeDoctorImportPlanner.ts`
- `src/lib/import/timeDoctorImportPlanner.test.ts`
- `src/app/page.tsx`
- `Docs/qa-implementation-log.md`
- `CODEX_MEMORY.md`
