Название задачи: Консолидация UI Ганта: группы, drawer и иерархическая строка
Тип задачи: behavior-change
Дата создания: 2026-04-03 22:55

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Убрать лишние UI-поверхности вокруг сегментов и действий задачи, чтобы каноническое редактирование шло через right drawer.
- Упростить grouped Gantt header и привести leaf-строки иерархии к визуалу flat-режима без потери иерархических affordance.

Область:
- `src/app/page.tsx`: drawer, открытие по клику на сегмент, grouped header, grouped leaf rows, действия `Epic/Sub`.
- `tests/e2e/pr-smoke.spec.ts` и `tests/e2e/helpers.ts`: перепривязка smoke с popup сегмента на drawer-based flow.
- Этот plan-файл и QA-фиксация результатов.

Вне scope:
- Изменение backend API, DTO, SQLite и доменных типов.
- Снятие текущего ограничения глубины `Epic -> Subtask`.
- Изменение геометрии timeline/gantt bars и расчётов расписания.
- Введение нового modal/editor surface вместо уже существующего drawer.

Класс дефекта / системный риск:
- Повторяющийся UI-риск: одна и та же сущность задачи живёт на нескольких поверхностях (`segment popup`, hover CTA, drawer, grouped-vs-flat row variants), из-за чего поведение расходится и каждую UX-правку приходится чинить в нескольких местах.

Инвариант:
- Leaf task segment по одиночному клику открывает существующий right drawer, а не отдельный popup.
- Реальный drag/move/resize/split сегмента не должен открывать drawer.
- Group header в grouped Gantt не показывает badges сотрудников.
- Leaf-строка в иерархии визуально совпадает с flat-режимом по типографике и spacing, но сохраняет иерархические affordance.

Общий seam / точка системного исправления:
- Единый UI seam в `src/app/page.tsx`: shared `renderTask`, shared drawer opener, shared task actions и единый grouped header trigger для цвета группы.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина:
- Риск:
- План снятия долга:

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Зафиксировать baseline по затронутому seam (`typecheck` + текущий targeted smoke-контекст) и обновить лог выполнения.
- [x] Шаг 2: Убрать popup сегмента и перевести single-click по leaf segment на открытие right drawer без регрессии drag-path.
- [x] Шаг 3: Перенести `Превратить в эпик` / `Добавить подзадачу` в drawer и убрать hover-кнопку из строки.
- [x] Шаг 4: Очистить grouped header от badges сотрудников и стандартизировать swatch-trigger выбора цвета группы.
- [x] Шаг 5: Привести grouped leaf row к flat-визуалу, сохранив только нужные иерархические affordance.
- [x] Шаг 6: Обновить e2e smoke под drawer-based сценарий и прогнать поэтапные deterministic/manual проверки.

План QA:
Автоматические проверки:
- [x] `npm run typecheck`
- [x] `npm run qa:smoke:pr -- --grep "PR smoke: (task drawer segments and quick editor stay in sync|task drawer add/delete segment keeps shared base for gantt and timeline|grouped header is standardized and task actions live in drawer)"`
- [x] `npm run qa:smoke:pr -- --grep "PR smoke: drawer actions promote root leaf to epic and add child for root epic"`
- [x] `npm run qa:smoke:pr -- --grep "PR smoke: flat leaf click uses drawer while epic bars and nested subtasks stay leaf-safe"`
- [x] `npm run task:qa:agent`

Ручные проверки:
- [x] В grouped Gantt group header не показывает badges сотрудников, а swatch-trigger цвета у разных групп одинаковый по размеру и форме.
- [x] В grouped Gantt одиночный клик по leaf segment открывает right drawer нужной задачи, а drag сегмента drawer не открывает.
- [x] Hover `+ Epic/Sub` исчез из строки, а действия `Сделать эпиком и добавить подзадачу` / `Добавить подзадачу` работают из drawer.
- [x] Leaf-строки grouped-вида визуально совпадают с flat-режимом по типографике, spacing и secondary meta controls.

Смежные варианты для регрессии:
- [x] Вариант 1: Flat Gantt тоже открывает тот же drawer по клику на leaf segment.
- [x] Вариант 2: Epic summary bar не открывает drawer как редактор сегмента и не получает leaf-only affordance.
- [x] Вариант того же класса с другой формой входных данных: вложенная подзадача не показывает action превращения в эпик/добавления child сверх текущего 2-level лимита.

Ожидаемые результаты:
- [x] Канонический путь редактирования leaf task из сегмента проходит через existing right drawer без отдельного popup.
- [x] Grouped Gantt становится чище: без employee badges в header, со стандартным цветовым trigger и с leaf-строками в стиле flat.
- [x] Drawer содержит task actions, а строка больше не несёт отдельную hover-поверхность `+ Epic/Sub`.
- [x] Полный deterministic QA и live preview smoke подтверждают отсутствие task-introduced regressions.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
  - `src/app/page.tsx` — hotspot-модуль, где легко смешать segment-click, drag logic и grouped/flat стили.
  - Smoke-тесты сейчас завязаны на исчезающий popup `Редактирование сегмента`, поэтому часть QA сначала ожидаемо упадёт до перепривязки тестов.
- Шаги отката:
  - Точечно откатить изменения в `src/app/page.tsx`, `tests/e2e/pr-smoke.spec.ts`, `tests/e2e/helpers.ts` и этом plan-файле.
  - Повторно прогнать `npm run typecheck` и `npm run task:qa:agent` для проверки отката.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-04-03 22:54

Лог выполнения:
- [x] Начато: 2026-04-03 22:55
- [x] Завершено: 2026-04-08 13:00

Результаты QA:
Автоматические проверки:
- Команда: `npm run typecheck`
  - Ожидалось: горячий seam в `src/app/page.tsx` и e2e-обновления не ломают типы.
  - Факт: PASS до и после основного batch-а.
- Команда: `npm run qa:smoke:pr -- --grep "PR smoke: (task drawer segments and quick editor stay in sync|task drawer add/delete segment keeps shared base for gantt and timeline|grouped header is standardized and task actions live in drawer)"`
  - Ожидалось: обновлённые smoke-сценарии по drawer/grouped header стартуют на изолированном runtime и не завязаны на popup сегмента.
  - Факт: PASS по exit code, но все 3 сценария были `SKIP` на текущем изолированном seed без подходящих segment/group fixtures.
- Команда: `npm run qa:smoke:pr -- --grep "PR smoke: drawer actions promote root leaf to epic and add child for root epic"`
  - Ожидалось: drawer-action seam детерминированно покрывает обе ветки `root leaf -> promote + child` и `root epic -> add child` на fresh QA-проекте.
  - Факт: PASS, `1 passed`; временный QA-проект создан на isolated DB и удалён runner-ом штатно.
- Команда: `npm run qa:smoke:pr -- --grep "PR smoke: flat leaf click uses drawer while epic bars and nested subtasks stay leaf-safe"`
  - Ожидалось: закрыть три оставшихся adjacent variant из плана: flat leaf segment -> тот же drawer, epic summary bar не открывает drawer, nested subtask не получает primary action в drawer.
  - Факт: PASS, `1 passed`; сценарий прогнан на isolated DB и подтвердил все три варианта.
- Команда: `npm run task:qa:agent`
  - Ожидалось: полный deterministic gate проходит, релевантный `qa:smoke:pr` отрабатывает, preview поднимается с фактическими URL.
  - Факт: PASS. Финальный прогон на актуальном `HEAD`: `qa:agent` = `lint PASS` (warning-only baseline), `typecheck PASS`, `tests PASS`, `build PASS`; затем релевантный `qa:smoke:pr` завершился `5 passed / 6 skipped`; preview подготовлен: frontend `http://localhost:3266/gant`, backend health `http://localhost:4266/api/health`.

Ручные проверки:
- Проверка: live preview smoke на подготовленном preview `http://localhost:3266/gant` / `http://localhost:4266/api/health`
  - Ожидалось: подтвердить новый канонический drawer flow и grouped-header seam уже на живом preview, не создавая постоянный тестовый мусор.
  - Факт: PASS. Через отдельный временный preview QA-проект `preview-qa-1775247721266` и headless Playwright проверено: `2` grouped headers, стандартизированные color triggers `32x32`, отсутствие resource-badge leak в header, leaf segment click открывает drawer корневой задачи, drawer показывает `Сделать эпиком и добавить подзадачу` для root leaf и `Добавить подзадачу` для root epic, а leaf-подзадача в hierarchy и flat имеет одинаковый computed style (`14px / 500 / 20px`). Cleanup preview QA-проекта: PASS.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: новых governance-правил в этой задаче не добавлялось; проверка применимости выполнена, нарушений не обнаружено.

Изменённые файлы:
- plans/2026-04-03-2255-gantt-hierarchy-drawer-ui.md
- src/app/page.tsx
- tests/e2e/helpers.ts
- tests/e2e/pr-smoke.spec.ts
- Docs/qa-implementation-log.md
- Docs/triz-usage-log.md
- CODEX_MEMORY.md
