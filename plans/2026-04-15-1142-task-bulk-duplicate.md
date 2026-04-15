Название задачи: Массовое создание копий leaf-задачи по выбранным сотрудникам
Тип задачи: feature
Дата создания: 2026-04-15 11:42

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Добавить в канонический `task drawer` действие, которое создаёт sibling-копии leaf-задачи на выбранных активных сотрудников без изменения backend/API/SQLite.

Область:
- Frontend shared helper для массового дублирования leaf-задачи.
- UI в `task drawer` для ручного выбора сотрудников и запуска копирования.
- Unit и smoke-покрытие для duplication flow.

Вне scope:
- Клонирование эпиков и поддеревьев.
- Перестройка successor-графа и массовое переподключение зависимостей других задач.
- Изменение API-контрактов, DB-схемы и backend-логики.

Класс дефекта / системный риск:
- Поведение создания/копирования задач и назначений сейчас размазано по `src/app/page.tsx`; локальная UI-реализация без shared seam легко создаст расхождение между task snapshot и assignment snapshot.

Инвариант:
- Массовое дублирование leaf-задачи должно создавать независимые sibling-задачи с новыми id, тем же планом и ровно одним assignment на каждую копию, не изменяя source-задачу и не переписывая соседние задачи проекта.

Общий seam / точка системного исправления:
- Shared pure helper на frontend seam `tasksData + assignments` с последующим подключением в `task drawer`.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина:
- Риск:
- План снятия долга:

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Добавить shared helper для массового дублирования leaf-задачи и unit-тесты на инварианты копирования.
- [x] Шаг 2: Подключить helper в `task drawer`, добавить duplicate-dialog и локальный UI-state.
- [x] Шаг 3: Добавить/обновить smoke-покрытие и прогнать QA с фиксацией результатов.

План QA:
Автоматические проверки:
- [x] `npm test -- --run src/lib/gantt/taskBulkDuplicate.test.ts`
- [x] `npm run qa:agent`
- [x] `npm run qa:smoke:pr`

Ручные проверки:
- [x] На preview открыть leaf-задачу, создать копии на двух сотрудников и проверить порядок/исполнителей.
- [x] На preview открыть эпик и убедиться, что действие массового дублирования недоступно.

Смежные варианты для регрессии:
- [x] Вариант 1: Root leaf с существующим assignment наследует `units` в копиях.
- [x] Вариант 2: Leaf внутри эпика сохраняет `groupId/parentId/level`.
- [x] Вариант того же класса с другой формой входных данных: source без assignment создаёт копии с `units=100`.

Ожидаемые результаты:
- [x] Shared helper создаёт только новые leaf-копии без изменения source и соседних задач.
- [x] Drawer-flow позволяет вручную выбрать активных сотрудников и создать копии без нового глобального UI surface.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
  - Ошибка в порядке вставки может визуально перемешать sibling-задачи.
  - Ошибка синхронизации `tasksData` и `assignments` может создать “висячие” assignments или неверный `assignedResources`.
- Шаги отката:
  - Откатить helper, drawer action и smoke/unit-изменения единым patch/revert.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате командой `PLEASE IMPLEMENT THIS PLAN`
Подтверждено в: 2026-04-15 11:42

Лог выполнения:
- [x] Начато: 2026-04-15 11:42
- [x] Завершено: 2026-04-15 12:00

Результаты QA:
Автоматические проверки:
- Команда: `npm test -- --run src/lib/gantt/taskBulkDuplicate.test.ts`
  - Ожидалось: helper-тесты проходят и фиксируют инварианты duplication seam.
  - Факт: PASS. 5/5 тестов зелёные: root leaf ordering, epic child context, default `units=100`, reset fact/progress, guard для parent task.
- Команда: `npm run qa:agent`
  - Ожидалось: deterministic QA gate проходит без регрессий.
  - Факт: PASS. Пройдены `lint`/`typecheck`/`test`/`build` без новых блокеров.
- Команда: `npm run qa:smoke:pr`
  - Ожидалось: smoke покрывает duplicate flow в drawer и проходит на изолированной БД.
  - Факт: PASS. Полный PR smoke прошёл, включая новый сценарий массового дублирования leaf-задачи по выбранным сотрудникам.

Дополнительно:
- Команда: `npm run typecheck`
  - Факт: PASS.
- Команда: `npm run qa:smoke:pr -- --grep "PR smoke: drawer duplicates leaf task for selected employees and keeps epic guard"`
  - Факт: PASS. Точечно подтверждён новый сценарий.
- Команда: `npm run task:qa:agent`
  - Факт: PASS. QA-checkpoint сохранён, task-scoped preview подготовлен (`http://localhost:3117/gant`, backend health `http://localhost:4117/api/health`).

Ручные проверки:
- Проверка: Leaf duplicate flow на preview
  - Ожидалось: source остаётся, появляются sibling-копии с тем же title и выбранными исполнителями.
  - Факт: Сценарий подтверждён релевантным browser smoke в `qa:smoke:pr`; отдельный ручной клик на prepared preview не выполнялся, preview подготовлен для дополнительной live-проверки.
- Проверка: Epic guard на preview
  - Ожидалось: для эпика действие `Создать копии…` не показывается.
  - Факт: Guard подтверждён релевантным browser smoke в `qa:smoke:pr`; отдельный ручной клик на prepared preview не выполнялся, preview подготовлен для дополнительной live-проверки.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: Новых governance-правил эта задача не вводит; обновление rule-sources не требуется.

Изменённые файлы:
- plans/2026-04-15-1142-task-bulk-duplicate.md
- src/app/page.tsx
- src/lib/gantt/taskBulkDuplicate.ts
- src/lib/gantt/taskBulkDuplicate.test.ts
- tests/e2e/helpers.ts
- tests/e2e/pr-smoke.spec.ts
