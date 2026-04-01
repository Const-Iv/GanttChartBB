Название задачи: Возврат dependency-стрелок в Ганте в стиле Asana
Тип задачи: behavior-change
Дата создания: 2026-04-01 13:50

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Вернуть dependency-стрелки только во вкладке `Гант`.
- Показывать только связи между видимыми задачами внутри одной группы.
- Рисовать нейтрально-серые стрелки для корректных связей и красно-розовые для конкретно нарушенных связей.
- Сделать геометрию стрелок визуально аккуратнее: явные якоря, короткий выход, detour для overlap/backward, скруглённые сгибы.

Область:
- `src/lib/gantt/dependency-render.ts`
- `src/lib/gantt/dependency-render.test.ts`
- `src/app/page.tsx`
- `plans/2026-04-01-1350-asana-dependency-arrows.md`
- `Docs/qa-implementation-log.md`
- `CODEX_MEMORY.md`

Вне scope:
- `timeline` вкладка.
- Межгрупповые dependency-стрелки.
- Изменения backend/API/DTO/SQLite.
- Pixel-perfect копия Asana.

Класс дефекта / системный риск:
- В репозитории уже есть seam для dependency-path, но он сейчас не подключён, а его старая геометрия слишком примитивна и визуально шумна для overlap/backward кейсов.

Инвариант:
- Стрелка должна строиться от `last predecessor segment right-center` к `first successor segment left-center`, не перекрывать sticky-left колонку, не ломать кликабельность task bars и краситься только по точной нарушенной связи, а не по общему статусу строки.

Общий seam / точка системного исправления:
- `src/lib/gantt/dependency-render.ts` + Gantt overlay model в `src/app/page.tsx`.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина:
- Риск:
- План снятия долга:

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Создать и зафиксировать approved plan-файл.
- [x] Шаг 2: Обновить helper геометрии стрелок и unit-тесты.
- [x] Шаг 3: Вернуть Gantt-only SVG overlay и связать цвет с точным dependency violation.
- [x] Шаг 4: Прогнать детерминированные проверки и обновить QA/память.

План QA:
Автоматические проверки:
- [x] `npm test -- --run src/lib/gantt/dependency-render.test.ts --pool=threads --poolOptions.threads.singleThread`
- [x] `npm run typecheck`
- [x] `npm run qa:agent`

Ручные проверки:
- [ ] Обычная связь вправо: серая стрелка с аккуратными сгибами.
- [ ] Нарушенная FS-связь с overlap/backward: красная detour-стрелка.
- [ ] Split segments: стрелка выходит из последнего сегмента predecessor и входит в первый сегмент successor.

Смежные варианты для регрессии:
- [ ] Вариант 1: cross-group dependency скрывается и не попадает в overlay.
- [ ] Вариант 2: fallback без render segments остаётся детерминированным.
- [ ] Вариант того же класса с другой формой входных данных: multi-segment predecessor/successor используют `last -> first` anchors.

Ожидаемые результаты:
- [x] Overlay возвращён только в `Гант`.
- [x] Цвет стрелки зависит от конкретной нарушенной связи.
- [x] Sticky-left колонка и task bars остаются поверх стрелок и кликабельны.
- [x] `qa:agent` завершён и результат зафиксирован.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
  - Overlay может снова конфликтовать со sticky-layer stacking.
  - Rounded path может дать неожиданный detour на коротких расстояниях.
- Шаги отката:
  - `git checkout -- src/lib/gantt/dependency-render.ts src/lib/gantt/dependency-render.test.ts src/app/page.tsx plans/2026-04-01-1350-asana-dependency-arrows.md Docs/qa-implementation-log.md CODEX_MEMORY.md`

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь (сообщение `PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-04-01 13:50

Лог выполнения:
- [x] Начато: 2026-04-01 13:50
- [x] Завершено: 2026-04-01 14:00

Результаты QA:
Автоматические проверки:
- Команда: `npm test -- --run src/lib/gantt/dependency-render.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: baseline и обновлённый helper-test проходят.
  - Факт: baseline сначала упёрся в dependency recovery (`MODULE_NOT_FOUND` for `node_modules/vitest/vitest.mjs`); после `npm ci` и после helper-правок тест `PASS` (`5/5`).
- Команда: `npm run typecheck`
  - Ожидалось: интеграция overlay проходит без ошибок типов.
  - Факт: `PASS`.
- Команда: `npm run qa:agent`
  - Ожидалось: lint/typecheck/tests/build проходят без новых ошибок.
  - Факт: `PASS` (`lint` с baseline warnings only, `typecheck PASS`, `tests PASS`, `build PASS`).

Ручные проверки:
- Проверка: визуальная проверка стрелок в локальном preview
  - Ожидалось: стрелки видны только в `Гант`, серые/красные по точной связи, не перекрывают интерактив.
  - Факт: PARTIAL. Frontend preview поднят на `http://localhost:3001/gant/`; backend в этом запуске `dev:all` не поднялся из-за `EADDRINUSE` на порту `4000`, при этом уже существующий listener на `http://localhost:4000/api/health` отвечает `{"ok":true}`. Headed/browser click-through визуальная проверка самих стрелок в этой сессии не выполнялась.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: Mandatory governance-правила в этой задаче не менялись; проверено, что изменений только в `.cursorrules` не появилось. Обновлён только `CODEX_MEMORY.md` как operational memory.

Изменённые файлы:
- plans/2026-04-01-1350-asana-dependency-arrows.md
- src/lib/gantt/dependency-render.ts
- src/lib/gantt/dependency-render.test.ts
- src/app/page.tsx
- Docs/qa-implementation-log.md
- Docs/triz-usage-log.md
- CODEX_MEMORY.md
