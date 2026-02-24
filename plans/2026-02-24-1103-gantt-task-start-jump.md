Название задачи: Быстрый доступ к дате старта задачи и переходу к ней в Ганте
Тип задачи: feature
Дата создания: 2026-02-24 11:03

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Добавить в строку обычной задачи/подзадачи компактное поле даты старта и мини-кнопку перехода к этой дате в таймлайне Ганта.

Область:
- `src/app/page.tsx`: inline-редактирование даты старта, кнопка перехода, test-id атрибуты.
- `tests/e2e/nightly-full.spec.ts`: регрессионный e2e-сценарий для проверки отсутствия автоскролла и корректного скролла по кнопке.
- `tests/e2e/helpers.ts`, `tests/e2e/pr-smoke.spec.ts`: стабилизация локаторов таба `Гант` против новых aria-label в строках задач.

Вне scope:
- Backend/API/схемы данных.
- Переработка существующего popup-календаря выбора даты.
- Изменения UX для эпиков (`task.isParent`).

Шаги реализации (чекбоксы выполнения):
- [x] Добавить хелперы inline-изменения даты старта и jump-to-start в `src/app/page.tsx`.
- [x] Добавить в top-row обычной задачи поле `type=date` + мини-кнопку перехода с `data-testid`/`aria-label`.
- [x] Добавить `data-testid="gantt-scroll-container"` на scroll-контейнер Ганта.
- [x] Добавить e2e-тест в `tests/e2e/nightly-full.spec.ts`.
- [x] Прогнать обязательный QA-контур и зафиксировать результаты.

План QA:
Автоматические проверки:
- [x] `npm run qa:agent`:
- [x] `npm run qa:smoke:pr`:
- [x] `npm run qa:contracts`:
- [x] `npm run qa:security`:
- [x] `npm run qa:coverage:critical`:
- [x] `npm run qa:perf:critical`:

Ручные проверки:
- [x] Проверка long-range задачи (6–12 месяцев):
- [x] Проверка задачи с зависимостями и без зависимостей:
- [x] Проверка подзадачи и эпика (без регрессий):

Ожидаемые результаты:
- [x] Новые блоки видны у обычных задач и подзадач, отсутствуют у эпиков.
- [x] Изменение даты в поле обновляет старт задачи без автоскролла.
- [x] Мини-кнопка скроллит таймлайн к дате старта задачи.
- [x] Существующие контролы строки задачи продолжают работать.

Риски / Откат:
- Риски:
  - Плотность top-row может вызвать визуальное переполнение на узкой ширине `TASK_NAME_WIDTH`.
  - Нестабильность e2e-проверки скролла при изменениях стартовых данных проекта.
- Шаги отката:
  - `git checkout -- src/app/page.tsx tests/e2e/nightly-full.spec.ts plans/2026-02-24-1103-gantt-task-start-jump.md Docs/qa-implementation-log.md`

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: user (chat)
Подтверждено в: 2026-02-24

Лог выполнения:
- [x] Начато: 2026-02-24 11:03
- [x] Завершено: 2026-02-24 11:10

Результаты QA:
Автоматические проверки:
- Команда: `npm run qa:agent`
  - Ожидалось: Полный deterministic gate PASS.
  - Факт: PASS (два прогона, hard-stage failures отсутствуют; lint содержит только warning baseline).
- Команда: `npm run qa:smoke:pr`
  - Ожидалось: PR smoke PASS.
  - Факт: FAIL (attempt #1, конфликт `aria-label` с локатором таба `Гант`) -> FIX -> PASS (attempt #2).
- Команда: `npm run qa:contracts`
  - Ожидалось: PASS.
  - Факт: PASS.
- Команда: `npm run qa:security`
  - Ожидалось: PASS.
  - Факт: PASS.
- Команда: `npm run qa:coverage:critical`
  - Ожидалось: PASS.
  - Факт: PASS.
- Команда: `npm run qa:perf:critical`
  - Ожидалось: PASS.
  - Факт: PASS.
- Команда: `npm run qa:e2e:nightly`
  - Ожидалось: PASS (headless nightly browser suite).
  - Факт: PASS (`4/4`, включая новый сценарий jump-to-date).

Ручные проверки:
- Проверка: long-range задача (6–12 месяцев)
  - Ожидалось: поле даты редактируется, переход по кнопке работает.
  - Факт: PASS (interactive headed run; артефакт: `/tmp/gantt-interactive-manual-check-rich.json`, `longRangeJump.status=PASS`).
- Проверка: задачи с/без зависимостей
  - Ожидалось: перенос стартовой даты работает по текущей бизнес-логике.
  - Факт: PASS (interactive headed run; `dependencies.status=PASS` для `depCount=1` и `depCount=0` задач).
- Проверка: подзадача и эпик
  - Ожидалось: подзадача поддерживает новый UX, эпик без новых контролов.
  - Факт: PASS (interactive headed run; `subtaskVsEpicControls.status=PASS`).
- Проверка: headless browser regression (`qa:smoke:pr`, `qa:e2e:nightly`)
  - Ожидалось: отсутствие автоскролла после inline-изменения даты и корректный jump-scroll по кнопке.
  - Факт: PASS.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: Mandatory-правила не изменялись в этой задаче; проверка применимости выполнена, обновления governance не требуются.

Изменённые файлы:
- `plans/2026-02-24-1103-gantt-task-start-jump.md`
- `src/app/page.tsx`
- `tests/e2e/helpers.ts`
- `tests/e2e/pr-smoke.spec.ts`
- `tests/e2e/nightly-full.spec.ts`
- `Docs/qa-implementation-log.md`
- `CODEX_MEMORY.md`
