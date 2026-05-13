Название задачи: Периоды сверки выплат и итог Time Doctor Import
Тип задачи: feature
Дата создания: 2026-05-13 13:20

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Summary:
- Добавить выбор периода в таблицу «Сверка выплат по сотрудникам» без изменения верхних KPI бюджета.
- Сделать блок сопоставления колонок Time Doctor свернутым по умолчанию.
- Добавить живой итог эффекта применения Time Doctor import по часам, начислениям и сотрудникам.

JTBD / проблема:
- Пользователь пытается: быстро сверить бюджет, факт Time Doctor и выплаты за нужный период.
- Сейчас ему мешает: сверка выплат показывает только общий итог по проекту, а Time Doctor import не показывает финансовый эффект до применения.
- Прогресс, который нужен пользователю: выбрать период и увидеть, что именно изменит импорт.
- Ожидаемый результат: пользователь видит периодную таблицу сверки и короткий итог добавляемых часов/сумм по сотрудникам.
- Критерий успеха: таблица сверки пересчитывается по периоду, KPI остаются общими, Time Doctor summary меняется при include/skip и конфликтных решениях.

Job Story:
- Когда я проверяю бюджет после Time Doctor и выплат, я хочу выбрать нужный период и видеть будущий эффект импорта, чтобы быстро сравнить план, факт и выплаты без ручного пересчета.

User Stories:
- Как руководитель проекта, я хочу выбрать произвольный период, отчетную неделю, цикл или квартал в сверке выплат, чтобы видеть сальдо только по нужному интервалу.
- Как руководитель проекта, я хочу видеть эффект применения Time Doctor import до подтверждения, чтобы понять, сколько часов и зарплатного бюджета будет добавлено.
- Как пользователь импорта, я хочу держать сопоставление колонок свернутым, чтобы список задач был виден сразу, но при необходимости я мог раскрыть проверку колонок.

Критерии приемки:
- [x] В блоке «Сверка выплат по сотрудникам» есть компактный выбор периода: весь проект, произвольный период, отчетная неделя, отчетный цикл, отчетный квартал.
- [x] Фильтр периода влияет только на таблицу сверки, а верхние KPI бюджета остаются общими.
- [x] `buildPaymentReconciliation` без `dateRange` сохраняет прежнее поведение.
- [x] `buildPaymentReconciliation` с `dateRange` включает только actualDaily и resourcePayments в выбранных границах.
- [x] Блок «Сопоставление колонок Time Doctor» свернут по умолчанию, раскрывается и показывает статус ошибок в заголовке.
- [x] В Time Doctor import показывается итог эффекта применения: часы, начисления, число сотрудников и разбивка по сотрудникам.
- [x] Свернутый блок сопоставления Time Doctor остается видимым и показывает краткую сверку колонок до раскрытия.
- [x] В Time Doctor summary общие сотрудники, часы и начисления выровнены над соответствующими колонками разбивки, все сотрудники показаны без скрытия.
- [x] Итог Time Doctor пересчитывается при включении/исключении задач и использует только применяемые часы, а не сырой CSV.

Метрика успеха:
- Пользователь может за один проход открыть «Бюджет», выбрать период сверки и проверить эффект Time Doctor import без ручного пересчета.

Цель:
- Реализовать периодную сверку выплат и preview-сводку Time Doctor import в существующем frontend/core контуре без новых backend API и миграций.

Definition of Done:
- [x] Цель пользователя достигнута в пользовательском сценарии.
- [x] Релевантные deterministic checks прошли.
- [x] Если затронут UI: browser oracle выполнен на живом интерфейсе и результат совпал с ожиданием.
- [x] Остаточные риски/долг явно записаны или отсутствуют.

Область:
- ui, core

Вне scope:
- Новые backend API.
- Миграции SQLite.
- Изменение верхних KPI бюджета на периодные значения.
- Изменение логики финального применения Time Doctor import сверх расчета preview-summary.

Класс дефекта / системный риск:
- Риск расхождения preview-расчета с фактическим применением Time Doctor import.
- Риск неверного периода в выплатах из-за смешения дат actualDaily и дат платежей.

Инвариант:
- Таблица сверки должна считать факт по датам actualDaily и выплаты по датам платежей в выбранном периоде.
- Time Doctor summary должен использовать тот же applied/effective daily-hours, который будет добавлен в проект после текущих решений пользователя.

Общий seam / точка системного исправления:
- `src/lib/budget/paymentReconciliation.ts` для периодной сверки выплат.
- `src/app/page.tsx` для UI выбора периода, свернутого mapping-блока и Time Doctor summary.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по стоп-условию.

Стоп-условия / когда спрашивать пользователя:
- [ ] Высокорисковая продуктовая неоднозначность.
- [ ] Destructive/data/prod/secret/main-worktree действие.
- [ ] Нет разрешения, доступа или credential.
- [ ] Merge/conflict требует человеческого выбора.
- [ ] QA уперся в baseline/infra blocker вне scope.
- [ ] Есть несколько валидных продуктовых исходов.

UI browser oracle (если затронут UI):
- UI impact: yes
- Пользовательский flow: открыть `/gant/p/project-1778667007578-j8b6c/?new=1&name=...`, перейти во вкладку «Бюджет», выбрать разные периоды сверки, открыть импорт Time Doctor, раскрыть/свернуть mapping, снять/вернуть задачу из «Будут добавлены».
- Ожидаемый видимый результат: таблица сверки меняется по периоду, KPI остаются общими, mapping свернут по умолчанию и раскрывается, Time Doctor summary пересчитывается без перезагрузки.
- Данные/state для проверки: текущий проект в браузере, существующие выплаты/actualDaily, Time Doctor CSV import flow.
- Проверить слои/interaction: visibility, clickability, focus/close behavior, console/runtime errors, фактическое изменение UI/state.
- Browser evidence source: in-app browser или Playwright по локальному preview.
- URL/base URL: `http://localhost:3000/gant/`
- Итог browser oracle: PASS

Exception (если применимо):
- Причина: не применимо.
- Риск: не применимо.
- План снятия долга: не применимо.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Добавить failing tests для `buildPaymentReconciliation(dateRange)`.
- [x] Шаг 2: Реализовать фильтрацию actualDaily/payments по включительному диапазону.
- [x] Шаг 3: Добавить failing tests/guard для Time Doctor summary helper.
- [x] Шаг 4: Реализовать Time Doctor summary на основе текущих decisions/assessments.
- [x] Шаг 5: Добавить UI выбора периода в «Сверка выплат по сотрудникам».
- [x] Шаг 6: Сделать mapping-блок Time Doctor collapsible и свернутым по умолчанию.
- [x] Шаг 7: Добавить Time Doctor summary в модалку над списками решений.
- [x] Шаг 8: Прогнать targeted checks, полный QA и browser oracle.

План для агента (только если без технического контекста реализация будет неоднозначной):
- Контекст реализации: использовать существующие `InlineDatePicker`, `canonicalReportingPeriods`, `resolveReportingPeriodByIdOrDate`, `assessTimeDoctorDecision`, `findEffectiveEntry`.
- Порядок действий: сначала tests/core, затем UI, после каждого логического batch запускать релевантный deterministic check.
- Технические ограничения: не добавлять новые UI-библиотеки, не менять backend contracts, не менять верхние KPI на периодные.

План QA:
Автоматические проверки:
- [x] `npm run task:test -- src/lib/budget/paymentReconciliation.test.ts`
- [x] `npm run task:test -- src/lib/budget/paymentReconciliation.test.ts src/lib/import/timeDoctorImportPlanner.test.ts`
- [x] `npm run qa:agent`

Ручные проверки:
- [x] Проверить периодную таблицу сверки выплат.
- [x] Проверить раскрытие/сворачивание mapping-блока Time Doctor.
- [x] Проверить пересчет Time Doctor summary при include/skip.
- [x] UI browser oracle.

Смежные варианты для регрессии:
- [x] Период без факта и выплат скрывает строки сотрудников.
- [x] Период включает граничные даты start/end.
- [x] Новые сотрудники Time Doctor с matchedResourceId считаются по ставке matched-сотрудника.

Ожидаемые результаты:
- [x] Targeted tests проходят.
- [x] `qa:agent` проходит.
- [x] Browser oracle проходит без console/runtime errors.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски: большой `src/app/page.tsx` повышает риск UI-регрессии; расчет Time Doctor summary должен совпадать с финальным применением.
- Шаги отката: откатить изменения в `src/lib/budget/paymentReconciliation.ts`, `src/app/page.tsx`, тестах и этом plan-файле.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь запросом `PLEASE IMPLEMENT THIS PLAN`
Подтверждено в: 2026-05-13 13:20

Лог выполнения:
- [x] Начато: 2026-05-13 13:20
- [x] Завершено: 2026-05-13 13:44
- [x] Дополнение: 2026-05-13 13:52 — произвольный период по умолчанию открывается за вчерашний день.
- [x] Дополнение: 2026-05-13 13:59 — исправлена видимость свернутого mapping-блока Time Doctor, выравнивание summary и отображение всех сотрудников.

Результаты QA:
Автоматические проверки:
- Команда: `npm run task:test -- src/lib/budget/paymentReconciliation.test.ts src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: baseline PASS до изменений.
  - Факт: PASS, 2 files / 32 tests.
- Команда: `npm run task:test -- src/lib/budget/paymentReconciliation.test.ts`
  - Ожидалось: новые тесты `dateRange` проходят после реализации.
  - Факт: PASS, 1 file / 3 tests.
- Команда: `npm run task:test -- src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: новые тесты Time Doctor summary проходят после реализации.
  - Факт: PASS, 1 file / 34 tests.
- Команда: `npm run task:test -- src/lib/budget/paymentReconciliation.test.ts src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: targeted regression PASS.
  - Факт: PASS, 2 files / 37 tests.
- Команда: `npm run typecheck`
  - Ожидалось: PASS.
  - Факт: PASS.
- Команда: `npm run lint`
  - Ожидалось: exit 0.
  - Факт: PASS, 0 errors, 176 warnings проекта.
- Команда: `npm run qa:agent`
  - Ожидалось: lint/typecheck/tests/build PASS.
  - Факт: PASS. Machine summary: lint initial PASS, typecheck PASS, tests PASS, build PASS. Vitest: 100 files passed, 1 skipped; 571 tests passed, 2 skipped.
- Команда: `npm run task:test -- src/lib/budget/paymentReconciliation.test.ts`
  - Ожидалось: новый guard на default custom-period PASS.
  - Факт: PASS, 1 file / 4 tests.
- Команда: `npm run typecheck`
  - Ожидалось: PASS после подключения default range helper в UI.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: финальный gate PASS после дополнения.
  - Факт: PASS. Machine summary: lint initial PASS, typecheck PASS, tests PASS, build PASS. Vitest: 100 files passed, 1 skipped; 572 tests passed, 2 skipped.
- Команда: `npm run typecheck`
  - Ожидалось: PASS после UI-правки Time Doctor layout.
  - Факт: PASS.
- Команда: `npm run task:test -- src/lib/import/timeDoctorImportPlanner.test.ts`
  - Ожидалось: PASS после UI-правки, без регресса summary helper.
  - Факт: PASS, 1 file / 34 tests.
- Команда: `npm run qa:agent`
  - Ожидалось: финальный gate PASS после UI-правки Time Doctor layout.
  - Факт: PASS. Machine summary: lint initial PASS, typecheck PASS, tests PASS, build PASS. Vitest: 100 files passed, 1 skipped; 572 tests passed, 2 skipped.
- Команда: `npm run qa:agent`
  - Ожидалось: свежая финальная перепроверка после обновления plan-файла.
  - Факт: PASS. Machine summary: lint initial PASS, typecheck PASS, tests PASS, build PASS. Vitest: 100 files passed, 1 skipped; 572 tests passed, 2 skipped.

Ручные проверки:
- Проверка: live browser smoke через Playwright session `gantt-td`.
  - Ожидалось: периодные режимы работают, KPI не меняются, Time Doctor mapping свернут, summary пересчитывается, подтверждение задач не ломается.
  - Факт: PASS. Произвольный период `23.04.26-24.04.26`; режимы `week`, `cycle`, `quarter`; Time Doctor summary `1.0` -> `0.0` после исключения задачи; модалка закрылась после подтверждения.
- Проверка: live browser smoke через Playwright session `gantt-yesterday`.
  - Ожидалось: при выборе «Произвольный период» обе даты по умолчанию становятся вчерашним днем.
  - Факт: PASS. `start=12.05.26`, `end=12.05.26`, статус `12.05.26 — 12.05.26`, console/runtime errors: 0.
- Проверка: live browser smoke через Playwright session `gantt-td-layout`.
  - Ожидалось: свернутый mapping-блок видим и раскрывается, summary выровнен по колонкам, все сотрудники показаны без строки скрытия.
  - Факт: PASS. Mapping collapsed height: 75px; свернутая строка содержит `Сопоставление:` и `Проект:`; при свернутом состоянии select-элементы колонок скрыты, после `Раскрыть` видны, после `Свернуть` снова скрыты. Summary rows: 7/7; `Еще сотрудников` отсутствует; grid columns итогов и строк сотрудников совпадают; часы `4.7`, начисление `$216.7`; console/runtime errors: 0.
- Проверка: live browser smoke через Playwright после финальной перепроверки.
  - Ожидалось: свернутый mapping-блок показывает сопоставление, раскрытие/сворачивание работает, все 7 сотрудников показаны, итоговые колонки выровнены с разбивкой.
  - Факт: PASS. Summary rows: 7/7; `Сотрудников` = `7`; `Еще сотрудников` отсутствует; grid columns итогов и строк сотрудников совпадают (`1288.25px 96px 112px`); часы `3.9`, начисление `$372.7`; console/runtime errors: 0. Временный CSV удален из `/tmp`.
- UI browser oracle:
  - Flow: открыт `http://localhost:3000/gant/p/project-1778667007578-j8b6c/?new=1&name=%D1%86%D0%B9%D1%83%D0%B2`, проверена вкладка «Бюджет», периоды, импорт Time Doctor, раскрытие/сворачивание mapping, include/skip summary.
  - URL/base URL: `http://localhost:3000/gant/`
  - Ожидалось: PASS без console/runtime errors.
  - Факт: PASS.
  - Console/runtime errors: 0.
  - Cleanup QA-сущностей: временный CSV удален из `/tmp`; QA-сущности в проекте не создавались, импорт подтверждался после исключения единственной задачи.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила не добавлялись; обновлять `AGENTS.md` и/или `.memory-bank/*` не требовалось.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: новых mandatory-правил не добавлялось; `AGENTS.md`, `.memory-bank/*` и `.cursorrules` не требовали изменений.

STAR / profile data / repo-RAG:
- Situation: пользователь не мог выбрать период сверки выплат и заранее увидеть эффект Time Doctor import.
- Task: добавить периодный расчет без изменения KPI и preview-summary, совпадающий с текущими import decisions.
- Action: расширен общий расчетный seam `buildPaymentReconciliation`, добавлен helper Time Doctor summary, UI подключен к существующему reporting calendar и `InlineDatePicker`.
- Result: targeted/unit/full QA и live browser smoke PASS.
- Profile data: основной UI seam — большой файл `src/app/page.tsx`, поэтому добавлены data-testid для browser oracle и проверены typecheck/lint/build; backend/API/migration поверхность не менялась.
- repo-RAG: использованы существующие `canonicalReportingPeriods`, `resolveReportingPeriodByIdOrDate`, `InlineDatePicker`, `assessTimeDoctorDecision`, `resourceRates`; новых правил/governance источников не добавлялось.

TRIZ-вклад:
- Принцип разделения: верхние KPI оставлены глобальными, а фильтр периода применен только к таблице сверки.
- Принцип предварительного действия: Time Doctor import показывает финансовый эффект до применения.
- Принцип посредника: summary построен через существующий `assessTimeDoctorDecision`, чтобы не дублировать логику применяемых часов.

Изменённые файлы:
- `plans/2026-05-13-1320-payment-reconciliation-td-summary.md`
- `src/app/page.tsx`
- `src/lib/budget/paymentReconciliation.ts`
- `src/lib/budget/paymentReconciliation.test.ts`
- `src/lib/import/timeDoctorImportPlanner.ts`
- `src/lib/import/timeDoctorImportPlanner.test.ts`
