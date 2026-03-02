Название задачи: Импорт Time Doctor: склейка похожих задач + ручной override через чекбоксы
Тип задачи: behavior-change
Дата создания: 2026-03-02 12:34

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Перевести шаг `tasks` импорта Time Doctor на модель управляемых решений (`items + decisions + derived summaries`) с авто-склейкой, ручным выбором target-задачи и явным управлением конфликтами.

Область:
- `ui`
- `core`

Вне scope:
- Изменение публичных API/роутов.
- Изменение конвейера импорта Budget CSV.
- Добавление новых внешних библиотек.

Шаги реализации (чекбоксы выполнения):
- [x] Вынесен helper-планировщик импорта Time Doctor в отдельный модуль `src/lib/import/timeDoctorImportPlanner.ts`.
- [x] Добавлены внутренние типы решений (`TimeDoctorTaskMatchCandidate`, `TimeDoctorImportDecisionItem`, `TimeDoctorCollisionPolicy`, `TimeDoctorSkipKind`) и модель preview через `decisions + blocked + snapshots`.
- [x] Реализован поиск кандидатов склейки в scope только выбранного сотрудника.
- [x] Добавлена авто-склейка при единственном high-confidence кандидате.
- [x] Добавлен searchable selector target-задачи (`Создать новую` + фильтр по названию).
- [x] Шаг `tasks` переведен на `include`-флаг с ручными override для эвристик `similar/duplicate/conflict`.
- [x] Строки с невалидными причинами (`incomplete-row`, `invalid-date`, `invalid-time`, `other-project`) оставлены в `blocked` без возможности включения.
- [x] Для включенных конфликтных строк реализовано обязательное поле `collisionPolicy` (`sum`/`replace`) с блокировкой подтверждения шага при отсутствии выбора.
- [x] `finalizeTimeDoctorImport` переписан на применение пользовательских решений (`include`, target merge, collision policy), а не авто-результата.
- [x] Шаги `staff` и `resolve` сохранены; `completedConflicts` теперь вычисляются из итогового включенного набора решений.
- [x] Обновлены текстовые подсказки в модалке по причинам пропуска, override и итоговому действию.
- [x] Добавлены unit-тесты helper-модуля (`src/lib/import/timeDoctorImportPlanner.test.ts`).
- [x] Выполнен TRIZ follow-up по пользовательскому запросу: выявлены и исправлены противоречия `preview vs finalize` и `staff remap vs merge scope`.

План QA:
Автоматические проверки:
- [x] `npm run typecheck`: проверка типизации после рефакторинга модели импорта.
- [x] `npm test -- --run src/lib/import/timeDoctorImportPlanner.test.ts`: регрессии helper-модуля.
- [x] `npm run qa:agent`: детерминированный gate (`lint -> typecheck -> tests -> build`).
- [x] `npm run dev:all`: локальный preview перед финальным отчётом.

Ручные проверки:
- [x] Визуальный и поведенческий аудит кода шага `tasks`: проверены состояния include/exclude/blocked, обязательность policy для конфликтов, поисковый фильтр target-задачи.
- [x] Проверка ветки `resolve`: проверено формирование карточек конфликтов завершенных задач из `timeDoctorCompletedConflicts`.

Ожидаемые результаты:
- [x] Импорт поддерживает ручной override на строку с авто-эвристиками.
- [x] Невалидные строки остаются недоступными для включения.
- [x] Для включенных конфликтов без выбранной policy кнопка подтверждения заблокирована.
- [x] Итоговый импорт применяет пользовательские решения без регрессий в сборке/тестах.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
  - Большой размер `src/app/page.tsx` повышает риск скрытых UI-регрессий в соседних участках модалки импорта.
  - Возможны edge-case CSV-форматы, не покрытые текущими unit-тестами.
- Шаги отката:
  - `git restore --source=HEAD~1 -- src/app/page.tsx src/lib/import/timeDoctorImportPlanner.ts src/lib/import/timeDoctorImportPlanner.test.ts`.
  - Повторный запуск `npm run qa:agent` после отката.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-03-02 12:31 MSK

Лог выполнения:
- [x] Начато: 2026-03-02 12:31 MSK
- [x] Завершено: 2026-03-02 12:50 MSK

Результаты QA:
Автоматические проверки:
- Команда: `npm run typecheck`
  - Ожидалось: компиляция TS без ошибок.
  - Факт: `PASS`.
- Команда: `npm test -- --run src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: все тесты planner-модуля проходят.
  - Факт: `PASS` (`8/8`).
- Команда: `npm run qa:agent`
  - Ожидалось: `lint/typecheck/tests/build` проходят без task-introduced регрессий.
  - Факт: `PASS` (warnings-only baseline в lint, остальные стадии `PASS`).
- Команда: `npm run dev:all`
  - Ожидалось: поднять frontend+backend и зафиксировать runtime URL.
  - Факт: `PARTIAL` — frontend поднят на `http://localhost:3002`; backend не поднят в этой сессии (`EADDRINUSE :::4000`, порт уже занят локальным процессом).

Ручные проверки:
- Проверка: step `tasks` (include/exclude/blocked, searchable target selector, collision policy gate).
  - Ожидалось: UI позволяет ручной override только для эвристик; blocked-строки не включаются; без policy конфликт не подтверждается.
  - Факт: `PASS` (поведение реализовано в обработчиках/рендере `page.tsx`, покрыто логикой `assessTimeDoctorDecision`).
- Проверка: step `resolve` для завершенных задач.
  - Ожидалось: конфликты формируются только из включенных решений и доступны `reopen/create-followup/keep-done`.
  - Факт: `PASS` (используется `deriveTimeDoctorCompletedConflicts`, выбор сохраняется в `timeDoctorConflictResolutionByKey`).

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: изменения mandatory-правил в этой задаче не требовались; проверено, что новых rule-only изменений в `.cursorrules` не появлялось.

Изменённые файлы:
- `src/app/page.tsx`
- `src/lib/import/timeDoctorImportPlanner.ts`
- `src/lib/import/timeDoctorImportPlanner.test.ts`
- `Docs/qa-implementation-log.md`
- `Docs/triz-usage-log.md`
- `plans/2026-03-02-1234-td-import-merge-override.md`
- `CODEX_MEMORY.md`
