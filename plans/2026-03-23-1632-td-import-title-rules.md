Название задачи: Time Doctor: rule-driven title normalization with legacy merge compatibility
Тип задачи: behavior-change
Дата создания: 2026-03-23 16:32

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Добавить в импорт Time Doctor слой rule-driven нормализации title, чтобы новые задачи создавались по каноническим именам, а merge/search сохраняли совместимость с legacy-названиями проекта.

Область:
- `ui`
- `core`

Вне scope:
- Изменение backend/API контрактов.
- Массовое переименование уже существующих задач проекта.
- Поддержка дополнительных TD-категорий за пределами 9 семейств из пользовательского rule-set.

Класс дефекта / системный риск:
- Time Doctor import умеет только точно маппить `taskName -> groupName` и создаёт новые задачи с сырым title из CSV, из-за чего пользовательский naming rule-set не применяется ни к preview, ни к merge/search, ни к finalize.

Инвариант:
- Каноническое название задачи должно определяться одинаково в preview, merge/search и finalize.
- Unknown/ambiguous TD-title не должен ломать текущий import flow: структурный `course.lesson + tail` должен получать generic-нормализацию и каноническую группу, а полностью неструктурный текст — безопасно оставаться на raw fallback без silent regressions.

Общий seam / точка системного исправления:
- Shared import seam Time Doctor planner + новый helper правил нормализации title.
- UI шага `tasks` как consumer нормализованного названия и source/effective preview.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина:
- Риск:
- План снятия долга:

Шаги реализации (чекбоксы выполнения):
- [x] Создать plan-файл и зафиксировать scope/QA/rollback.
- [x] Восстановить зависимости и снять baseline по текущему `timeDoctorImportPlanner`.
- [x] Добавить shared helper правил Time Doctor для 9 семейств задач и legacy alias-ключей.
- [x] Интегрировать `sourceTaskName` / `effectiveTaskName` / `taskRuleMatch` в planner и finalize path.
- [x] Обновить UI preview шага `tasks`, чтобы явно показывать `исходное имя -> итоговое имя`.
- [x] Добавить regression tests и прогнать обязательный QA.
- [x] Обновить QA-лог, TRIZ-лог и operational memory по итогам.

План QA:
Автоматические проверки:
- [x] `npm test -- --run src/lib/import/timeDoctorImportPlanner.test.ts`
- [x] `npm test -- --run src/lib/import/timeDoctorTitleRules.test.ts`
- [x] `npm run typecheck`
- [x] `npm run qa:agent`

Ручные проверки:
- [ ] Импорт строки `ст 1 К 17.6 Написание тезисов`: preview показывает канонизацию в `17.6 тезисы`.
- [ ] Импорт строки `ст 1 К 17.6 Слайды`: preview показывает канонизацию в `Курс 17.6 Слайды`.
- [x] Legacy merge/search: existing задача со старым именем находится по новому каноническому title и наоборот.

Смежные варианты для регрессии:
- [x] Шумный формат `ст/Ст./ст.` и `К17.6/К 17.6` с лишними пробелами.
- [x] Structured unknown TD-title получает generic-нормализацию, а неструктурный raw title остаётся на безопасном fallback path без поломки `other-project/duplicate/conflict`.
- [x] Тот же класс с другой формой входных данных: legacy title `Ст. 1 К17.6 ТЗ на слайды` матчится с новым каноническим `17.6 ТЗ слайды`.

Ожидаемые результаты:
- [x] Для 9 семейств задач import planner вычисляет каноническое имя и legacy alias-ключи.
- [x] Новые задачи создаются с новым naming format, а merge/search продолжают работать с existing legacy titles.
- [x] Пользователь видит в UI, во что именно будет преобразован TD-title до confirm.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
- Новый rule-driven naming может повлиять на auto-pick/search ranking в существующих merge-кейсах.
- UI preview в плотном `page.tsx` может получить локальную регрессию отображения карточек импорта.
- Шаги отката:
- Откатить изменения в helper/planner/UI/tests и повторно прогнать targeted import tests + `npm run qa:agent`.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-03-23 16:32

Лог выполнения:
- [x] Начато: 2026-03-23 16:32
- [x] Завершено: 2026-03-23 17:21

Результаты QA:
Автоматические проверки:
- Команда: `npm ci`
  - Ожидалось: восстановить локальные зависимости и получить исполняемые бинарники для `vitest`/QA.
  - Факт: выполнено успешно; после этого baseline и дальнейший QA проходили без dependency-blocker.
- Команда: `npm test -- --run src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: baseline planner suite проходит до/после интеграции seam-изменений.
  - Факт: PASS, 21 тест.
- Команда: `npm test -- --run src/lib/import/timeDoctorTitleRules.test.ts`
  - Ожидалось: helper правил покрывает 9 семейств, synonym-варианты и шумный формат title.
  - Факт: PASS, 19 тестов.
- Команда: `npm run qa:smoke:pr -- --grep "PR smoke: time doctor import normalizes structured unknown title and applies import"`
  - Ожидалось: isolated browser smoke подтверждает preview `TD -> Импорт` и финальное создание канонической задачи для структурного unknown TD-title.
  - Факт: PASS.
- Команда: `npm run typecheck`
  - Ожидалось: обновлённые типы `sourceTaskName` / `effectiveTaskName` / `taskRuleMatch` не ломают TS-контракты.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: обязательный детерминированный gate (`lint -> typecheck -> test -> build`) проходит без новых блокеров.
  - Факт: PASS; `lint` завершился без ошибок (warnings baseline сохранён), `typecheck` PASS, `test` PASS, `build` PASS.

Ручные проверки:
- Проверка: `npm run dev:all`
  - Ожидалось: локальный preview поднимает frontend и backend для smoke-проверки.
  - Факт: frontend поднялся на `http://localhost:3000`; новый backend-процесс не стартовал из-за `EADDRINUSE :::4000`, при этом existing backend ответил `{"ok":true}` на `http://127.0.0.1:4000/api/health`.
- Проверка: isolated browser smoke модалки Time Doctor на структурном unknown кейсе
  - Ожидалось: UI явно показывает `TD -> Импорт`, после confirm создаётся задача `Курс 17.6 Проверка ТЗ`.
  - Факт: PASS через `qa:smoke:pr` на временной SQLite.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: соблюдено; reusable правило про shared Time Doctor normalization seam добавлено в `.memory-bank/code-rules.md`, mandatory-правила не оставлены только в `.cursorrules`.

Изменённые файлы:
- `.memory-bank/code-rules.md`
- `.memory-bank/qa-playbook.md`
- `CODEX_MEMORY.md`
- `Docs/qa-implementation-log.md`
- `Docs/triz-usage-log.md`
- `plans/2026-03-23-1632-td-import-title-rules.md`
- `src/app/page.tsx`
- `src/lib/import/timeDoctorImportPlanner.test.ts`
- `src/lib/import/timeDoctorImportPlanner.ts`
- `src/lib/import/timeDoctorTitleRules.test.ts`
- `src/lib/import/timeDoctorTitleRules.ts`
- `tests/e2e/pr-smoke.spec.ts`
