Название задачи: Исправить сопоставление Time Doctor для ТЗ/слайдов
Тип задачи: bugfix
Дата создания: 2026-06-05 13:41

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Summary:
- Исправить импорт Time Doctor так, чтобы строки с тем же номером работы и допустимыми языковыми вариантами названия попадали в левый столбец `Требуют проверки`, а не в `Не будут добавлены`.
- Оставить средний столбец `Совпало полностью` максимально строгим: совпадают слова, порядок, номер, даты и сотрудник; допускаются только различия в пунктуации и пробелах.
- Убрать системную причину неверной склейки `2.1.12 -> 2.1.10` и странного отображения вида `Курс 1.3 3.6 ...`.
- Дополнительно закрыть найденную перед финалом UX-деталь: после выбора `Создать новую задачу` select должен позволять вернуться к найденному project-wide кандидату.

Связь с product charter:
- Решение сохраняет продуктовый инвариант из `.memory-bank/product-charter.md`: пользователь должен управлять планом и фактом в одном интерфейсе без ручного сведения данных и без потери доверия к сохранённому состоянию.
- Для GanttBB это не косметика импорта, а доверие к факту: пользователь должен видеть, какие часы точно применятся, какие требуют проверки, а какие действительно нельзя применить.

JTBD / проблема:
- Пользователь пытается: импортировать факт Time Doctor в проект MBA RUS и быстро разобрать строки, где Time Doctor немного иначе называет ту же работу.
- Сейчас ему мешает: импорт либо предлагает неверную задачу из другого номера, либо отправляет строку в `Не будут добавлены`, хотя подходящая задача есть в Ганте.
- Прогресс, который нужен пользователю: увидеть правильную задачу-кандидат в левом столбце и вручную подтвердить расхождения по сотруднику, дате или формулировке.
- Ожидаемый результат: `ТЗ на слайды`, `ТЗ слайды`, `слайды` и `слайдов` учитываются как допустимые варианты для проверки, но не как точное совпадение.
- Критерий успеха: пользователь больше не тратит время на поиск очевидной задачи вручную и не получает ложного ощущения, что неточная строка совпала полностью.

Job Story:
- Когда я импортирую Time Doctor и вижу строки с похожим, но не полностью совпадающим названием, я хочу, чтобы система подставила правильную задачу-кандидат в `Требуют проверки`, чтобы я мог проверить исполнителя, дату и название перед применением часов.

User Stories:
- Как руководитель проекта, я хочу, чтобы `Совпало полностью` содержало только строки с полным совпадением задачи, сотрудника и даты, чтобы я мог не проверять этот столбец вручную.
- Как пользователь импорта Time Doctor, я хочу, чтобы `ТЗ на слайды` и `ТЗ слайды` считались одним типом работы для ручной проверки, чтобы система не теряла очевидную связь между TD и Гантом.
- Как пользователь импорта Time Doctor, я хочу, чтобы `слайды` и `слайдов` считались допустимыми вариантами при подборе кандидата, чтобы строка попадала в левый столбец вместо правого.
- Как пользователь импорта Time Doctor, я хочу, чтобы номер `2.1.12` был сильнее даты и похожести, чтобы импорт не предлагал `2.1.10` при наличии `2.1.12`.

Критерии приемки:
- [x] Строка `2.1.12 ТЗ на слайды — Даша Булатова` выбирает задачу `2.1.12 ТЗ слайды`, если такая задача есть в проекте, и не выбирает `2.1.10 ТЗ слайды`.
- [x] Строка `2.1.11 ТЗ на слайды — Даша Булатова` выбирает задачу `2.1.11 ТЗ слайды`, а не ближайшую по дате `2.1.10 ТЗ слайды`.
- [x] Строка `2.1.7 Актуализация слайды — Элина Самадинова` выбирает `2.1.7 Актуализация слайдов` и попадает в `Требуют проверки`.
- [x] Строка `1.3.6 Актуализация слайды — Элина Самадинова` выбирает существующую `1.3.6 Актуализация слайдов` даже при расхождении исполнителя и попадает в `Требуют проверки`, а не в `Не будут добавлены`.
- [x] Строка `1.3.6 ТЗ на слайды — Полина Ефремова` выбирает `1.3.6 ТЗ слайды` и остаётся на проверке, если название или дата не совпадают строго.
- [x] В `Совпало полностью` не попадают строки, где различаются предлог `на`, окончание `слайды/слайдов`, исполнитель или дата.
- [x] В `Совпало полностью` допускаются только различия пунктуации и пробелов при совпадающих словах, порядке, номере, дате и сотруднике.
- [x] В preview больше не появляется эффективное имя вида `Курс 1.3 3.6 Актуализация слайды`.
- [x] Быстрые варианты и select в UI показывают правильный структурный кандидат выше широких похожих вариантов.
- [x] После выбора `Создать новую задачу` select снова показывает точный project-wide кандидат и позволяет вернуться к нему.

Метрика успеха:
- На приложенном CSV/JSON проблемные строки из скриншотов попадают в `Требуют проверки` с правильной выбранной задачей, а средний столбец остаётся только для 100% безопасных совпадений.

Цель:
- Разделить строгую точность, проверочное совпадение и похожесть в Time Doctor import planner так, чтобы автоподбор был полезным, но `Совпало полностью` не становился рискованным.

Definition of Done:
- [x] Цель пользователя достигнута в пользовательском сценарии.
- [x] Релевантные deterministic checks прошли.
- [x] Browser oracle выполнен на живом интерфейсе импорта Time Doctor и результат совпал с ожиданием.
- [x] Остаточные риски/долг явно записаны или отсутствуют.

Область:
- `core`: правила названий Time Doctor и planner сопоставления задач.
- `ui`: preview-раскладка импорта Time Doctor только если текущие UI-потребители требуют новое поле или иначе показывают неверный порядок кандидатов.

Вне scope:
- Изменение CSV parser-а, ставок, начислений, backend API, SQLite schema, сохранённых пользовательских данных.
- Массовый рефакторинг `src/app/page.tsx`.
- Автоматическое применение импорта к пользовательскому проекту без ручного подтверждения.

Факты воспроизведения:
- CSV: `/Volumes/Mac Gvozdi/Yandex.Disk.localized/1. Загрузки/projects_and_tasks_report_daily_2026_06_02_projects_and_tasks_report.csv`.
- JSON state: `/Volumes/Mac Gvozdi/Yandex.Disk.localized/1. Загрузки/Промежуточный_MBA_RUS_2026_06_05_125814_2026_06_05_12_59.json`.
- В проекте есть `2.1.12 ТЗ слайды`, но текущий preview для `2.1.12 ТЗ на слайды` выбирает `2.1.10 ТЗ слайды`.
- В проекте есть `2.1.7 Актуализация слайдов`, но текущий preview для `2.1.7 Актуализация слайды` уходит в правый столбец.
- В проекте есть `1.3.6 Актуализация слайдов`, но текущий preview строит плохой canonical title `Курс 1.3 3.6 Актуализация слайды` и не выбирает задачу.

STAR triage:
- Situation: пользователь импортирует факт Time Doctor и видит, что строки из скриншотов классифицируются не так, как ожидается.
- Task: найти системную причину неверного столбца и неверного target-кандидата, не ослабив средний столбец.
- Action: разделить ключи точного совпадения и ключи проверочного сопоставления, затем переупорядочить auto-pick по структурной идентичности номера.
- Result: строки с языковыми вариантами получают правильный target на проверку, а `Совпало полностью` остаётся безопасным.

Profile data:
- `src/lib/import/timeDoctorTitleRules.ts`: 299 строк, общий seam для нормализации названий.
- `src/lib/import/timeDoctorImportPlanner.ts`: 2201 строка, горячий seam preview/auto-pick/search/recompute.
- `src/lib/import/timeDoctorImportPlanner.test.ts`: 2205 строк, основной regression suite для planner-а.
- `src/app/page.tsx`: 29475 строк, высокий риск UI-регрессии; изменения здесь допустимы только если planner API требует минимальной адаптации.
- Complexity scan: 80 общих findings по репозиторию, 0 scanner findings по `timeDoctor*` и `page.tsx`; всё равно план сохраняет индексный подход, чтобы не добавить широкие fuzzy-сканы по проекту.

Repo-RAG / исторический контекст:
- `.memory-bank/product-charter.md`: ключевой инвариант — UI, preview и сохранённое состояние не должны расходиться.
- `CODEX_MEMORY.md`: Time Doctor уже ломался на широких canonical/project-wide fallback и manual search; прошлые prevention rules требуют canonical keys и project-wide fallback только после resource-scoped логики.
- `plans/2026-06-03-1551-td-literal-resource-match.md`: прошлый fix уже закрепил, что literal same-resource evidence сильнее широкого canonical/date-nearest fallback.
- Новый дефект является продолжением того же класса, но не решается прошлым guard-ом: тут теряется локальный номер задачи и смешиваются strict exact и review-equivalence.

Класс дефекта / системный риск:
- Semantic matching defect / over-broad canonicalization with lost structured identity.
- Риск: ложные совпадения опаснее ручной проверки, потому что средний столбец пользователь должен иметь право не читать.

Инвариант:
- Структурный номер задачи из Time Doctor (`course.lesson.localTask`) не должен теряться при canonicalization.
- `Совпало полностью` использует только strict exact title + same resource + same date coverage.
- Review matching может использовать допустимые языковые варианты, но его результат всегда остаётся в `Требуют проверки`.

Общий seam / точка системного исправления:
- `src/lib/import/timeDoctorTitleRules.ts`: единая модель identity для strict/review title keys.
- `src/lib/import/timeDoctorImportPlanner.ts`: единая ranking-логика для resource-scoped, project-wide, search и recompute after resource remap.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

TRIZ pass:
- Противоречие: системе нужно быть мягкой при поиске кандидата, но жёсткой при классификации `Совпало полностью`.
- Принцип 1, дробление: разделить одно понятие "совпало" на `strictExactKey`, `reviewMatchKeys` и `similarCandidates`.
- Принцип 24, посредник: использовать typed title identity как посредника между raw TD title, canonical display и target candidates.
- Принцип 10, предварительное действие: заранее построить индекс структурных ключей задач проекта, чтобы не компенсировать плохие candidates поздним date tie-breaker.
- Выбор fix-path: не расширять один canonical key, а ввести два независимых уровня совпадения и ранжирование по специфичности.

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя при реализации.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по стоп-условию.

Стоп-условия / когда спрашивать пользователя:
- [ ] Если возникнет продуктовая неоднозначность, ослаблять ли `Совпало полностью` сверх пунктуации и пробелов.
- [ ] Если для browser oracle потребуется применить импорт к реальному пользовательскому проекту, а не к QA-копии/preview.
- [ ] Если QA выявит baseline/infra blocker вне зоны Time Doctor import.

UI browser oracle:
- UI impact: yes
- Пользовательский flow: открыть GanttBB, загрузить приложенный JSON состояния MBA RUS, открыть `Бюджет -> Импорт Time Doctor`, загрузить приложенный CSV, перейти до шага задач.
- Ожидаемый видимый результат: проблемные строки отображаются в `Требуют проверки` с правильной выбранной задачей; `Совпало полностью` не содержит строк с `на слайды` или `слайды/слайдов`; `Не будут добавлены` не содержит строк, для которых есть структурный кандидат.
- Данные/state для проверки: приложенные JSON и CSV из сообщения пользователя.
- Проверить слои/interaction: модалка видима, списки скроллятся, select/quick-pick кликабельны, выбранный target сохраняется в строке, console/runtime errors отсутствуют.
- Browser evidence source: isolated Playwright или in-app browser на task-scoped preview.
- URL/base URL: `http://localhost:3228/gant`, backend health `http://localhost:4228/api/health`.
- Итог browser oracle: PASS.
- Фактический результат: preview Time Doctor открылся на QA-копии проекта, проблемные строки остались в `Требуют проверки`, `Совпало полностью` = 0 для проверяемого CSV, `Не будут добавлены` = 0 для этих строк, `Курс 1.3 3.6 ...` не отображается.
- Interaction result: quick-pick для `2.1.12 ТЗ слайды` кликабелен, select переключается в `Создать новую задачу`, затем снова показывает и применяет `2.1.12 ТЗ слайды`.
- Console/runtime errors: отсутствуют.
- Cleanup: временные QA-проекты `qa-td-slides-select-*` удалены; импорт к реальному пользовательскому проекту не применялся.

Exception (если применимо):
- Причина: не применяется.
- Риск: не применяется.
- План снятия долга: не применяется.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Запустить baseline targeted tests: `npm run task:test -- src/lib/import/timeDoctorTitleRules.test.ts src/lib/import/timeDoctorImportPlanner.test.ts`; baseline прошёл до изменений, 73 tests.
- [x] Шаг 2: Добавить failing tests в `src/lib/import/timeDoctorTitleRules.test.ts` на strict exact normalization: пунктуация/пробелы допустимы, `ТЗ на слайды` и `ТЗ слайды` не являются strict exact.
- [x] Шаг 3: Добавить failing tests в `src/lib/import/timeDoctorTitleRules.test.ts` на structured titles: `2.1.12 ТЗ на слайды` сохраняет local task number `12`, а `1.3.6 Актуализация слайды` не превращается в `Курс 1.3 3.6 ...`.
- [x] Шаг 4: Реализовать typed title identity helper в `src/lib/import/timeDoctorTitleRules.ts` с отдельными strict и review keys.
- [x] Шаг 5: Запустить `npm run task:test -- src/lib/import/timeDoctorTitleRules.test.ts`; title rules suite прошёл, 23 tests.
- [x] Шаг 6: Добавить failing tests в `src/lib/import/timeDoctorImportPlanner.test.ts` для `2.1.12`, `2.1.11`, `2.1.7 Актуализация`, `1.3.6 Актуализация`, `1.3.6 ТЗ`, а также regression-case `create-new -> вернуться к project-wide target`.
- [x] Шаг 7: Обновить candidate ranking в `src/lib/import/timeDoctorImportPlanner.ts`: full structural match выше date-nearest и broad canonical; project-wide structural match рассматривается до неверного same-resource broad match.
- [x] Шаг 8: Обновить exact bucket logic в `getTimeDoctorDecisionReviewBucket`: strict exact title + same resource + date coverage; review equivalence не может переводить строку в `exact-match`.
- [x] Шаг 9: Проверить `recomputeTimeDoctorDecisionForResource`, чтобы remap сотрудника пересчитывал candidates теми же правилами, что и initial preview.
- [x] Шаг 10: Проверить `searchTimeDoctorTargetCandidates`, чтобы selected target и create-new fallback не поднимали неверный broad candidate выше структурно правильной задачи.
- [x] Шаг 11: Запустить `npm run task:test -- src/lib/import/timeDoctorImportPlanner.test.ts`; planner suite прошёл, 57 tests.
- [x] Шаг 12: UI-consumer в `src/app/page.tsx` менять не потребовалось; `npm run typecheck` прошёл.
- [x] Шаг 13: Запустить полный `npm run qa:agent`; lint, typecheck, tests и build прошли.
- [x] Шаг 14: Выполнить browser oracle на task-scoped preview с приложенными файлами; видимые столбцы, quick-pick/select и выбранные задачи совпали с критериями приемки.
- [x] Шаг 15: Обновить этот план результатами QA, browser evidence, TRIZ-вкладом и списком изменённых файлов.

План для агента:
- Контекст реализации:
  - Текущий `slides-brief` rule строит canonical name по `courseNumber` и `lessonNumber`, но не по `localTaskNumber`, поэтому `2.1.12`, `2.1.11` и `2.1.10` конкурируют как одна широкая семья.
  - Generic branch для triple title возвращает display tail `3.6 ...`, а потом добавляет `Курс 1.3`, что создаёт `Курс 1.3 3.6 ...`.
  - Planner сейчас использует несколько разных смыслов `exact`: literal, canonical, course-rule и similar-adjacent evidence должны быть разделены по силе.
- Порядок действий:
  - В `timeDoctorTitleRules.ts` добавить helper, который возвращает display title, strict exact key, review keys и structured identity.
  - Для strict key нормализовать только разделители, пунктуацию и пробелы; не удалять предлоги, не менять окончания, не склеивать разные номера.
  - Для review keys разрешить только контролируемые family-variants: `ТЗ на слайды`/`ТЗ слайды`, `слайды`/`слайдов`, `Актуализация слайды`/`Актуализация слайдов`.
  - В `timeDoctorImportPlanner.ts` ранжировать candidates по tier: literal/strict same-resource, structural full, structural local внутри курса, family review, similar.
  - Date tie-breaker применять только внутри одного structural identity, а не между `2.1.10`, `2.1.11`, `2.1.12`.
  - Project-wide structural candidate с другим исполнителем можно выбрать автоматически, но такая строка обязана остаться `needs-review`.
- Технические ограничения:
  - Не добавлять широкий fuzzy-search по всему проекту в каждом row; использовать индексированные keys/sets.
  - Не менять shape публичных UI decisions без необходимости.
  - Не ломать legacy `К17.6 ТЗ на слайды` и существующие tests для локального названия внутри группы `Курс №2.1`.

План QA:
Автоматические проверки:
- [x] `npm run task:test -- src/lib/import/timeDoctorTitleRules.test.ts`
- [x] `npm run task:test -- src/lib/import/timeDoctorImportPlanner.test.ts`
- [x] `npm run task:test -- src/lib/import/timeDoctorTitleRules.test.ts src/lib/import/timeDoctorImportPlanner.test.ts`
- [x] `npm run typecheck`
- [x] `npm run qa:agent`
- [x] `npm run task:qa:agent -- --preview-mode restart`

Ручные проверки:
- [x] UI browser oracle на приложенном JSON/CSV.
- [x] Проверка, что строка с `ТЗ на слайды` не появляется в `Совпало полностью`.
- [x] Проверка, что quick-pick/select первым показывает структурно правильную задачу.
- [x] Проверка, что после `Создать новую задачу` select снова даёт выбрать найденный project-wide target.

Смежные варианты для регрессии:
- [x] Legacy `ст 1 К17.6 ТЗ на слайды` продолжает строить прежний target.
- [x] Local-only task title внутри группы `Курс №2.1` продолжает матчиться для `2.1.1 Актуализация скрипт`.
- [x] Typo-case `Актулизация скрипт` не начинает попадать в `Совпало полностью`.
- [x] Other-project/manual search flow сохраняет project-wide candidates.
- [x] Completed-conflict/collision policy не меняет gating из-за нового ranking.

Ожидаемые результаты:
- [x] Все новые tests сначала падают на текущем коде и проходят после реализации.
- [x] Targeted suites проходят после каждого логического change batch.
- [x] Full `qa:agent` проходит перед финальным статусом done.
- [x] Browser oracle подтверждает пользовательский сценарий на реальном UI.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в плане отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты.
- [x] Формат выдачи соблюден: исходный код изменён хирургически, без full-file overwrite и без placeholder-реализаций.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски: слишком широкая review-normalization может снова начать предлагать неверные задачи; изменение ranking может затронуть старые сценарии manual search и remap сотрудника.
- Шаги отката: revert изменений task branch до публикации; если опубликовано, revert commit и повторный `qa:agent`.

Подтверждение:
- [ ] Ожидает подтверждения реализации
- [x] Подтверждено пользователем
Подтвердил: пользователь через `/goal ... проверь ... и реализуй план`
Подтверждено в: 2026-06-05

Лог выполнения:
- [x] Начато: 2026-06-05 13:41, создан план.
- [x] Завершено: 2026-06-05 14:37, реализация и финальный QA завершены.

Результаты QA:
Автоматические проверки:
- Команда: `npm run task:test -- src/lib/import/timeDoctorTitleRules.test.ts src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: baseline suite проходит до изменения кода.
  - Факт: PASS до изменений, 2 files, 73 tests.
- Команда: `npm run task:test -- src/lib/import/timeDoctorTitleRules.test.ts src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: новые tests падают до реализации.
  - Факт: RED ожидаемо, 6 failures на новых title/planner сценариях.
- Команда: `npm run task:test -- src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: новый create-new/select regression падает до fix.
  - Факт: RED ожидаемо, `expected [] to include 't-brief-2-1-12'`.
- Команда: `npm run task:test -- src/lib/import/timeDoctorTitleRules.test.ts`
  - Ожидалось: title rules suite проходит после title fix.
  - Факт: PASS, 23 tests.
- Команда: `npm run task:test -- src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: planner suite проходит после planner/search fix.
  - Факт: PASS, 57 tests.
- Команда: `npm run task:test -- src/lib/import/timeDoctorTitleRules.test.ts src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: целевые suites проходят вместе.
  - Факт: PASS, 2 files, 80 tests.
- Команда: `npm run typecheck`
  - Ожидалось: TypeScript без ошибок.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: полный gate проходит перед завершением.
  - Факт: PASS, lint/typecheck/tests/build; tests: 127 passed, 1 skipped; assertions: 757 passed, 2 skipped.
- Команда: `npm run task:qa:agent -- --preview-mode restart`
  - Ожидалось: task-scoped preview и QA checkpoint соответствуют последней версии.
  - Факт: PASS, frontend `http://localhost:3228/gant`, backend health `http://localhost:4228/api/health`.
- Команда: `npm run typecheck`
  - Ожидалось: cleanup временных preview-путей в `tsconfig.json` не ломает конфиг.
  - Факт: PASS.

Ручные проверки:
- Проверка: UI browser oracle
  - Ожидалось: проблемные строки находятся в `Требуют проверки` с правильными targets.
  - Факт: PASS на QA-копии проекта; review = 34, exact = 0, skipped = 0 для проверяемого CSV; проблемные строки и targets видимы.
- UI browser oracle:
  - Flow: загрузить JSON MBA RUS, импортировать CSV Time Doctor, проверить списки задач.
  - URL/base URL: `http://localhost:3228/gant`; QA project URL `http://localhost:3228/gant/p/qa-td-slides-select-*/?tab=budget`.
  - Ожидалось: см. критерии приемки.
  - Факт: PASS; bad canonical `Курс 1.3 3.6 ...` не найден; `2.1.12`, `2.1.11`, `2.1.7`, `1.3.6` candidates видимы.
  - Interaction fact: quick-pick `2.1.12 ТЗ слайды` selected; select переключился в `Создать новую задачу`; после этого target `2.1.12 ТЗ слайды` снова появился и был выбран обратно.
  - Console/runtime errors: отсутствуют.
  - Screenshot artifacts: `.agent-optimization/outputs/browser-oracles/td-slides-match/oracle-qa-td-slides-1780658621718.png`, `.agent-optimization/outputs/browser-oracles/td-slides-match/oracle-select-target-fixed.png`.
  - Cleanup QA-сущностей: временные QA-проекты удалены; импорт к реальному проекту не применялся.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`, если реализация выявит новое повторяемое правило.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: новые mandatory governance-правила не добавлялись; изменение локальное для Time Doctor import behavior и покрыто tests/browser oracle.

Изменённые файлы:
- `plans/2026-06-05-1341-td-slides-match.md`
- `src/lib/import/timeDoctorTitleRules.ts`
- `src/lib/import/timeDoctorTitleRules.test.ts`
- `src/lib/import/timeDoctorImportPlanner.ts`
- `src/lib/import/timeDoctorImportPlanner.test.ts`
- `Docs/triz-usage-log.md` — auto-trigger от `task:qa:agent` для `historical_recurrence`.
- Ignored browser evidence: `.agent-optimization/outputs/browser-oracles/td-slides-match/*.png`.
