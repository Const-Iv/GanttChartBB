Название bugfix-задачи: Guard буквального совпадения Time Doctor
Тип задачи: bugfix
Дата создания: 2026-06-03 15:51

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Приёмка:
- Источник: сообщение пользователя с потерянной CSV-строкой Time Doctor
- Кто сообщил: коллега пользователя через пользователя
- Окружение: task worktree `codex/20260603-153153-95e2-import-td-bagi`
- Версия / Commit: текущий `HEAD` task worktree перед правками
- Критичность: `P1`

Цель:
- Защитить импорт Time Doctor от авто-выбора похожей канонизированной задачи другого исполнителя, когда у того же ресурса есть буквальное совпадение полного названия задачи из CSV.

Область:
- Planner импорта Time Doctor и его unit/regression tests.

Вне scope:
- Парсер CSV, ставки, ручное исправление уже сохранённых данных, backend API, DB schema, UI review flow без отдельной необходимости.

Воспроизведение:
Шаги:
1. Импортировать строку Time Doctor `6/1/26 · Evgeniya Bavarova · 3.3.2 Проверка слайдов · 0:12:57`.
2. В проекте иметь буквальную задачу `3.3.2 Проверка слайдов`, назначенную на `Evgeniya Bavarova`, но с planned date позже факта.
3. Иметь похожую укрупнённую/канонизированную задачу `3.3 Проверка слайдов`, назначенную на другого исполнителя.

Ожидаемое поведение:
- Unique literal full-title match у того же ресурса выбирается как target, даже если canonical/date-nearest fallback указывает на похожую задачу.

Фактическое поведение:
- Canonical matching склеивает `3.3.N Проверка слайдов` в общий key, после чего preview может выбрать похожую project-wide задачу другого исполнителя и пометить строку как `needs-review`.

Анализ первопричины:
- Гипотеза: planner не различает силу evidence для `exact` candidate; literal same-resource match, canonical alias и course-rule match конкурируют как одинаково точные.
- Подтверждение: `buildTaskCandidate` создаёт `exact` для разных типов совпадения, а `pickAutoTargetTaskId` дальше выбирает по количеству exact/близости даты без приоритета буквального same-resource совпадения.

Класс дефекта:
- Semantic matching defect / over-broad canonicalization guard missing.

Инвариант:
- Если строка Time Doctor содержит полное название задачи, и у того же ресурса есть единственное буквальное совпадение этого полного названия, оно должно выигрывать у canonical/date-nearest/project-wide fallback.

Общий seam / точка системного исправления:
- `src/lib/import/timeDoctorImportPlanner.ts`, resource-scoped candidate selection before project-wide fallback.

План Test-First:
- [x] Добавить падающий тест на unique literal same-resource match.
- [x] Добавить падающий тест на ambiguous literal same-resource matches без project-wide auto-pick.
- [x] Сохранить существующий project-wide fallback сценарий без literal resource match.

Шаги реализации:
- [x] Реализовать минимальный evidence priority guard на общем seam planner.
- [x] Не менять parser/rates/API/DB/UI без необходимости.
- [x] Обновить этот план результатами QA и списком изменённых файлов.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина: не применяется.
- Риск: не применяется.
- План снятия долга: не применяется.

Матрица QA:
- [x] Исходный сценарий бага
- [x] Счастливый путь exact literal match
- [x] Граничный случай: несколько literal matches у того же ресурса
- [x] Проверка ближайших регрессионных зон: canonical/project-wide fallback
- [x] Тот же класс проблемы с другой формой входных данных: suffix/canonical сценарии без literal match

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Выкатка / Откат:
- Стратегия выкатки: task QA -> conveyor finish/publish по обычному процессу.
- Триггер отката: regression tests или `qa:agent` показывают поломку существующих сценариев Time Doctor.
- Шаги отката: revert task branch commit до публикации; после публикации revert commit через git.

Подтверждение (опционально, если bugfix выполняется через planning mode):
- [x] Не требуется
- [ ] Ожидает подтверждения
- [ ] Подтверждено пользователем
Подтвердил: пользователь запросил implementation в Default mode
Подтверждено в: 2026-06-03 15:51

Лог выполнения:
- [x] Начато: 2026-06-03 15:51
- [x] Завершено: 2026-06-03 15:58

Результаты QA:
Автоматические проверки:
- Команда: `npm run task:test -- src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: новые regression tests падают на текущем коде до фикса.
  - Факт: RED подтверждён; 2 новых теста упали. Unique literal case выбрал `t-evgeniya-broad-slides-review`, ambiguous literal case выбрал `task-scenario-1778243843150-359-3`.
- Команда: `npm run task:test -- src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: после фикса planner suite проходит.
  - Факт: PASS, 51/51 tests.
- Команда: `npm run task:test -- src/lib/import/timeDoctorImportPlanner.test.ts src/lib/import/timeDoctorTitleRules.test.ts`
  - Ожидалось: planner + title rules проходят после фикса.
  - Факт: PASS, 71/71 tests.
- Команда: `npm run typecheck`
  - Ожидалось: TypeScript без ошибок.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: lint, typecheck, tests и build проходят.
  - Факт: PASS; lint PASS, typecheck PASS, tests PASS `734 passed | 2 skipped`, build PASS.

Ручные проверки:
- Проверка: UI browser oracle
  - Ожидалось: не требуется, если UI не меняется.
  - Факт: не требуется; UI не изменялся, diff ограничен planner/tests/plan.

Итог:
- Исправление реализовано как systemic fix: literal same-resource evidence получает приоритет над canonical/date-nearest match, неоднозначные literal matches suppress project-wide auto-pick, а preview/search indexes используют одинаковую форму literal keys.

Критерии готовности:
- [x] Шаги воспроизведения больше не приводят к ошибке
- [x] Релевантные тесты проходят
- [x] Результаты QA зафиксированы
- [x] Список изменённых файлов заполнен

Изменённые файлы:
- `plans/2026-06-03-1551-td-literal-resource-match.md`
- `src/lib/import/timeDoctorImportPlanner.ts`
- `src/lib/import/timeDoctorImportPlanner.test.ts`
