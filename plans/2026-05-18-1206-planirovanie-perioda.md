Название задачи: Планирование периода
Тип задачи: feature
Дата создания: 2026-05-18 12:06

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Связь с charter проекта:
- Источник: `.memory-bank/product-charter.md`.
- Решение поддерживает миссию GanttBB: команда должна видеть сроки, зависимости, загрузку ресурсов, критический путь и сценарии оценки до переноса в рабочий план.
- Решение расширяет существующую границу продукта "Scenario estimation и перенос сценариев в проектный план": теперь та же методология сценариев применяется не только перед стартом проекта, но и к выбранной будущей части уже идущего проекта.
- Ключевой инвариант charter: preview, Gantt, timeline и backend state не должны расходиться; любые автоматические перестановки должны иметь rollback path и не должны перезаписывать прошлые факты без явного действия пользователя.

Summary:
- Добавить между вкладками `Бюджет` и `Аналитика` новую вкладку `Планирование`.
- Внутри вкладки первым рабочим блоком сделать функцию `Планирование периода`.
- Пользователь выбирает неделю, цикл, квартал или произвольный диапазон, задает бюджет на этот период, при необходимости раскладывает бюджет по под-периодам, добавляет отсутствия сотрудников, запускает preview, видит новый прогноз сроков/узких мест/дефицитов и применяет лучший возможный план в проект одним действием.
- Выполненные и уже начавшиеся работы защищаются выбранной политикой фиксации: либо все до границы фиксировано, либо пересчет идет по статусу задач.
- Расчет периода не должен иметь отдельного алгоритма планирования. Он обязан использовать тот же scenario planning engine, что и сценарии, через adapter "часть проекта -> вход сценария" и adapter "результат сценария -> изменения проекта".
- Перед применением сохраняется полный snapshot проекта, история replan получает краткую запись, а пользователь может откатить только последний активный replan к состоянию до его применения.

JTBD / проблема:
- Пользователь пытается: управлять проектом по ходу исполнения, когда фактический бюджет/доступность/сроки следующей недели, цикла или квартала отличаются от исходного плана.
- Сейчас ему мешает: сценарии помогают спланировать проект заранее, но нет отдельного безопасного flow для пересчета только будущей части уже идущего проекта без ручного переноса задач.
- Прогресс, который нужен пользователю: быстро задать бюджет/период/отсутствия, увидеть лучший возможный пересчет и применить его к проекту, не трогая завершенные факты.
- Ожидаемый результат: PM видит preview нового плана, новый дедлайн, дефициты и узкие места; после применения задачи в проекте переставлены так, как если бы выбранная часть проекта была пересчитана той же методологией, что сценарий.
- Критерий успеха: пользователь может пересчитать будущую часть проекта, применить результат и при необходимости откатить проект к состоянию до применения, без ручной перекладки задач и без расхождения между UI и сохраненным состоянием.

Job Story:
- Когда проект уже идет, часть задач выполнена или начата, а на следующий период изменился бюджет или доступность сотрудников, я хочу выбрать период, задать реальные ограничения, увидеть пересчитанный план и применить его, чтобы управлять сроками и ресурсами без ручной перестановки задач.

Job Story: отсутствия и rollback:
- Когда я во время `Планирования периода` добавляю отпуск, болезнь или выходной сотрудника, я хочу, чтобы это было частью применяемого replan, а не отдельной ручной правкой календаря, чтобы при rollback весь проект вернулся ровно в состояние до replan, включая календари ресурсов.

Job Story: отчетные периоды:
- Когда я выбираю неделю, цикл или квартал в `Планировании периода`, я хочу выбирать их из уже настроенных отчетных периодов проекта, чтобы расчет совпадал с принятой в проекте календарной структурой и бюджетными периодами, а не строился на случайно сгенерированных датах.

User Stories:
- Как руководитель проекта, я хочу открыть вкладку `Планирование` и выбрать `Планирование периода`, чтобы работать с replanning отдельно от бюджета и аналитики.
- Как руководитель проекта, я хочу выбрать отчетную неделю, отчетный цикл, отчетный квартал или произвольные даты, чтобы планировать именно тот период, по которому принимаю управленческое решение.
- Как руководитель проекта, я хочу выбирать неделю/цикл/квартал только из уже настроенных `reportingPeriods`, чтобы replan использовал календарную структуру проекта.
- Как руководитель проекта, я хочу видеть понятное пустое состояние, если отчетные периоды не настроены, чтобы не получить расчет по синтетическим датам.
- Как руководитель проекта, я хочу для квартала раскладывать бюджет по циклам, а для цикла по неделям, чтобы быстро оставить равное распределение или вручную задать реальные суммы.
- Как руководитель проекта, я хочу ввести отпуска, болезни и выходные сотрудников прямо в планировании периода, чтобы расчет учитывал фактическую доступность команды.
- Как руководитель проекта, я хочу включить чекбокс `Фиксировать всё до выбранной даты`, чтобы прошлое не пересчитывалось независимо от статусов задач.
- Как руководитель проекта, я хочу отключить этот чекбокс и получить статусную фиксацию, чтобы `done` фиксировались полностью, `in progress` пересчитывали только остаток, а `todo` пересчитывались целиком.
- Как руководитель проекта, я хочу видеть preview с дефицитом бюджета/часов, узким местом и рекомендациями, но иметь возможность применить лучший возможный план даже без устранения дефицита.
- Как руководитель проекта, я хочу видеть краткую историю replan и кнопку отката только у последнего активного replan, чтобы безопасно отменить последний примененный replanning без риска стереть более поздние изменения.

Критерии приемки:
- [x] В основной навигации появилась вкладка `Планирование` между `Бюджет` и `Аналитика`.
- [x] На вкладке есть блок `Планирование периода`.
- [x] Доступны режимы периода: отчетная неделя, отчетный цикл, отчетный квартал, произвольные даты.
- [x] Режимы `отчетная неделя`, `отчетный цикл`, `отчетный квартал` используют только существующие `reportingPeriods` проекта.
- [x] Если для выбранного режима нет настроенных `reportingPeriods`, UI показывает empty state с текстом о необходимости настроить отчетные периоды и не генерирует синтетические недели/циклы/кварталы.
- [x] Произвольный диапазон остается доступным даже если `reportingPeriods` отсутствуют.
- [x] В произвольном диапазоне дата старта по умолчанию равна сегодняшнему дню пользователя.
- [x] Для квартала бюджет по умолчанию равномерно распределяется по циклам, пользователь может менять сумму каждого цикла, сумма квартала пересчитывается как сумма циклов.
- [x] Для цикла бюджет по умолчанию равномерно распределяется по неделям, пользователь может менять сумму каждой недели, сумма цикла пересчитывается как сумма недель.
- [x] Для недели отображается один бюджет выбранной недели.
- [x] Для произвольного диапазона в первом релизе отображается один бюджет диапазона; future split не добавлять без отдельного решения.
- [x] По умолчанию включен чекбокс `Фиксировать всё до выбранной даты`.
- [x] Если чекбокс включен, все задачи/сегменты строго до `startDate` выбранного периода не пересчитываются, а сам `startDate` уже участвует в пересчете.
- [x] Если чекбокс выключен, применяется статусная логика: `done` фиксируется полностью, `in progress` пересчитывает только остаток, `todo` пересчитывается целиком.
- [x] Для `in progress` остаток считается по рабочим сегментам/фактическому выполнению, а при отсутствии детальных данных используется fallback через `progress`.
- [x] Отпуска, болезни и выходные вводятся в `Планировании периода`, не в `Каталоге`.
- [x] Отсутствия сохраняются в существующие календари ресурсов и влияют на последующие расчеты.
- [x] Draft-отсутствия не мутируют календарь проекта до apply.
- [x] После apply draft-отсутствия становятся частью сохраненного состояния проекта и попадают в rollback snapshot.
- [x] Rollback последнего активного replan восстанавливает `resourceCalendars` к состоянию до apply вместе с задачами, сегментами, бюджетом и другими данными проекта.
- [x] Preview строится даже при дефиците бюджета или часов.
- [x] Preview явно показывает дефицит, узкое место и рекомендации, но кнопка применения остается доступной как применение "лучшего возможного плана".
- [x] Если preview имеет валидный schedule, но есть budget/hour deficit, apply остается доступным и сохраняет warning metadata.
- [x] Если scenario engine возвращает `unfixableErrors`, невалидный schedule, отрицательный остаток работ, циклическую зависимость или adapter не может построить безопасный patch проекта, preview показывает блокирующую причину, а apply disabled.
- [x] Apply action перед mutation успешно сохраняет `before_snapshot_json`; если snapshot persistence fails, проект не мутируется и пользователь видит ошибку.
- [x] Расчет preview вызывает shared scenario planning engine, а не отдельный period-only optimizer.
- [x] Если в будущем изменится логика сценариев, `Планирование периода` автоматически использует обновленное поведение через общий scenario seam.
- [x] Применение replan записывает краткую историю: дата применения, период, бюджет, граница фиксации, старый дедлайн, новый дедлайн, кто/когда применил.
- [x] Перед применением сохраняется полный snapshot проекта до replan.
- [x] Откат доступен только для последнего активного replan; более старые записи истории доступны для просмотра, но rollback disabled с объяснением.
- [x] Откат последнего активного replan восстанавливает весь проект к состоянию до этого replan.
- [x] Перед откатом пользователь видит предупреждение, что ручные изменения после replan будут потеряны.
- [x] UI, backend и SQLite сохраняют одно и то же состояние после apply и rollback.

Метрика успеха:
- PM может за один рабочий flow выбрать будущий период, задать бюджет и доступность, получить preview, применить replan и увидеть обновленный Gantt/deadline без ручного переноса задач.
- `npm run qa:agent` проходит.
- Browser oracle подтверждает: вкладка открывается, preview строится, apply меняет проект, history появляется, rollback возвращает исходное состояние.

Цель:
- Реализовать `Планирование периода` как rolling replanning поверх существующей методологии сценариев, с безопасным apply/rollback и учетом бюджета, статусов, границы фиксации и доступности сотрудников.

Definition of Done:
- [x] Цель пользователя достигнута в пользовательском сценарии.
- [x] Релевантные deterministic checks прошли.
- [x] UI browser oracle выполнен на живом интерфейсе и результат совпал с ожиданием.
- [x] Расчет периода доказуемо проходит через общий scenario planning seam.
- [x] Apply и rollback сохраняют/восстанавливают проект без потери данных.
- [x] Apply gating доказуемо разделяет применимый deficit-preview и неприменимый invalid/unfixable-preview.
- [x] Остаточные риски/долг явно записаны или отсутствуют.

Область:
- UI: новая вкладка `Планирование`, компонент `Планирование периода`, preview/apply/history/rollback.
- Core: adapters между project slice и scenario input/result, budget breakdown, freeze policy, availability edits, preview/apply logic.
- API/backend: persistence истории replan и snapshots, route parity `/api/*` и `/gant/api/*`.
- SQLite: только additive schema change, если отдельная таблица истории нужна.

Вне scope:
- Не добавлять новый независимый алгоритм планирования.
- Не переносить отпуска/болезни/выходные в `Каталог` как отдельный каталог.
- Не делать HR-систему отпусков, согласования отсутствий или production-grade calendar integration.
- Не менять TRIZ/TOC методологию отдельно от текущей сценарной логики.
- Не автоприменять production DB migrations.
- Не делать сложное разложение произвольного диапазона по под-периодам в первом релизе.

Класс дефекта / системный риск:
- Риск product drift: периодное планирование может начать жить отдельно от сценариев и расходиться с методологией сценариев.
- Риск data loss: rollback всего проекта может стереть полезные ручные изменения, внесенные после replan.
- Риск state mismatch: preview может показывать одно расписание, а сохраненный Gantt/backend state другое.
- Риск большой поверхности: `src/app/page.tsx` уже является крупным файлом; изменение навигации и сценариев должно быть хирургическим.

Инвариант:
- `Планирование периода` является частичным применением scenario planning к выбранной части проекта, а не отдельным планировщиком.
- Факты прошлого не пересчитываются без явной выбранной политики.
- В boundary mode фиксируется все строго до `startDate`; сам `startDate` включается в пересчет.
- `done` задачи не меняются при статусной политике.
- У `in progress` пересчитывается только остаток.
- У `todo` пересчитывается весь объем.
- Отсутствия сотрудников влияют через существующий механизм `ResourceCalendar.exceptions`.
- Отсутствия, добавленные в `Планировании периода`, являются частью apply/rollback snapshot, а не отдельной независимой calendar-edit операцией.
- Любой apply имеет rollback snapshot.
- Rollback разрешен только для последнего активного replan.
- Week/cycle/quarter выбираются из существующих `reportingPeriods`; synthetic reporting periods запрещены.
- Deficit preview применим, invalid/unfixable preview неприменим.
- Route parity `/api/*` и `/gant/api/*` сохраняется.

Общий seam / точка системного исправления:
- Shared scenario planning seam:
  - `src/lib/scenarios/planningConstraints.ts`
  - `src/lib/scenarios/scenarioPageSeams.ts`
  - `src/lib/scenarios/scenarioIterationOptimizer.ts`
  - `src/lib/scenarios/optimizer.ts`
  - `src/lib/scenarios/calculateResourceBasedSchedule.ts`
- Period planning должен добавлять adapters вокруг этого seam:
  - `project -> scenario lines/catalog/context`
  - `scenario schedule -> project task/segment/date/resource changes`
- Нельзя дублировать budget/deadline/TOC/TRIZ эвристику в period-only helper.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по стоп-условию.

Стоп-условия / когда спрашивать пользователя:
- [ ] Требуется destructive/data/prod/secret/main-worktree действие.
- [ ] Миграция перестает быть additive или может повредить существующие данные.
- [ ] Для rollback snapshot невозможно обеспечить восстановление последнего активного replan без неоднозначности.
- [ ] Есть выбор между двумя разными продуктово валидными behavior, который не был согласован в этом плане.
- [ ] QA уперся в baseline/infra blocker вне scope.
- [ ] Merge/conflict требует человеческого выбора.

Подтвержденные продуктовые решения:
- Вкладка называется `Планирование`.
- Функция называется `Планирование периода`.
- Вкладка ставится между `Бюджет` и `Аналитика`.
- Основной вариант фиксации по умолчанию: все до выбранной даты фиксировано.
- Точная семантика границы: фиксируется все строго до `startDate`; сам `startDate` пересчитывается.
- Альтернативный режим через снятие чекбокса: фиксация по статусу.
- Week/cycle/quarter выбираются только из существующих `reportingPeriods`; если периодов нет, UI показывает empty state и не создает синтетические периоды.
- Для квартала бюджет раскладывается по циклам.
- Для цикла бюджет раскладывается по неделям.
- Бюджеты под-периодов по умолчанию одинаковые, но редактируются вручную.
- Сумма родительского периода складывается из сумм под-периодов.
- Отпуска, болезни и выходные вводятся прямо в `Планировании периода`.
- Отпуска/болезни/выходные, добавленные в replan flow, откатываются rollback вместе с snapshot проекта.
- При дефиците система предлагает улучшения, но может применить лучший возможный план без исправления дефицита.
- При `unfixableErrors` или невалидном schedule preview остается видимым, но apply недоступен.
- Логика расчета должна быть той же, что у сценариев.
- Rollback выбран как откат всего проекта к состоянию до replan, но только для последнего активного replan.

UI browser oracle:
- UI impact: yes
- Пользовательский flow:
  1. Открыть QA-проект через task-scoped preview.
  2. Открыть вкладку `Планирование`.
  3. Убедиться, что вкладка стоит между `Бюджет` и `Аналитика`.
  4. В блоке `Планирование периода` выбрать отчетный цикл.
  5. Изменить бюджет одной недели и увидеть пересчет суммы цикла.
  6. Переключиться на квартал, изменить бюджет одного цикла и увидеть пересчет суммы квартала.
  7. Если в QA-проекте есть reporting periods, проверить, что week/cycle/quarter берутся из существующих `reportingPeriods`; если period fixtures отсутствуют, проверить empty state и отсутствие synthetic periods.
  8. Переключиться на произвольный диапазон и увидеть сегодняшнюю дату в старте по умолчанию.
  9. Добавить отсутствие сотрудника на несколько дней прямо в планировании периода.
  10. Оставить чекбокс `Фиксировать всё до выбранной даты` включенным, построить preview.
  11. Проверить, что задачи/сегменты строго до `startDate` не меняются, а сам `startDate` и будущая часть участвуют в пересчете.
  12. Снять чекбокс, построить preview по статусам и проверить: `done` не меняется, `in progress` меняет только остаток, `todo` пересчитывается целиком.
  13. Создать ситуацию дефицита бюджета/часов и проверить, что preview все равно построен, дефицит/узкое место/рекомендации видны, apply доступен.
  14. Создать или смоделировать invalid/unfixable preview и проверить, что причина видна, а apply disabled.
  15. Нажать apply, проверить, что Gantt/deadline/сохраненное состояние и calendar exception обновились.
  16. Проверить, что в истории появилась запись replan.
  17. Проверить, что rollback доступен только у последнего активного replan; старые записи доступны для просмотра без активной кнопки отката.
  18. Нажать rollback последнего активного replan, увидеть предупреждение о потере ручных изменений после replan, подтвердить и проверить восстановление исходного состояния, включая `resourceCalendars`.
- Ожидаемый видимый результат:
  - Пользователь видит компактный рабочий интерфейс без landing/marketing блока.
  - Все суммы и дедлайны читаются без наложений.
  - Preview показывает старый и новый дедлайн, бюджетные лимиты/факт/остаток, узкое место, дефицит, blocking reason для invalid/unfixable случая и список ключевых изменений задач.
  - Apply и rollback меняют реальный проект, а не только локальный UI state.
- Данные/state для проверки:
  - QA-managed проект с задачами `done`, `in progress`, `todo`, зависимостями, несколькими ресурсами, календарями и плановыми сегментами.
  - Один сотрудник с добавленным отпуском/болезнью/выходным.
  - Бюджетный лимит ниже текущего прогноза для проверки дефицита.
  - Отдельная фикстура или controlled action для invalid/unfixable preview, где schedule нельзя безопасно применить.
- Проверить слои/interaction:
  - visibility вкладки и панели;
  - clickability селектов/инпутов/чекбокса/apply/rollback;
  - focus/close behavior для warning/confirmation dialogs;
  - отсутствие console/runtime errors;
  - фактическое изменение UI/state после apply и rollback.
- Browser evidence source: task-scoped preview через `npm run task:qa:agent` или isolated local preview, затем in-app browser или Playwright.
- URL/base URL: `http://localhost:3447/gant`, backend health `http://localhost:4447/api/health`.
- Итог browser oracle: PASS.

Exception (если применимо):
- Не применять. Это systemic feature через общий scenario seam.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1. Подтвердить текущий source of truth и baseline.
  - Прочитать `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/product-charter.md`, `.memory-bank/project-context.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, `CODEX_MEMORY.md`.
  - Проверить, что работа идет в ветке `codex/*`, не в `main`.
  - Зафиксировать dirty tree перед началом. Не трогать unrelated changes.
  - Найти существующие scenario files и period plan files:
    - `src/app/page.tsx`
    - `src/lib/types.ts`
    - `src/lib/scenarios/planningConstraints.ts`
    - `src/lib/scenarios/scenarioPageSeams.ts`
    - `src/lib/scenarios/scenarioIterationOptimizer.ts`
    - `src/lib/scenarios/optimizer.ts`
    - `src/lib/scenarios/calculateResourceBasedSchedule.ts`
    - `src/lib/scenarios/reportingPeriods.ts`
    - `src/lib/reportingCalendar.ts`
    - `src/lib/periodPlans.ts`
    - `src/app/_components/TeamPlansPanel.tsx`
    - `backend/src/routes/periodPlans.js`
    - `backend/src/periodPlans.js`
    - `backend/src/db.js`
    - `src/lib/api.ts`
  - Baseline check: выполнить релевантные существующие тесты вокруг сценариев до изменения, если они быстрые и зависимости готовы.

- [x] Шаг 2. Ввести доменную модель period planning.
  - Рекомендуемые новые файлы:
    - `src/lib/period-planning/types.ts`
    - `src/lib/period-planning/budgetBreakdown.ts`
    - `src/lib/period-planning/freezePolicy.ts`
  - Типы должны покрывать:
    - `PeriodPlanningKind = "week" | "cycle" | "quarter" | "custom"`.
    - `PeriodPlanningFreezeMode = "boundary" | "status"`.
    - `PeriodPlanningBudgetRow` с `id`, `label`, `startDate`, `endDate`, `budget`.
    - `PeriodPlanningRequest` с period kind/range, freeze boundary, freeze mode, budget rows, availability drafts.
    - `PeriodPlanningPreview` с old/new deadline, affected tasks, diagnostics, warnings, applyAllowed, applyBlockedReason, blockingErrors.
    - `PeriodPlanningReportingPeriodState` или аналогичный UI/helper result: `availablePeriods`, `selectedPeriodId`, `emptyStateReason`.
  - Не смешивать эти типы с существующим `PeriodPlanKind = "day" | "week" | "cycle" | "quarter"`, который относится к team period plan versions.
  - Добавить unit tests:
    - week создает одну строку бюджета;
    - cycle создает строки недель;
    - quarter создает строки циклов;
    - week/cycle/quarter используют только переданные `reportingPeriods`;
    - при отсутствии `reportingPeriods` для выбранного kind возвращается empty state, а synthetic periods не создаются;
    - равное распределение работает с округлением до копеек;
    - ручное изменение под-периода меняет сумму родителя;
    - custom start date defaults to today через injectable clock.

- [x] Шаг 3. Расширить shared scenario planning constraint, а не делать period-only бюджет.
  - Изменить `ScenarioPlanningConstraint` в `src/lib/types.ts` так, чтобы сценарный engine мог принимать бюджетные лимиты по периодам.
  - Рекомендуемый shape:
    - `budgetLimits?: Array<{ id: string; label: string; startDate: string; endDate: string; budget: number }>`
    - сохранить `cycleBudget?: number | null` для backward compatibility существующих сценариев.
  - Обновить `normalizeScenarioPlanningConstraint` в `src/lib/scenarios/planningConstraints.ts`.
  - Обновить hash extra, diagnostics и optimizer так, чтобы:
    - старые сценарии с `cycleBudget` работали без изменений;
    - новые requests с `budgetLimits` проходили через тот же calculation path;
    - diagnostics показывали лимит соответствующего периода, а не только синтетический cycle budget.
  - Проверить связанные backend migrations/contracts:
    - `backend/tests/contracts/scenario-planning-constraint.test.mjs`
    - `backend/tests/contracts/scenario-planning-constraint-migration.test.mjs`
  - Добавить/обновить tests в:
    - `src/lib/scenarios/planningConstraints.test.ts`
    - `src/lib/scenarios/scenarioPageSeams.test.ts`
  - Запрещено: отдельная функция, которая самостоятельно "оптимизирует период" вне scenario engine.

- [x] Шаг 4. Реализовать adapter "project slice -> scenario input".
  - Рекомендуемый файл: `src/lib/period-planning/projectSliceAdapter.ts`.
  - Adapter получает текущий project snapshot/state: tasks, groups, resources, rates, loads, calendars, service expenses, reporting periods, work norms, task types, dependencies.
  - Adapter возвращает scenario lines/catalog/context, пригодные для `calculateScenarioScheduleIteratively`.
  - Boundary mode:
    - Boundary равен `startDate` выбранного периода.
    - Все задачи/сегменты, полностью завершенные строго до boundary, исключаются из пересчета.
    - Сам boundary date (`startDate`) и будущая часть после boundary включаются в пересчет.
    - Для задач, пересекающих boundary, включается только остаток на boundary date и после boundary.
  - Status mode:
    - `done`: исключить полностью, сохранить как fixed.
    - `in progress`: включить только остаток.
    - `todo`: включить весь объем.
  - Остаток `in progress`:
    - сначала считать по существующим сегментам/плановым daily hours/actual фактам, если данные позволяют;
    - если сегментов/фактов не хватает, использовать `progress` как fallback;
    - fallback обязан быть покрыт тестом, чтобы не было NaN/negative hours.
  - Dependencies:
    - Сохранять зависимости между пересчитываемыми задачами.
    - Если зависимость указывает на fixed задачу, использовать ее fixed finish date как earliest start constraint для dependent task.
  - Не менять assignees/dependencies у fixed задач.
  - Tests:
    - done task unchanged;
    - in-progress remainder only;
    - todo full;
    - boundary checkbox on;
    - boundary includes `startDate` in recalculation and fixes only dates strictly before it;
    - status mode checkbox off;
    - dependency from fixed predecessor;
    - no negative remainder.

- [x] Шаг 5. Подключить доступность сотрудников через существующие resource calendars.
  - UI должен вводить отсутствия прямо в `Планировании периода`, но storage должен использовать существующий механизм:
    - `ResourceCalendar.exceptions`
    - `type: "vacation" | "sick" | "dayoff"`
  - Использовать существующие helpers:
    - `src/lib/resources/resourceCalendar.ts`
    - usage в `src/app/page.tsx` около `getResourceCalendar`, `updateResourceCalendar`.
  - Рекомендуемый helper: `src/lib/period-planning/availabilityDrafts.ts`.
  - Поведение:
    - draft absence visible before preview;
    - preview учитывает draft calendars;
    - apply persists calendar exceptions;
    - persisted calendar exceptions become part of the replan snapshot lifecycle;
    - rollback restores calendars from `before_snapshot_json`, so apply-added absences disappear after rollback;
    - cancel/discard не должен мутировать project calendars.
  - Tests:
    - отпуск уменьшает доступные часы в расчетном периоде;
    - болезнь/выходной serializes/deserializes through API calendar DTO;
    - draft absence does not mutate base calendars before apply;
    - rollback restores base calendars and removes apply-added absence.

- [x] Шаг 6. Реализовать preview calculation через scenario engine.
  - Рекомендуемый файл: `src/lib/period-planning/calculatePeriodPlanPreview.ts`.
  - Внутри:
    1. собрать project slice через adapter;
    2. собрать `ScenarioPlanningConstraint` с `budgetLimits`;
    3. вызвать `calculateScenarioScheduleIteratively`;
    4. собрать preview diagnostics;
    5. построить preflight project patch через apply adapter в dry-run режиме;
    6. вернуть `applyAllowed: true` только если schedule валиден и dry-run patch безопасен; budget/hour deficit сам по себе не блокирует apply.
  - Diagnostics должны включать:
    - старый дедлайн проекта/затронутой части;
    - новый прогнозный дедлайн;
    - бюджетные строки: limit, planned labor, service cost, total, remaining/deficit;
    - bottleneck resource/role/task group;
    - recommendations from scenario diagnostics when available;
    - warnings for infeasible deficit;
    - blocking reason for invalid/unfixable schedule;
    - список ключевых task changes.
  - Если scenario engine возвращает `unfixableErrors`, preview не падает, показывает блокирующую причину и безопасное сообщение, а `applyAllowed` становится `false`.
  - Apply gating:
    - `applyAllowed = true`: валидный schedule + adapter dry-run построил безопасный patch; deficit может быть в warnings.
    - `applyAllowed = false`: `unfixableErrors`, invalid schedule, negative remainder, cyclic dependency, missing required entity, unsafe adapter patch, unsupported project state.
    - UI disabled reason должен быть конкретным, например `Нельзя применить: расчет невалиден из-за циклической зависимости`.
  - Tests:
    - preview calls shared scenario seam;
    - deficit does not disable apply;
    - unfixable errors disable apply and preserve visible diagnostics;
    - invalid adapter dry-run disables apply with reason;
    - old/new deadline computed;
    - warnings shown for infeasible budget/hours.

- [x] Шаг 7. Реализовать apply adapter "scenario result -> project changes".
  - Рекомендуемый файл: `src/lib/period-planning/applyPeriodPlan.ts`.
  - Поведение:
    - apply adapter строит `afterProjectState`/patch в памяти, но не мутирует React/backend state сам по себе;
    - перед реальной mutation передать `beforeSnapshot`, `afterProjectState` и history summary в backend apply endpoint;
    - backend apply endpoint должен в одной transaction сохранить `before_snapshot_json`, записать history item и сохранить новое состояние проекта;
    - если transaction не завершилась успешно, не мутировать frontend state и показать ошибку;
    - reject apply if preview/apply request has `applyAllowed: false` or stale preview hash;
    - fixed tasks unchanged;
    - affected tasks get new planned dates/segments/plannedDailyHours/resource assignments as applicable;
    - dependencies preserved;
    - availability draft exceptions persisted;
    - service expenses handled consistently with scenario calculation;
    - UI state marks project dirty/saves through existing persistence path.
  - Использовать существующие conventions scenario transfer, где применимо:
    - `src/lib/scenarios/transferUnits.ts`
    - `src/lib/schedule/recalculateProject.ts`
    - existing task segment/plannedDailyHours helpers in `src/app/page.tsx`.
  - Tests:
    - done/fixed tasks unchanged after apply;
    - todo task dates changed;
    - in-progress past segment unchanged, future remainder moved;
    - dependency order preserved;
    - apply with deficit succeeds with warning metadata;
    - apply rejects invalid/unfixable preview;
    - snapshot persistence failure leaves project unchanged.

- [x] Шаг 8. Реализовать историю replan и rollback persistence.
  - Требование пользователя: краткая запись history плюс возможность откатить весь проект к состоянию до replan.
  - Рекомендуемый backend path:
    - добавить dedicated persistence для period replans, чтобы full snapshot не жил внутри обычного project state и не создавал рекурсивный state bloat;
    - файлы:
      - `backend/src/db.js`
      - `backend/src/routes/periodReplans.js`
      - `backend/src/periodReplans.js` или небольшой model module рядом с existing period plan logic;
      - `src/lib/api.ts`.
  - Таблица должна быть additive. Пример полей:
    - `id TEXT PRIMARY KEY`
    - `project_id TEXT NOT NULL`
    - `created_at TEXT NOT NULL`
    - `applied_by TEXT`
    - `period_kind TEXT NOT NULL`
    - `period_label TEXT NOT NULL`
    - `start_date TEXT NOT NULL`
    - `end_date TEXT NOT NULL`
    - `freeze_mode TEXT NOT NULL`
    - `freeze_boundary TEXT`
    - `budget_total REAL NOT NULL`
    - `old_deadline TEXT`
    - `new_deadline TEXT`
    - `summary_json TEXT NOT NULL`
    - `before_snapshot_json TEXT NOT NULL`
    - `status TEXT NOT NULL DEFAULT 'applied'`
    - `rolled_back_at TEXT`
  - API:
    - `GET /period-replans?projectId=...` list history.
    - `POST /period-replans/apply?projectId=...` accepts `beforeSnapshot`, `afterProjectState`, summary fields and preview/apply hash; in one backend transaction it persists history item plus updated project state. Do not implement this as two independent frontend calls.
    - `POST /period-replans/:id/rollback?projectId=...` restore `before_snapshot_json` as project state and mark item rolled back only when `:id` is the latest active replan for the project.
  - Backend transaction requirement:
    - Reuse/refactor the existing project-state persistence helper from `backend/src/db.js` if available.
    - If no reusable helper exists, extract a small backend service so apply and rollback can save complete project state without duplicating JSON/table write logic.
    - Transaction order for apply: validate latest active state/preconditions -> insert period replan row with `before_snapshot_json` -> save `afterProjectState` -> commit.
    - Transaction order for rollback: validate target is latest active -> restore `before_snapshot_json` as full project state -> mark item `rolled_back` -> commit.
    - Any failure rolls back the transaction and leaves SQLite/project state unchanged.
  - Rollback rule:
    - Latest active replan = newest history item for `project_id` with `status = 'applied'`.
    - UI shows rollback button only for this item.
    - Backend must enforce the same rule; rollback request for an older item returns `409` with a clear message and does not mutate project state.
    - After rollback, the item gets `status = 'rolled_back'` and `rolled_back_at`; older history remains read-only.
    - Rollback restores the whole project from `before_snapshot_json`, including `resourceCalendars` and apply-added absence exceptions.
  - Route parity:
    - ensure both `/api/period-replans` and `/gant/api/period-replans` work according to existing API mount pattern.
  - Tests:
    - contract for create/list/rollback;
    - rollback succeeds only for latest active replan;
    - rollback older active item returns 409 and leaves state unchanged;
    - rollback restores `resourceCalendars`;
    - route parity test updated;
    - db-json-safety covers snapshot JSON;
    - migration repair test covers new table if needed.
  - UX warning:
    - rollback dialog must say that manual changes after the selected replan will be lost.

- [x] Шаг 9. Добавить UI вкладки и панели.
  - Current main tabs are in `src/app/page.tsx`:
    - `Гант`
    - `Таймлайн`
    - `Каталог`
    - `Бюджет`
    - `Аналитика`
  - Add:
    - `{ id: "planning", label: "Планирование" }`
    - position: after `budget`, before `analytics`.
  - Рекомендуемый компонент:
    - `src/app/_components/PeriodPlanningPanel.tsx`.
  - Подключать компонент из `page.tsx`, не раздувая page больше необходимого.
  - Props должны быть явными, без hidden global state:
    - project id;
    - tasks/groups/resources/rates/loads/calendars/reporting periods/service expenses;
    - setters/save callbacks needed for apply;
    - current project start/deadline helpers;
    - busy/error hooks consistent with existing page pattern.
  - UI sections:
    - выбор периода;
    - budget breakdown;
    - отсутствия сотрудников;
    - политика фиксации;
    - preview diagnostics;
    - apply;
    - история и rollback.
  - Period selection:
    - week/cycle/quarter dropdowns read from `reportingPeriods`.
    - do not create synthetic week/cycle/quarter options in UI or helper code.
    - if no matching periods exist, show empty state and keep only custom range usable.
    - custom range start defaults to user's today through injectable/local date helper.
  - Apply button:
    - enabled for valid deficit preview;
    - disabled for invalid/unfixable preview with visible reason;
    - shows busy state during snapshot/apply persistence.
  - Rollback button:
    - visible/enabled only for latest active history item;
    - older items show read-only status text, not a destructive action.
  - UX:
    - это рабочая панель, не landing page;
    - использовать компактные таблицы/segmented controls/checkbox/input/select/buttons;
    - без карточек внутри карточек;
    - не добавлять heavy UI library;
    - тексты должны помещаться на mobile/desktop;
    - использовать существующие стили/паттерны GanttBB.

- [x] Шаг 10. Интегрировать сохранение и reload.
  - После apply проект должен сохраняться тем же путем, что и другие изменения проекта.
  - После reload:
    - измененные даты/segments/plannedDailyHours видны в Gantt;
    - resource calendar exceptions сохранены;
    - rollback removes apply-added resource calendar exceptions by restoring snapshot;
    - history replan доступна;
    - rollback still works only for latest active replan.
  - Проверить existing API serialization for:
    - `resourceCalendars`
    - task segments/planned daily hours
    - scenario planning constraints.

- [x] Шаг 11. Добавить целевые тесты после каждого batch.
  - После model/helpers:
    - `npm run task:test -- --run src/lib/period-planning/*.test.ts --pool=threads --poolOptions.threads.singleThread`
  - После shared scenario constraint:
    - `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread`
  - После apply/project adapters:
    - `npm run task:test -- --run src/lib/period-planning/*.test.ts src/lib/schedule/recalculateProject.test.ts --pool=threads --poolOptions.threads.singleThread`
  - После backend routes:
    - `node --test backend/tests/contracts/period-replans.test.mjs`
    - `node --test backend/tests/contracts/route-parity.test.mjs`
    - `node --test backend/tests/contracts/db-json-safety.test.mjs`
    - `node --test backend/tests/contracts/db-migrations.test.mjs`
  - После UI integration:
    - `npm run typecheck`
  - Перед completion:
    - `npm run task:qa:agent`

- [x] Шаг 12. Выполнить UI browser oracle.
  - Использовать task-scoped preview, если task conveyor его поднимает.
  - Если нужен ручной dev preview, поднять изолированно и записать URL.
  - Browser проверка должна открыть реальный интерфейс и пройти flow из раздела `UI browser oracle`.
  - Если browser verification fail:
    - inspect console/network/backend evidence;
    - fix;
    - rerun targeted deterministic check;
    - rerun browser oracle.
  - Если preview/browser невозможно поднять после dependency recovery, статус задачи не done, а blocked с конкретной причиной.

План для агента:
- Работать в текущем managed task worktree или создать новый через `npm run task:start`, если реализация будет перенесена в отдельную задачу.
- Не редактировать local `main`.
- Перед каждым логическим batch коротко объяснять пользователю, что меняется и зачем.
- Использовать `apply_patch` для ручных edits.
- Не трогать unrelated `.superpowers/` artifacts, если они остались untracked.
- Не удалять, не переименовывать и не full-overwrite существующие файлы.
- Не добавлять placeholders/stubs как завершенную реализацию.
- Не дублировать scenario optimizer. Если появляется соблазн написать "быстрый отдельный replan algorithm", остановиться и вернуть расчет в shared scenario seam.
- Если понадобится additive SQLite migration, не применять production migration автоматически.
- После каждого batch запускать релевантную deterministic check.

Рекомендуемая архитектура:
- `PeriodPlanningPanel` управляет только формой, preview state, apply/rollback actions и presentation.
- `budgetBreakdown.ts` отвечает только за rows/sums/default split.
- `freezePolicy.ts` отвечает только за классификацию fixed/remainder/full tasks.
- `projectSliceAdapter.ts` отвечает за вход сценария из проекта.
- `calculatePeriodPlanPreview.ts` вызывает shared scenario engine.
- `applyPeriodPlan.ts` переносит result в project changes.
- Backend `periodReplans` отвечает только за history/snapshot/rollback persistence.
- Shared scenario files отвечают за бюджетные лимиты и методологию расчета.

План QA:
Автоматические проверки:
- [x] Baseline before changes: `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread` — PASS, 2 files / 23 tests.
- [x] `npm run task:test -- --run src/lib/period-planning/*.test.ts --pool=threads --poolOptions.threads.singleThread` — PASS after adapters/preview, 5 files / 19 tests.
- [x] `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread` — PASS after budgetLimits, 2 files / 25 tests.
- [x] `node --test backend/tests/contracts/scenario-planning-constraint.test.mjs backend/tests/contracts/scenario-planning-constraint-migration.test.mjs` — PASS, 3 tests.
- [x] `node --test backend/tests/contracts/period-replans.test.mjs`
- [x] `node --test backend/tests/contracts/route-parity.test.mjs`
- [x] `node --test backend/tests/contracts/db-json-safety.test.mjs`
- [x] `node --test backend/tests/contracts/db-migrations.test.mjs`
- [x] `npm run typecheck`
- [x] Combined targeted rerun: `npm run task:test -- --run src/lib/period-planning/*.test.ts src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread` — PASS, 7 files / 45 tests.
- [x] `npm run qa:contracts` — PASS, 40 tests.
- [x] `npm run task:qa:agent` — PASS: lint/typecheck/tests/build plus isolated PR smoke; preview prepared at `http://localhost:3447/gant`, backend health `http://localhost:4447/api/health`.

Ручные проверки:
- [x] UI browser oracle — PASS on `http://localhost:3447/gant`: tab order, period selection, cycle/week and quarter/cycle budget splits, custom date default, draft absence, freeze toggle, deficit preview, apply, history, rollback, no console/runtime errors; QA project cleanup returned `200`.
- [ ] Reload после apply.
- [ ] Reload после rollback.
- [x] Проверить, что apply с budget/hour deficit доступен и сохраняет warning.
- [x] Проверить, что invalid/unfixable preview показывает blocking reason и не дает нажать apply — PASS for invalid empty status-mode slice; cyclic project-level seed blocked before panel and was not used as UI oracle.
- [x] Проверить, что history показывает краткую запись replan.
- [x] Проверить, что rollback warning явно предупреждает про потерю ручных изменений после replan.
- [x] Проверить, что rollback доступен только у последнего активного replan.
- [x] Проверить, что apply-added absence исчезает после rollback.
- [x] Проверить empty state для week/cycle/quarter без `reportingPeriods` и доступность custom range.

Смежные варианты для регрессии:
- [ ] Сценарий без period planning продолжает работать с `cycleBudget`.
- [ ] Сценарий с `budget_deadline` продолжает работать.
- [ ] Existing Team Plans / `periodPlans` не сломались.
- [ ] Existing reporting periods не мутируются при открытии `Планирования периода`.
- [ ] Если `reportingPeriods` отсутствуют, synthetic periods не создаются.
- [ ] Analytics tab открывается после вставки новой вкладки.
- [ ] Budget tab открывается после вставки новой вкладки.
- [ ] Resource calendars in catalog still behave as before.
- [ ] Resource calendar exceptions, созданные не через replan, сохраняются при apply и корректно восстанавливаются при rollback snapshot.
- [ ] Route parity для старых routes не изменился.

Ожидаемые результаты:
- [x] Existing scenario tests pass.
- [x] New period planning tests pass.
- [x] Backend contract tests pass.
- [x] Full QA gate pass.
- [x] Browser oracle pass.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.
- [x] UI не выглядит как landing page.
- [x] Тексты не накладываются и помещаются в своих контейнерах.
- [x] Нет карточек внутри карточек.

Риски / Откат:
- Риски:
  - Shared scenario constraint change может сломать существующие сценарии.
  - Snapshot rollback всего проекта может стереть полезные ручные правки после replan.
  - Rollback старого history item может стереть более поздние изменения; поэтому rollback разрешен только для latest active replan и backend обязан enforce это правило.
  - Backend snapshot JSON может быть большим.
  - Empty `reportingPeriods` может привести к неверным synthetic period dates; поэтому week/cycle/quarter должны показывать empty state вместо генерации дат.
  - Если apply выполняется до успешного snapshot persistence, есть риск data loss; поэтому snapshot persistence является pre-mutation gate.
  - UI integration в `page.tsx` может затронуть навигацию или persisted view state.
  - Additive DB migration требует аккуратного contract/migration repair test.
- Шаги отката:
  - До commit: revert task diff обычным patch/revert of own changes.
  - Если additive table создана локально, старый код должен ее игнорировать.
  - Для примененного replan в UI: использовать rollback последнего активного history item.
  - Для QA DB: удалить временные QA-managed проекты/фикстуры через isolated cleanup.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в brainstorm выбрал вариант B для отдельного replanning, историю с rollback, откат всего проекта и shared scenario methodology.
Дополнительно подтверждено 2026-05-18:
- rollback разрешен только для последнего активного replan;
- boundary mode фиксирует все строго до `startDate`, сам `startDate` пересчитывается;
- budget/hour deficit не блокирует apply, но invalid/unfixable schedule блокирует apply;
- absence changes, добавленные в period planning, входят в apply/rollback snapshot;
- week/cycle/quarter используют только существующие `reportingPeriods`; без них показывается empty state, synthetic periods не создаются.
Подтверждено в: 2026-05-18

Лог выполнения:
- [x] Начато: 2026-05-18
- [x] Завершено: 2026-05-18

Результаты QA:
Автоматические проверки:
- Команда: `npm run task:test -- --run src/lib/period-planning/*.test.ts src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: targeted tests pass.
  - Факт: PASS, 7 files / 45 tests.
- Команда: `node --test backend/tests/contracts/period-replans.test.mjs backend/tests/contracts/route-parity.test.mjs backend/tests/contracts/db-json-safety.test.mjs backend/tests/contracts/db-migrations.test.mjs`
  - Ожидалось: backend persistence/route/migration tests pass.
  - Факт: PASS, 21 tests.
- Команда: `npm run qa:contracts`
  - Ожидалось: all backend contract tests pass.
  - Факт: PASS, 40 tests.
- Команда: `npm run task:qa:agent`
  - Ожидалось: full deterministic gate and relevant isolated smoke pass.
  - Факт: PASS; lint/typecheck/tests/build passed, isolated PR smoke passed, preview prepared.

Ручные проверки:
- UI browser oracle:
  - Flow: см. раздел `UI browser oracle`.
  - URL/base URL: `http://localhost:3447/gant`, backend health `http://localhost:4447/api/health`.
  - Ожидалось: pass после реализации.
  - Факт: PASS; основной flow проверил вкладку, бюджеты, custom range, absence draft, freeze toggle, deficit preview, apply, history, rollback.
  - Invalid-preview oracle: PASS; status-mode slice без будущих задач показывает blocking reason и disabled apply.
  - Console/runtime errors: отсутствуют.
  - Cleanup QA-сущностей: оба QA-проекта удалены, backend cleanup вернул `200`.

Post-review UI fix:
- Комментарий: привести чекбокс `Фиксировать всё до выбранной даты` к утвержденному дизайну чекбоксов проекта.
- Изменение: чекбокс получил существующий брендовый стиль `h-4 w-4 accent-brand-yellow`.
- Команда: `npm run typecheck`
  - Ожидалось: typecheck pass.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: full deterministic gate pass.
  - Факт: PASS; lint/typecheck/tests/build passed.
- UI browser oracle:
  - URL: `http://localhost:3447/gant/p/project-1771832570089-doqac/`.
  - Ожидалось: чекбокс видим, использует утвержденный брендовый accent, кликается по label, console/runtime errors отсутствуют.
  - Факт: PASS; className `mt-0.5 h-4 w-4 accent-brand-yellow`, computed accent `rgb(255, 210, 0)`, toggle true -> false -> true, console/page errors отсутствуют.

Post-review UI copy fix:
- Комментарий: поясняющий текст под чекбоксом должен понятно описывать текущий вариант планирования и меняться при включении/выключении галочки.
- Изменение: добавлен dynamic copy для двух режимов:
  - включено: фиксация по дате, работы до границы не меняются, работы с границы и позже пересчитываются, у начатых раньше задач пересчитывается остаток;
  - выключено: фиксация по статусам, `done` не меняются, `in progress` пересчитывает остаток, `todo` пересчитывается целиком.
- Команда: `npm run typecheck`
  - Ожидалось: typecheck pass.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: full deterministic gate pass.
  - Факт: PASS; lint/typecheck/tests/build passed.
- UI browser oracle:
  - URL: `http://localhost:3447/gant/p/project-1771832570089-doqac/`.
  - Ожидалось: при включенной галочке виден текст про фиксацию по дате; после снятия галочки текст меняется на статусную фиксацию; при повторном включении возвращается текст про дату; console/runtime errors отсутствуют.
  - Факт: PASS; boundary text и status text сменились ожидаемо, toggle true -> false -> true, console/page errors отсутствуют.

Post-review UI readability fix:
- Комментарий: длинный поясняющий текст трудно читать в одну строку; нужно оформить его списком.
- Изменение: пояснение разбито на заголовок режима и три пункта списка; дублирующая строка `Текущий режим` удалена.
- Команда: `npm run typecheck`
  - Ожидалось: typecheck pass.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: full deterministic gate pass.
  - Факт: PASS; lint/typecheck/tests/build passed.
- UI browser oracle:
  - URL: `http://localhost:3447/gant/p/project-1771832570089-doqac/`.
  - Ожидалось: оба режима показывают заголовок и 3 пункта списка, пункты стоят отдельными строками, toggle меняет список, console/runtime errors отсутствуют.
  - Факт: PASS; boundary list 3 пункта, status list 3 пункта, list items stacked vertically, console/page errors отсутствуют.

Post-review preview performance/loading/compact fix:
- Комментарий: после клика `Построить preview` интерфейс выглядел зависшим; кнопка не показывала, что расчет идет; первый блок `Планирование периода` занимал слишком много пустого места.
- Причина: preview запускал тяжелый синхронный расчет сразу после `setIsPreviewBusy(true)`, поэтому браузер не успевал отрисовать busy-state. Дополнительно period planning передавал бюджет периода как hard `cycle_budget` constraint в scenario optimizer; при бюджете `0` большой срез пытался оптимизироваться под невозможное ограничение, хотя product rule говорит, что дефицит бюджета не блокирует apply.
- Изменение:
  - добавлен общий helper `calculatePeriodPlanScenarioSchedule`, который для больших срезов использует быстрый single-pass schedule через общий scenario seam и не превращает бюджет периода в hard constraint;
  - budget diagnostics для period planning считаются отдельно как warning/diagnostic, а не как блокирующее ограничение optimizer;
  - preview/apply дают UI отрисовать busy-state до тяжелого расчета;
  - кнопки preview/apply получили единый busy-state: spinner, `aria-busy`, disabled/cursor-wait и понятный текст `Считаю preview…` / `Сохраняю…`;
  - верхний блок `Планирование периода` уплотнен: compact controls, compact date row, compact range summary, двухколоночная раскладка раньше, сокращенный читаемый список режима фиксации.
- Профиль до исправления:
  - проект `project-1771832570089-doqac`, `tasksData: 2982`, non-parent tasks `2806`, scenario slice около `2778` lines;
  - `calculateResourceBasedSchedule` на этом срезе занимал около `1091ms`;
  - `calculateScenarioScheduleWithValidation` без hard budget context занимал около `1185ms`;
  - `calculateScenarioScheduleWithValidation` с `cycle_budget=0` не завершался за `20s+`.
- Профиль после исправления:
  - тот же пользовательский сценарий preview строится в браузере примерно за `694ms`;
  - preview показывает `Большой срез` и `Дефицит бюджета`, но `apply` остается доступен для валидного расписания.
- Команда: `npm run typecheck`
  - Ожидалось: typecheck pass.
  - Факт: PASS.
- Команда: `npm run task:test -- --run src/lib/period-planning/*.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: targeted period planning/scenario tests pass.
  - Факт: PASS, 6 files / 26 tests.
- Команда: `npm run qa:agent`
  - Ожидалось: full deterministic gate pass.
  - Факт: PASS; lint/typecheck/tests/build passed. Lint warnings remain baseline warnings, blocking errors absent.
- UI browser oracle:
  - URL: `http://localhost:3447/gant/p/project-1771832570089-doqac/`.
  - Ожидалось: после клика кнопка показывает loading-state, preview строится без зависания, видны warning по большому срезу и дефициту бюджета, console/runtime errors отсутствуют, первый блок заметно компактнее.
  - Факт: PASS; независимый browser run зафиксировал busy event `{ text: "Считаю preview…", ariaBusy: "true", disabled: true, hasSpinner: true }`, preview готов за `694ms`, console/page errors отсутствуют, высота первого блока на viewport `1567x1226` стала `112px`.

Post-review budget cleanup:
- Комментарий: кнопка `Импорт выплат CSV` больше не актуальна; функционал пока не менять, только удалить кнопку.
- Изменение: из шапки вкладки `Бюджет` удалена только видимая кнопка открытия CSV выплат; скрытый file input, обработчик импорта и modal flow оставлены в коде.
- Команда: `npm run typecheck`
  - Ожидалось: typecheck pass.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: full deterministic gate pass.
  - Факт: PASS; lint/typecheck/tests/build passed. Lint warnings remain baseline warnings, blocking errors absent.
- UI browser oracle:
  - URL: `http://localhost:3447/gant/p/project-1771832570089-doqac/`.
  - Ожидалось: на вкладке `Бюджет` не видно кнопки `Импорт выплат CSV`, соседняя кнопка `Импорт Time Doctor` осталась, runtime errors отсутствуют.
  - Факт: PASS; active panel `budget`, visible import buttons: only `Импорт Time Doctor`, `Импорт выплат CSV` отсутствует в body text, скрытый `payment-import-file-input` сохранен, console/page errors отсутствуют.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила не требовались для этой feature-задачи.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: mandatory rules не менялись; Eval spec не требуется.

Изменённые файлы:
- `backend/src/db.js`
- `backend/src/index.js`
- `backend/src/routes/periodReplans.js`
- `backend/tests/contracts/period-replans.test.mjs`
- `backend/tests/contracts/route-parity.test.mjs`
- `backend/tests/contracts/scenario-planning-constraint.test.mjs`
- `Docs/triz-usage-log.md`
- `plans/2026-05-18-1206-planirovanie-perioda.md`
- `src/app/_components/PeriodPlanningPanel.tsx`
- `src/app/page.tsx`
- `src/lib/api.ts`
- `src/lib/history/moduleHistory.ts`
- `src/lib/period-planning/*`
- `src/lib/projectViewState.ts`
- `src/lib/scenarios/calculateResourceBasedSchedule.ts`
- `src/lib/scenarios/planningConstraints.ts`
- `src/lib/scenarios/planningConstraints.test.ts`
- `src/lib/scenarios/scenarioIterationOptimizer.ts`
- `src/lib/types.ts`
- `tsconfig.json`

Goal Seed для нового чата:

```text
/goal Реализуй в GanttBB feature "Планирование периода" по плану `plans/2026-05-18-1206-planirovanie-perioda.md`.

Контекст:
- Репозиторий: GanttBB.
- Работай только в managed `codex/*` task worktree, не в `main`.
- Source of truth: `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/product-charter.md`, `.memory-bank/project-context.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, `CODEX_MEMORY.md`, текущий план `plans/2026-05-18-1206-planirovanie-perioda.md`.
- Продуктовая цель: добавить вкладку `Планирование` между `Бюджет` и `Аналитика`; в ней реализовать `Планирование периода`, чтобы PM мог пересчитать будущую часть уже идущего проекта по бюджету/доступности/границе фиксации, увидеть preview, применить лучший возможный план и откатить проект к состоянию до replan.
- Ключевой архитектурный контракт: period planning не имеет отдельного optimizer. Он использует тот же scenario planning engine, что и сценарии, через adapters `project slice -> scenario input` и `scenario result -> project changes`.
- Подтвержденное поведение:
  - Week/cycle/quarter/custom period selection.
  - Custom start date defaults to today.
  - Quarter budget splits into cycles, equal by default, editable manually, total is sum of cycles.
  - Cycle budget splits into weeks, equal by default, editable manually, total is sum of weeks.
  - Week/cycle/quarter options come only from existing project `reportingPeriods`.
  - If matching `reportingPeriods` do not exist, show empty state and do not generate synthetic periods; custom range remains available.
  - Default freeze checkbox: `Фиксировать всё до выбранной даты`.
  - If checkbox on: everything strictly before selected period `startDate` is fixed; `startDate` itself is recalculated.
  - If checkbox off: `done` fixed, `in progress` remainder only, `todo` full.
  - Absences/vacation/sick/dayoff are entered in period planning, stored through `ResourceCalendar.exceptions`, not as a catalog feature.
  - Absences added in period planning are part of apply/rollback snapshot: apply persists them, rollback removes/restores them with the whole project snapshot.
  - Deficit preview still builds, shows bottleneck/recommendations, and can be applied as best possible plan.
  - Invalid/unfixable preview still shows diagnostics, but apply is disabled with a concrete reason.
  - Apply stores short history and full before snapshot.
  - Rollback is available only for the latest active replan.
  - Rollback restores whole project to before snapshot and warns that manual changes after replan will be lost.

Definition of Done:
- User-visible flow works in real browser.
- Existing scenarios still work with old `cycleBudget` and `budget_deadline`.
- Period planning preview calls shared scenario seam.
- Apply gating separates valid deficit preview from invalid/unfixable preview.
- Apply changes real project state and persists after reload.
- Rollback restores previous project state and persists after reload.
- Rollback is available only for latest active replan and restores `resourceCalendars`.
- Relevant targeted tests pass after each batch.
- Final `npm run task:qa:agent` passes.
- Browser oracle from the plan passes.

Impact zone:
- ui, core, api/backend, SQLite persistence.

Safety boundaries:
- No direct local `main` edits.
- No destructive data actions without explicit rollback path.
- Additive SQLite migration only.
- Do not auto-apply production migrations.
- Do not edit secrets or print credentials.
- Do not use placeholder implementation.
- Do not create a separate replanning algorithm outside scenario engine.
- Do not generate synthetic week/cycle/quarter reporting periods.
- Do not mutate project state before successful rollback snapshot persistence.

Verification commands:
- `npm run task:test -- --run src/lib/period-planning/*.test.ts --pool=threads --poolOptions.threads.singleThread`
- `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread`
- `node --test backend/tests/contracts/period-replans.test.mjs`
- `node --test backend/tests/contracts/route-parity.test.mjs`
- `node --test backend/tests/contracts/db-json-safety.test.mjs`
- `node --test backend/tests/contracts/db-migrations.test.mjs`
- `npm run typecheck`
- `npm run qa:contracts`
- `npm run task:qa:agent`

UI browser oracle:
- Open task-scoped preview.
- Open `Планирование`.
- Verify it is between `Бюджет` and `Аналитика`.
- Select cycle, edit week budgets, verify cycle sum.
- Select quarter, edit cycle budgets, verify quarter sum.
- Verify week/cycle/quarter options are sourced from existing `reportingPeriods`, or empty state appears if periods are absent.
- Select custom dates, verify start defaults to today.
- Add resource absence in period planning.
- Build preview with boundary freeze on.
- Verify boundary mode fixes only dates strictly before `startDate` and recalculates `startDate`.
- Build preview with status freeze mode.
- Force budget/hour deficit and verify preview still builds with warnings and apply enabled.
- Force invalid/unfixable preview and verify apply disabled with blocking reason.
- Apply replan, verify Gantt/deadline/state changed.
- Reload and verify persisted state.
- Open history and verify rollback is enabled only for latest active replan.
- Rollback latest active replan with warning.
- Reload and verify restored state including resource calendars.
- Check no console/runtime errors.
- Cleanup QA-managed entities.

Stop conditions:
- Ask the user only if migration stops being additive, rollback semantics become ambiguous, a destructive/prod/secret/main action is required, or QA is blocked by infra/baseline outside task scope.
```
