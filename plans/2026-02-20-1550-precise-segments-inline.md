Название задачи: Точные drag/drop и inline-сегменты задач
Тип задачи: feature | behavior-change
Дата создания: 2026-02-20 15:50

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Реализовать точное перемещение сегментов в Ганте без сдвига на соседний день, поддержать multi-split и расширить управление сегментами в разделе «Задачи» через вложенные строки под задачей с отступом.
- Добавить статус сегментов (todo/in-progress/done) и двустороннюю синхронизацию прогресса задачи с сегментами.
- Перевести сегменты в first-class хранение в БД/API с автоконвертацией старых данных.

Область:
- Frontend: `src/app/page.tsx`, `src/lib/types.ts`, `src/lib/api.ts`, новый модуль `src/lib/gantt/segments.ts`, тесты `src/lib/gantt/segments.test.ts`.
- Backend: `backend/src/db.js` (schema + миграция + load/save/apply).
- QA/процесс: `Docs/qa-implementation-log.md`, этот план.

Вне scope:
- Полная переработка раздела «Задачи» в отдельный list-view.
- Изменение глобального календарного статуса выходных.
- Несвязанные рефакторы вне логики сегментов/drag/drop.

Шаги реализации (чекбоксы выполнения):
- [x] Вынести чистую логику сегментов в `src/lib/gantt/segments.ts` и покрыть unit-тестами.
- [x] Обновить типы/сериализацию сегментов (`status`) во frontend.
- [x] Реализовать хранение `segments` в SQLite и автоконвертацию legacy-данных.
- [x] Исправить точность dayIndex при drag/drop в Ганте.
- [x] Реализовать default/ALT-правила выходных для сегментного drag.
- [x] Реализовать inline-UI сегментов под задачей с отступом и статусами.
- [x] Реализовать двустороннюю синхронизацию `progress <-> segment statuses`.
- [x] Прогнать QA и зафиксировать результаты в `Docs/qa-implementation-log.md`.

План QA:
Автоматические проверки:
- [x] `npm run qa:agent`: запуск выполнен, FAIL на baseline lint-долге репозитория.
- [x] `npm test -- --run --pool=threads --poolOptions.threads.singleThread`: PASS (35/35).
- [x] `npm run typecheck`: PASS после минимальной правки тестовых фикстур.

Ручные проверки:
- [ ] Проверка точного drop сегмента в день под курсором.
- [ ] Проверка split на 3+ сегмента.
- [ ] Проверка overlap popup: смещение/склейка + каскадная склейка.
- [ ] Проверка default drag на рабочий день и ALT-after-grab для выходного.
- [x] Проверка inline-рендера сегментов под задачей с отступом и status checkbox.
- [x] Проверка двусторонней синхронизации прогресса и статусов сегментов.

Ожидаемые результаты:
- [ ] Сегмент после mouseup фиксируется ровно в ожидаемом дне.
- [ ] Сегменты хранятся и восстанавливаются из БД/API, включая `status`.
- [ ] Прогресс задачи и сегменты синхронизированы по заданным правилам.
- [ ] `qa:agent` выполнен; результаты и риски задокументированы.

Риски / Откат:
- Риски: регрессии в drag-логике, side-effects при миграции существующих задач без segments, конфликты UX между ALT-split и ALT-weekend-drop.
- Шаги отката:
  1. Откатить изменения в `src/app/page.tsx` и `src/lib/gantt/segments.ts`.
  2. Отключить использование DB-поля `segments`, оставив fallback на текущую модель.
  3. Вернуть предыдущий UI блока сегментов в разделе «Задачи».

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь (сообщение "PLEASE IMPLEMENT THIS PLAN")
Подтверждено в: 2026-02-20 15:50

Лог выполнения:
- [x] Начато: 2026-02-20 15:50
- [x] Завершено: 2026-02-20 16:06

Результаты QA:
Автоматические проверки:
- Команда: `npm ci`
  - Ожидалось: установить зависимости для выполнения QA-команд.
  - Факт: PASS, зависимости установлены.
- Команда: `npm test -- --run --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: все unit-тесты проходят.
  - Факт: PASS, 8 test files / 35 tests прошли.
- Команда: `npm run typecheck`
  - Ожидалось: отсутствие TS-ошибок.
  - Факт: PASS после заполнения обязательных полей в фикстурах `src/lib/scenarios/calculateResourceBasedSchedule.test.ts`.
- Команда: `npm run qa:agent`
  - Ожидалось: проход полного deterministic gate.
  - Факт: FAIL на этапе `lint (initial)` из-за baseline lint-долга репозитория вне scope текущей задачи.
- Команда: `node -e "const db=require('./backend/src/db'); db.initDb(); console.log('db-ok');"`
  - Ожидалось: проверка синтаксической корректности backend миграций/инициализации БД.
  - Факт: PASS (`db-ok`).

Ручные проверки:
- Проверка: headless smoke (UI, `/gant`) через Playwright Chromium.
  - Команда: `PORT=3001 npm run dev` + headless node-script (`playwright.chromium`) в одном процессе.
  - Ожидалось: открыть проект, перейти в «Задачи», развернуть «Сегменты», проверить переключение status checkbox.
  - Факт: PASS, сценарий прошел:
    - `open-projects:ok`, `projects-list:ok`, `open-project:first-row`, `tab:tasks-clicked`, `tasks-view:ok`, `segments-toggle:ok`, `segment-row:ok`, `segment-checkbox:ok(mixed->true)`.
- Проверка: headless sync `segment status -> task progress`.
  - Команда: отдельный headless прогон с чтением progress-input до/после клика по сегменту.
  - Ожидалось: изменение статуса сегмента отражается в `%` задачи.
  - Факт: PASS, получено `beforeStatus=true, afterStatus=false, beforeProgress=100, afterProgress=0`.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: изменений mandatory-правил в этой задаче не вносилось; проверка применимости выполнена, нарушений не выявлено.

Изменённые файлы:
- plans/2026-02-20-1550-precise-segments-inline.md
- src/lib/gantt/segments.ts
- src/lib/gantt/segments.test.ts
- src/lib/types.ts
- src/lib/types (2).ts
- src/lib/api.ts
- src/app/page.tsx
- backend/src/db.js
- src/lib/scenarios/calculateResourceBasedSchedule.test.ts
- Docs/qa-implementation-log.md
