# TRIZ Usage Log

Журнал срабатываний TRIZ-триггеров и зафиксированных TRIZ-решений.

## 2026-12-29 09:39:34 — TRIZ_APPLIED
- Task ID: 20261228-111754-fb33
- Branch: codex/20261228-111754-fb33-timetracker
- Title: Исправить автосохранение черновиков импорта при временной блокировке базы
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделили ожидание доступа к SQLite и обслуживание запросов. Очередь на личный черновик сохраняет порядок изменений и очистки, повтор допускается только при подтверждённой блокировке без открытой транзакции. После 45 секунд возвращается 503. Проверено на параллельном чтении, обрыве запроса и восстановлении после перезагрузки.
- Details: {"applied_at":"2026-12-29 09:39:34"}

## 2026-12-28 11:50:49 — TRIZ_TRIGGER
- Task ID: 20261228-111754-fb33
- Branch: codex/20261228-111754-fb33-timetracker
- Title: Исправить автосохранение черновиков импорта при временной блокировке базы
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["исправить","автосохранение","черновиков","импорта","временной","блокировке","routes","state","timetrackerrestoreflow","contracts","hoursdraftcontentiontest"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"state"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"state"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"}]}}

## 2026-12-24 20:02:50 — TRIZ_TRIGGER
- Task ID: 20261224-193202-6c16
- Branch: codex/20261224-193202-6c16-timetracker
- Title: Time Tracker: изменение ставки при повторном импорте без изменения часов
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["tracker","ставки","повторном","импорте","часов","202612240924importreview","import","timetrackerreviewprooftest","timetrackerreviewproof","timetrackerrestoreflow"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"повторном"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"часов"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"часов"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"ставки"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"ставки"}]}}

## 2026-12-24 17:10:16 — TRIZ_APPLIED
- Task ID: 20261224-162810-a9df
- Branch: codex/20261224-162810-a9df-timetracker
- Title: Импорт часов — черновики, ставка и точная сверка
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Противоречие между быстрым открытием и точной отменой решено разделением загрузки и правки. Предварительное действие: ставка в карточке учитывается до подтверждения и сохраняется одной операцией с историей, импортом и откатом. Сжатие перед отправкой сохраняет полный черновик без увеличения лимита. Проверка в Chromium с чтением сохраненного результата.
- Details: {"applied_at":"2026-12-24 17:10:16"}

## 2026-12-24 16:33:47 — TRIZ_TRIGGER
- Task ID: 20261224-162810-a9df
- Branch: codex/20261224-162810-a9df-timetracker
- Title: Импорт часов — черновики, ставка и точная сверка
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["импорт","часов","черновики","ставка","точная","сверка","resourceratenormalization","timetrackerreviewproof","contracts","timetrackerreviewprooftest","apihttpmethodfallbacktest","import","hoursreview","timedoctorimportplanner","resourceratedaypolicytest","resourceratedaypolicy","timetrackerrestoreflow"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"точная"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"часов"},{"source":"plans/2026-02-20-2214-plan-mode-only-governance.md","token":"сверка"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"часов"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"}]}}

## 2026-12-24 14:56:12 — TRIZ_TRIGGER
- Task ID: 20261224-135214-b8eb
- Branch: codex/20261224-135214-b8eb-logi-deystviy-prod
- Title: логи действий прод
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["действий","codexmemory","diagnosticsoperator","diagnostics","schemad","schema","store","routes","state","workspaceimport","contracts","diagnosticshttptest","diagnosticscontracttest","diagnosticsperformance","components","budgetreserve","manualmovedialog","metrichelptooltip","periodplanningpanel","planningdataissues","projectaccess","projectslist","savedstatesdialogcontroller","teamplanspanel","weeklyreportpanel","diagnosticstest","gantt","usemanualmove","constraintpolicyflow","diagnosticsflow"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"state"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"schema"}]}}

## 2026-12-24 14:22:02 — TRIZ_TRIGGER
- Task ID: 20261224-135214-b8eb
- Branch: codex/20261224-135214-b8eb-logi-deystviy-prod
- Title: логи действий прод
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["действий","codexmemory","diagnosticsoperator","diagnostics","schemad","schema","store","routes","state","workspaceimport","diagnosticscontracttest","diagnosticsperformance","components","budgetreserve","manualmovedialog","metrichelptooltip","periodplanningpanel","planningdataissues","projectaccess","projectslist","savedstatesdialogcontroller","teamplanspanel","weeklyreportpanel","diagnosticstest","gantt","usemanualmove","diagnosticsflow","actions","report","contracts"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"state"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"schema"}]}}

## 2026-12-24 13:18:19 — TRIZ_APPLIED
- Task ID: 20261224-092348-8bf3
- Branch: codex/20261224-092348-8bf3-timetracker
- Title: План и интерактивный разбор конфликтов импорта Time Tracker и Time Doctor
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Разделили авторство фактических часов и плановые назначения. Сохраняем вклад каждого без удвоения нагрузки. Пробная запись с откатом и повторное чтение проверяют, что сохраняется утверждённый результат.
- Details: {"applied_at":"2026-12-24 13:18:19"}

## 2026-12-24 12:15:45 — TRIZ_TRIGGER
- Task ID: 20261224-092348-8bf3
- Branch: codex/20261224-092348-8bf3-timetracker
- Title: План и интерактивный разбор конфликтов импорта Time Tracker и Time Doctor
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["интерактивный","разбор","конфликтов","импорта","tracker","doctor","routes","state","timetrackerreviewproof","contracts","dbtimetrackerimporttest","timetrackerreviewprooftest","pagebudgetuitest","import","timedoctorimportplanner","timedoctorimportreceiptstest","timedoctorimportreceipts","timedoctorprogressforecast","timetrackerreviewplannertest","prsmokespec","timedoctorbatchflow","timetrackerrestoreflow","202612240924importreview","hoursimportreview","designreview","importreview","importreviewtest","hoursdraft","hoursreview"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"state"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"конфликтов"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"state"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"}]}}

## 2026-12-24 09:34:33 — TRIZ_TRIGGER
- Task ID: 20261224-092348-8bf3
- Branch: codex/20261224-092348-8bf3-timetracker
- Title: План и интерактивный разбор конфликтов импорта Time Tracker и Time Doctor
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["интерактивный","разбор","конфликтов","импорта","tracker","doctor","202612240924importreview","designreview","importreview","importreviewtest"],"matches":[{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"конфликтов"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"конфликтов"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"doctor"},{"source":"plans/2026-03-10-1825-actionable-overload-highlight.md","token":"интерактивный"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"конфликтов"}]}}

## 2026-12-21 10:29:03 — TRIZ_TRIGGER
- Task ID: 20261118-185155-17e2
- Branch: codex/20261118-185155-17e2-timetracker
- Title: Time Tracker: проверка совместимости с общей диагностикой
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["tracker","проверка","совместимости","общей","диагностикой","timetrackerreviewproof","contracts","timetrackerreviewprooftest","import","timedoctorimportplanner","timetrackerreviewplannertest","timetrackerreviewsource","tsconfig"],"matches":[{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"проверка"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проверка"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проверка"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"проверка"},{"source":"plans/2026-02-20-1502-unignore-docs-gitignore.md","token":"проверка"}]}}

## 2026-12-21 10:27:21 — TRIZ_APPLIED
- Task ID: 20261118-185155-17e2
- Branch: codex/20261118-185155-17e2-timetracker
- Title: Time Tracker: проверка совместимости с общей диагностикой
- Status: applied
- Reasons: -
- Summary: Разделение по состоянию данных: принимаем старую сумму округлённых дневных записей при сохранении исходных дней, новые итоги сверяем по точным секундам. Проверено на данных копии MBA RUS, все 113 строк и 133407 секунд сохранены в изолированной базе.
- Details: {"applied_at":"2026-12-21 10:27:21"}

## 2026-12-05 13:09:07 — TRIZ_APPLIED
- Task ID: 20261205-094156-7739
- Branch: codex/20261205-094156-7739-hand-plan
- Title: Сохранение рабочего плана и перенос задач
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Согласованные даты и часы отделены от прогноза по зависимостям. Варианты переноса рассчитываются до записи, выбранное изменение и исход попытки сохраняются атомарно. Проверено на полном экспорте и в двух вкладках.
- Details: {"applied_at":"2026-12-05 13:09:07"}

## 2026-12-05 12:24:24 — TRIZ_TRIGGER
- Task ID: 20261205-094156-7739
- Branch: codex/20261205-094156-7739-hand-plan
- Title: Сохранение рабочего плана и перенос задач
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["сохранение","рабочего","плана","перенос","задач","taskconstraintpolicy","projectaccess","routes","state","contracts","projectaccesstest","taskworkpersistencetest","components","manualmovedialog","calculation","projectcalculation","gantt","manualmovetest","manualmove","taskconstraintviolationtest","taskconstraintviolation","usemanualmove","perfcriticaltest","schedule","calculateschedule","dates","plannedresourceloadsnapshot","recalculateproject","resourceallocation","types"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перенос"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"рабочего"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"задач"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"задач"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"плана"}]}}

## 2026-12-05 11:29:29 — TRIZ_TRIGGER
- Task ID: 20261205-094156-7739
- Branch: codex/20261205-094156-7739-hand-plan
- Title: Сохранение рабочего плана и перенос задач
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["сохранение","рабочего","плана","перенос","задач","taskconstraintpolicy","projectaccess","routes","state","contracts","projectaccesstest","taskworkpersistencetest","components","manualmovedialog","calculation","projectcalculation","gantt","manualmovetest","manualmove","taskconstraintviolationtest","taskconstraintviolation","usemanualmove","perfcriticaltest","schedule","calculateschedule","dates","plannedresourceloadsnapshot","recalculateproject","resourceallocation","types"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перенос"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"рабочего"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"задач"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"задач"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"плана"}]}}

## 2026-12-05 — Сохранение согласованных дат и ручной перенос

- Задача `20261205-094156-7739`, ветка `codex/20261205-094156-7739-hand-plan`.
- Связь с предыдущей работой установлена по плану ручного переноса от 2 декабря. Затронуты Гант, сервер и общий расчёт проекта.
- Одна и та же дата требовалась для двух разных результатов. Для договорённостей она должна сохраняться. Для прогноза она должна меняться при пересчёте зависимостей.
- Применено разделение по назначению. Рабочие полосы и часы берутся из сохранённой расстановки. Расчёт прогноза получает свою проекцию. Их можно сверить в карточке. Для автоматически созданной задачи до выбора рабочего дня сохраняется автоматическое размещение.
- Для переноса использован предварительный расчёт вариантов и одна запись с проверкой версии. Закрытие запоздавшего действия и смена его номера защищены одной транзакцией.
- Исходное расхождение воспроизведено на копии полного файла, после исправления проверены все исполнительские строки, явные условия, 12 сочетаний вида связи и задержки, чтение состояния попытки и повторная загрузка.

## 2026-12-04 10:06:40 — TRIZ_TRIGGER
- Task ID: 20261204-095318-eeaf
- Branch: codex/20261204-095318-eeaf-ostanovka-colima-posle-lokalnoy-sborki
- Title: Остановка Colima после локальной сборки
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["остановка","colima","после","локальной","сборки","skills","ganttlocaldeploy","skill","localbackendartifact","localbackendartifacttest","evalspecs","ganttlocaldeployskill","qaimplementationlog"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"после"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"после"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"после"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"после"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"после"}]}}

## 2026-12-03 15:11:41 — TRIZ_TRIGGER
- Task ID: 20261203-145548-c495
- Branch: codex/20261203-145548-c495-ezhednevnye-rezervnye-kopii
- Title: Ежедневные резервные копии
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["ежедневные","резервные","копии"],"matches":[{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"копии"},{"source":"plans/2026-03-13-1745-workspace-persistence.md","token":"копии"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"копии"},{"source":"plans/2026-04-15-1142-task-bulk-duplicate.md","token":"копии"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"копии"}]}}

## 2026-12-03 15:10:19 — TRIZ_APPLIED
- Task ID: 20261203-145548-c495
- Branch: codex/20261203-145548-c495-ezhednevnye-rezervnye-kopii
- Title: Ежедневные резервные копии
- Status: applied
- Reasons: -
- Summary: Разделили копирование баз и хранение версий на две службы. Ошибка образа видна в собственном журнале и сохраняет попытки ежедневного копирования.
- Details: {"applied_at":"2026-12-03 15:10:19"}

## 2026-12-03 — Повторяющийся сбой ежедневных копий

Для сохранности баз нужны повторы после ошибки архива. Для отсутствующего образа повтор копирования бесполезен. Разделили операции во времени и по службам. Общий таймер проверяет архивы, отдельное задание хранит версии и сообщает о своей ошибке. Проверено тестом реальных команд из unit-файлов.

## 2026-12-02 14:25:33 — TRIZ_TRIGGER
- Task ID: 20261130-111840-8129
- Branch: codex/20261130-111840-8129-hand-plan
- Title: hand plan
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["evalspecs","productfeatureplanning","agents","consolidatedreviewreport","designdraft","202612020952ruchnoyperenoszadach","202612021219realizatsiyaruchnogoperenosainorm","public","designreview","manualschedule","reviews","manualschedulereviewtest","manualschedulereview"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-11-18 18:45:05 — TRIZ_APPLIED
- Task ID: 20261118-144147-14d9
- Branch: codex/20261118-144147-14d9-timetracker
- Title: Подключение Time Tracker через аккаунт GanttBB без локальной установки
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Использован существующий серверный ресурс Time Doctor; сохранены UI и импорт, разделены провайдеры и ошибки доступа, устранена привязка к Mac
- Details: {"applied_at":"2026-11-18 18:45:05"}

## 2026-11-18 — Time Tracker без привязки к Mac

- Situation: исходная замена источника получила отдельную Mac-архитектуру, вследствие чего сохранённый доступ не переносился между компьютерами.
- Task: два персональных серверных подключения тем же ключом; сохранить прежние UI и импорт Time Doctor.
- Trigger: historical_recurrence (планы11.11/16.11), cross_module_conflict (ui/api/core).
- Противоречие: секрет должен оставаться защищённым, а подключение должно работать с любого компьютера.
- Подход: использовать существующий ресурс — encrypted server credentials и session principal TD; разделить провайдеры таблицей/HKDF; переиспользовать общий UI/master вместо нового сценария.
- Action: убрать loopback/native из активного TT frontend, сохранить native IDs/seconds/proof и старый Time Doctor; CAS для старых ошибок, последовательность персональных мутаций, отдельные provider/auth errors, GET-only reconciliation неизвестного результата.
- Result: deterministic+browser gatesPASS; direct API189rows639234seconds, zero-loopback browser. Production ещё требует штатных release/migration gates; не заявлять runtimeготовность по публикации.
- Fallback/долг: старый Keychain/LaunchAgent/Time Doctor сохранены; старые TD гонки вне scope не менялись. Existing dependency audit baseline18high/0critical не ухудшен. Настоящий вход Никиты по просьбе владельца проверит он сам после настройки.

## 2026-11-18 18:40:04 — TRIZ_TRIGGER
- Task ID: 20261118-144147-14d9
- Branch: codex/20261118-144147-14d9-timetracker
- Title: Подключение Time Tracker через аккаунт GanttBB без локальной установки
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["подключение","tracker","через","аккаунт","ganttbb","локальной","установки","components","timeimportconnectdialogtest","timeimportconnectdialog","timetrackerconnectdialogtest","timetrackerconnectdialog","timetrackerconnectiontest","timetrackerconnection","timetrackerrestoreflow","routes","timetracker","timetrackerconnectionservice","timetrackercredentialcrypto","contracts","timetrackerconnectionservicetest","timetrackerconnectionstoretest","timetrackercredentialcryptotest","timetrackerroutestest","202611181438timetrackeraccountconnection"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"через"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"через"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"через"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"через"}]}}

## 2026-11-18 14:10:15 — TRIZ_APPLIED
- Task ID: 20261118-110307-3b56
- Branch: codex/20261118-110307-3b56-diagnostika-oshibok-i-zhurnal-sobytiy-ganttbb
- Title: Диагностика ошибок и журнал событий GanttBB
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Разобран повторяющийся разрыв связи между действием клиента, запросом API и подтверждением записи. Применены общие идентификаторы как посредник, разделение диагностических метаданных и пользовательских данных, обратная связь через подтверждения, пропуски и состояние журнала. Инвариант: неподтвержденная запись не объявляется успешной; диагностика не повторяет бизнес-запросы. Проверены приватность, ограничения объема, нагрузка и реальные браузерные сценарии. Ограничения: журнал и SQLite не атомарны, закрытие вкладки может потерять буфер.
- Details: {"applied_at":"2026-11-18 14:10:15"}

## 2026-11-18 13:15:49 — TRIZ_TRIGGER
- Task ID: 20261118-110307-3b56
- Branch: codex/20261118-110307-3b56-diagnostika-oshibok-i-zhurnal-sobytiy-ganttbb
- Title: Диагностика ошибок и журнал событий GanttBB
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["диагностика","ошибок","журнал","событий","ganttbb","diagnosticsoperator","dockercomposeprod","package","routes","crossworkload","periodplans","periodreplans","planningoptimizationruns","pmplans","projects","scenarios","snapshots","state","timedoctor","workspaceimport","nextconfig","components","authgate","periodplanningpanel","nextconfigtest","prsmokespec","diagnostics","contracts","diagnosticshttptest","diagnosticsstoretest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"журнал"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"журнал"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"диагностика"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"}]}}

## 2026-11-18 — Диагностика GanttBB: применён TRIZ

План: plans/2026-11-18-1110-diagnostika-i-zhurnal-sobytiy.md. Владелец согласовал реализацию и запретил деплой. Managed task: 20261118-110307-3b56; работа одного агента, без публикации/main/production.

Триггеры: historical_recurrence (общее сообщение restore и потеря причины за boolean), cross_module_conflict (клиент/API/БД). Источники: CODEX_MEMORY.md, планы revision-safe-named-state-capture/server-storage-policy/large-project-performance-fixes, Docs/qa-implementation-log.md и Docs/change-ledger.md. STAR и профиль приведены в основном плане до выбора реализации.

Противоречие: подробная история нужна для объяснения сбоя, но повышает риск утечки данных, шум, трафик и задержку. Идеальный результат — восстановить подтверждённую цепочку по небольшим метаданным, не копируя проект.

Применены: посредник — общие request/operation/change IDs; разделение — белый список метаданных, независимое хранение с резервом ошибок, бизнес-данные остаются в SQLite/backup; обратная связь — явные confirmation, unknown, gap и состояние самого журнала.

Системное исправление: общая схема, middleware обоих API-префиксов, безопасное захватывание catch, клиентский буфер и CLI. Инвариант: потерянный ответ и клиентский успех не доказывают отсутствие/наличие commit; диагностика не запускает бизнес-повторы и не меняет результат операции.

Трафик проверяется на настоящих действиях, а не только микрозамером: устранены лишние успешные GET-заголовки, дублирующие autosave-события и повтор метаданных в пакетах. Неточный таймер не должен удваивать интервал отправки — отдельный тест 500 событий с ранними тиками подтверждает отсутствие потерь.

Guards: backend diagnostics HTTP/store contracts, client diagnostics tests, реальный браузерный oracle, API benchmark 3000 задач и standalone network trace 100 правок. Отказ журнала, низкий диск, очередь, чужие файлы, перезапуск процесса и приватность покрыты отдельно. Итог QA фиксируется отдельным QA artifact.

Fallback/долг: между SQLite и внешним файлом нет атомарности, память закрытой вкладки теряется. Эти границы не скрываются и не заменяются обещанием полной истории. Production volume только подготовлен; проверка после смены production-контейнера отложена до отдельного разрешения деплоя.

## 2026-11-18 11:51:15 — TRIZ_TRIGGER
- Task ID: 20261118-110307-3b56
- Branch: codex/20261118-110307-3b56-diagnostika-oshibok-i-zhurnal-sobytiy-ganttbb
- Title: Диагностика ошибок и журнал событий GanttBB
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["диагностика","ошибок","журнал","событий","ganttbb","diagnosticsoperator","dockercomposeprod","package","routes","crossworkload","periodplans","periodreplans","planningoptimizationruns","pmplans","projects","scenarios","snapshots","state","timedoctor","workspaceimport","nextconfig","components","authgate","periodplanningpanel","nextconfigtest","prsmokespec","diagnostics","contracts","diagnosticshttptest","diagnosticsstoretest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"журнал"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"журнал"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"диагностика"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"}]}}

## 2026-11-18 12:34:16 — TRIZ_APPLIED
- Task ID: 20261118-114357-018a
- Branch: codex/20261118-114357-018a-timetracker
- Title: Исправить подключение Time Tracker при многостраничном каталоге
- Status: applied
- Reasons: historical_recurrence
- Summary: Нормализовано время снимка до точности cursor; общий список документированных платформ сохраняет секунды и происхождение при строгой проверке на обеих границах.
- Details: {"applied_at":"2026-11-18 12:34:16"}

## 2026-11-18 — Time Tracker: совместимость API без потери происхождения

- Trigger: historical_recurrence и cross_module_conflict api/core; ранее существовал план полного отдельного импорта Time Tracker и совместимость с finance role API.
- STAR: существующий пользователь не может открыть каталог после роста данных; требуется восстановить чтение каталога и отчёта, сохранив все секунды и исходное происхождение. Живой API доказывает несовпадение точности снимка и документированную платформу timedoctor.
- ИКР: документированные ответы проходят существующий путь, а смешанные снимки, дубли, неизвестные источники и расхождение секунд отклоняются без новых UI/библиотек.
- Противоречие: строгие, но устаревшие текстовые проверки защищают данные и одновременно отвергают корректный API.
- Рассмотрены нормализация к точности API cursor и разделение report provider/segment origin (выбрано); общий список допустимых платформ в существующем API-модуле (выбрано); Date.parse только до миллисекунд, удаление сравнения снимков, отбрасывание или переименование интервалов (отклонено: теряется точность, полнота или происхождение).
- Синтез: shared loadPages сравнивает UTC-время до микросекунд; frozen allowlist переиспользуется API/import, timedoctor сохраняется отдельно от provider=time-tracker. Проверки на 1 микросекунду, обе pagination ветки, exact totals, повторный импорт и unknown origin проходят.
- TRIZ-вклад: применено; разделение по структуре, нормализация представления, использование существующих общих границ. Fallback/долг: нет; публикация и активация подтверждаются отдельно, защита работающего таймера сохраняется.

## 2026-11-18 11:53:10 — TRIZ_TRIGGER
- Task ID: 20261118-114357-018a
- Branch: codex/20261118-114357-018a-timetracker
- Title: Исправить подключение Time Tracker при многостраничном каталоге
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","подключение","tracker","многостраничном","каталоге","timetrackerapi","timetrackerimport","timetrackerapitest","timetrackerimporttest","timetrackerconnectiontest","types"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"types"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"подключение"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"types"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"подключение"}]}}

## 2026-11-18 10:13:16 — TRIZ_APPLIED
- Task ID: 20261118-085511-bf61
- Branch: codex/20261118-085511-bf61-skorost-sayta
- Title: Исправить задержку завершения задачи и ошибку сохранения состояния
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Ограниченные автоматические повторы отделены от одной попытки восстановления по явному действию; исходная ревизия и идентификатор записи сохраняются.
- Details: {"applied_at":"2026-11-18 10:13:16"}

## 2026-11-18 09:48:11 — TRIZ_TRIGGER
- Task ID: 20261118-085511-bf61
- Branch: codex/20261118-085511-bf61-skorost-sayta
- Title: Исправить задержку завершения задачи и ошибку сохранения состояния
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["исправить","задержку","завершения","ошибку","сохранения","состояния","pageautosavetest","projectopenperformancespec"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"ошибку"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"состояния"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"состояния"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"состояния"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"завершения"}]}}

## 2026-11-17 19:30:28 — TRIZ_APPLIED
- Task ID: 20261117-183134-79ea
- Branch: codex/20261117-183134-79ea-skorost-sayta
- Title: Сжатие статики и ускорение отрисовки большого проекта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Подготовка общих индексов и историй один раз на снимок вместо повторных обходов; сжатие публичных файлов без изменения содержимого. Показатели сохранены, локальная задержка после расчёта уменьшена на 52%; ограниченный retry применяется только к тестовой авторизации при ECONNRESET.
- Details: {"applied_at":"2026-11-17 19:30:28"}

## 2026-11-17 19:06:16 — TRIZ_TRIGGER
- Task ID: 20261117-183134-79ea
- Branch: codex/20261117-183134-79ea-skorost-sayta
- Title: Сжатие статики и ускорение отрисовки большого проекта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сжатие","статики","ускорение","отрисовки","большого","проекта","deploy","pagessotpresentationtest","progress","projectprogresstest","projectprogress","202611171834staticcompressionrender","ganttstaticcompressiontest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"статики"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"progress"}]}}

## 2026-11-17 16:19:37 — TRIZ_APPLIED
- Task ID: 20261117-135628-ed56
- Branch: codex/20261117-135628-ed56-skorost-sayta
- Title: скорость сайта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Ускорение без изменения точности: история календарей подготавливается один раз на неизменяемый снимок и переиспользуется обоими проходами распределения; оба прохода сохранены, календарные ответы изолированы, результат совпадает с исходным.
- Details: {"applied_at":"2026-11-17 16:19:37"}

## 2026-11-17 15:21:57 — TRIZ_TRIGGER
- Task ID: 20261117-135628-ed56
- Branch: codex/20261117-135628-ed56-skorost-sayta
- Title: скорость сайта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["скорость","сайта","calculation","projectcalculation","dateutilstest","dateutils","perfcriticaltest","resources","resourcecalendartest","resourcecalendar","schedule","plannedresourceloadsnapshot","plannedresourceloadworkertest","workspacestore","reducer","projectopenperformancespec","202611171422largeprojectperformancefixes","historyheavyprojectfixturetest","historyheavyprojectfixture","reducertest"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"schedule"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"schedule"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"resources"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"schedule"}]}}

## 2026-11-16 17:23:16 — TRIZ_APPLIED
- Task ID: 20261116-145152-02e5
- Branch: codex/20261116-145152-02e5-timetracker
- Title: Возврат привычного импорта с Time Tracker
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделены источник данных и привычные экраны: общий мастер использует адаптер Time Tracker и независимую сверку точных секунд.
- Details: {"applied_at":"2026-11-16 17:23:16"}

## 2026-11-16 15:07:33 — TRIZ_TRIGGER
- Task ID: 20261116-145152-02e5
- Branch: codex/20261116-145152-02e5-timetracker
- Title: Возврат привычного импорта с Time Tracker
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["возврат","привычного","импорта","tracker","output","playwright","timetrackerrestoretaskqa20261116","202611161452timetrackerrestoreimportflow","designreview","timetrackerrestore","timetrackerrestorereviewtest","timetrackerrestorereview"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"playwright"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"playwright"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"playwright"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"playwright"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"}]}}

## 2026-11-11 — Time Tracker: независимый источник и общий безопасный откат

- Триггеры: cross_module_conflict, historical_recurrence. STAR Situation: команда перешла на Time Tracker; нужен точный факт без удаления TimeDoctor. Task: отдельные кнопка/ключ/источник и обратимая запись. Action: строгий API adapter, Keychain helper, reconciliation собственных секунд, независимый серверный proof, общий rollback manifest. Result: живое чтение API и целевые/browser проверки подтвердили точность, повтор, исправление, удаление и откат; итог полного gate фиксируется в native state.
- Противоречие: сменить источник, сохранив прежние данные и доступ, без второго набора финансовых правил. Приём: разделение секретов/источников и объединение проверки/отката. Повтор не меняет секунды; смешанные/необъяснимые ячейки блокируются.
- Repo-RAG: планы `2026-07-23-1633-connect-time-doctor-api.md`, `2026-07-29-1536-time-doctor-personal-api.md`, `2026-08-18-1218-time-doctor-import-truthful-preview-safe-save.md`; текущие code-rules/qa-playbook, CODEX_MEMORY и прежний журнал задачи. Общие API/date/rate/receipt/rollback seams переиспользованы там, где контракты совпадают; CSV для TT не эмулируется.
- Profile: существующие db.js ~321 KB, page.tsx ~1.6 MB. Новое окно загружается динамически и владеет своим состоянием; общие файлы изменены точечно. Reconciliation использует Map/Set; измерение 10 000 ссылок/1000 дат — 103–119 мс. Critical performance gates прошли.
- Системный rollback defect воспроизведён тестом: неявное начало задачи не попадало в manifest assignment-only импорта. Серверные task changes теперь явно включаются в manifest; implicit/explicit/already-started варианты и настоящий UI rollback прошли.
- Изоляция QA: ошибочный одноразовый runner использовал рабочую SQLite. После полного backup и прямого разрешения владельца удалены 8 собственных QA-проектов, 32 защищённые таблицы не изменились. Общий buildQaBackendEnv теперь выбирает QA_E2E_DB_PATH; sentinel/browser guard доказал выбор до UI-записей. Миграция локальной рабочей копии сохранена по решению владельца; main/production не менялись.
- Capture race закрыт синхронным operation guard: поздний reload не может примениться поверх правок после закрытия окна. Задержанный GET и все способы закрытия проверены в браузере.
- Rollback: штатный откат последнего импорта; для QA восстановления сохранена отдельная консистентная SQLite 0600 и exact manifest/result. Новые правила агента не вводились; Codex applicability — PASS, обязательных правил только в .cursorrules нет.

## 2026-11-11T13:10:45.802Z — TRIZ_APPLIED
- Task ID: 20261111-153751-1ff3
- Trigger: cross_module_conflict, historical_recurrence
- Противоречие: новый источник нужен при сохранении прежнего без дублирования расчёта и смешения фактов.
- Приём: разделение источников/секретов и общая проверка импорта.
- Проверка концепции: независимая кнопка и ключ, явное происхождение, блокировка спорных пересечений.
- Результат: план и интерактивный макет; реализация коннектора ждёт согласования.
- Fallback/долг: реальное чтение после добавления ключа; исходный release-код сохранён, QA — process-scoped Node 24.22.2.

## 2026-11-11 15:47:07 — TRIZ_TRIGGER
- Task ID: 20261111-153751-1ff3
- Branch: codex/20261111-153751-1ff3-timetracker
- Title: timetracker
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["timetracker","202611111845timetrackerconnector","designreview","timetrackerconnector","timetrackerconnectorreviewtest","timetrackerconnectorreview"],"matches":[{"source":"plans/2026-11-11-1845-time-tracker-connector.md","token":"timetracker"}]}}

## 2026-11-11 — TRIZ_APPLIED — предупреждение о месте

- Task: 20261110-152133-0651, source approval: owner explicitly approved reviewed popup/current-chat implementation.
- STAR: риск отказа сохранения при полном диске; задача — редкое предупреждение каждому аккаунту; действие — общее измерение/ограничение/диалог; результат — backend59/59, frontend5/5, browser desktop/390 PASS.
- Profile/repo-RAG: db.js316817 bytes, AuthGate11863 bytes до изменений; существующие review и server-storage-policy, готового shared limiter не было. Никаких обходов задач; PK lookup/upsert O(log U), statfs O(1).
- Trigger: cross_module_conflict, historical_recurrence.
- Противоречие: несколько вкладок/устройств должны видеть предупреждение, но пользователь не должен получать частые повторы; запись может завершиться без известного ответа, а другой диалог — открыться во время запроса.
- Концепты: browser counter отвергнут (нет общей квоты); слепой server claim отвергнут (задержка actual show нарушает12ч); выбран SQL CAS с conservative latest-display upper bound и освобождением только known-unshown token.
- Принципы: использовать существующий ресурс SQLite; разделить резервирование и UI показ; обратная связь через fresh GET; предварительная защита 30 секунд.
- Устранено: конкурентные повторы, обход лимита reload/restart, интервал менее12ч из-за задержки, расход known-unshown permit при скрытии/другом окне.
- Новый вред/fallback: неизвестный исход и SQLITE_FULL остаются fail-closed до следующего допустимого окна; без слепого release/retry. Это защита данных и лимита, не разрешение ослаблять их. Серверный журнал ограничен по частоте.
- Проверка: real multi-process CAS/restart/delayed-display contracts, origin/roles/both mounts/project unchanged; browser exact modal/hidden races, unknown outcome read-back, copy/fallback, account switch. Evidence: .agent-optimization/outputs/storage-warning-review/runtime-browser/oracle.log; runtime-contracts.log; runtime-perf.log.

## 2026-11-11 10:25:29 — TRIZ_TRIGGER
- Task ID: 20261110-152133-0651
- Branch: codex/20261110-152133-0651-seyvbag
- Title: сейвбаг
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сейвбаг","202611101921lowdiskuserwarning","designreview","storagewarning","storagewarningreviewtest","storagewarningreview"],"matches":[{"source":"plans/2026-11-10-1921-low-disk-user-warning.md","token":"storagewarning"}]}}

## 2026-11-10 18:53:19 — TRIZ_TRIGGER
- Task ID: 20261110-152133-0651
- Branch: codex/20261110-152133-0651-seyvbag
- Title: сейвбаг
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["сейвбаг","package","deployagent","releaseagent","releasebundle","releasebundletest","releaseproductionadapter","releaseproductionadaptertest","remoteshell","evalspecs","serverstoragepolicy","202611101720serverstoragepolicy","storagepolicyinstall","storagepolicy","storagepolicytest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"package"}]}}

## 2026-11-10 · Копии без переполнения диска

- Противоречие: больше копий повышает сохранность и одновременно расходует место для живых записей. Разделение во времени: создание новой → проверка → удаление третьей; предыдущие не удаляются при ошибке.
- Предварительное действие: verified backup и запас до обновления. Посредник: точный ledger и immutable IDs, без glob/prune пользовательских данных. Обратная связь: hourly hash/free-space/systemd check и journal-only предупреждения.
- Repo-RAG: прежние release rollback и saved-state retention планы. Использован shared native helper с сохранением holds/rollback dependencies; UI saved-state 20/10 не меняется.
- Результат: две проверенные копии по трём профилям, 30,054 ГБ свободно, byte/logical guards и low-space oracle PASS. Codex-primary правило и Eval добавлены; внешние уведомления не включены.

## 2026-11-09 14:41:07 — TRIZ_APPLIED
- Task ID: 20261109-094903-0d65
- Branch: codex/20261109-094903-0d65-filtr
- Title: фильтр
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Заметность фильтра без изменения геометрии кнопки: общий helper применённых условий и один компонент в трёх видах. Разделение по условию: без ограничений — контур, только скрытые завершённые — точка, отбор групп или сотрудников — жёлтая плашка. Черновик не влияет на индикатор; специальный обход учитывает текущий вид. Подтверждено 44 целевыми тестами, 3 браузерными сценариями desktop/390px, qa:perf:critical и qa:agent; источник — plans/2026-11-09-0955-active-filter-indicator.md.
- Details: {"applied_at":"2026-11-09 14:41:07"}

## 2026-11-09 09:58:42 — TRIZ_TRIGGER
- Task ID: 20261109-094903-0d65
- Branch: codex/20261109-094903-0d65-filtr
- Title: фильтр
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["фильтр","202611090955activefilterindicator","designreview","activefilter","activefilterreviewtest","activefilterreview"],"matches":[{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"фильтр"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"фильтр"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"фильтр"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"фильтр"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"фильтр"}]}}

## 2026-11-09 09:56:35 — TRIZ_TRIGGER
- Task ID: 20261109-094903-0d65
- Branch: codex/20261109-094903-0d65-filtr
- Title: фильтр
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["фильтр","202611090955activefilterindicator","designreview","activefilter","activefilterreviewtest","activefilterreview"],"matches":[{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"фильтр"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"фильтр"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"фильтр"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"фильтр"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"фильтр"}]}}

## 2026-11-05 — Полный наблюдатель одного проекта: TRIZ
- Task ID: 20261104-201643-8d88
- Situation: нужно читать все разделы, сохраняя строгий запрет изменений; общий page содержит редакторы, расчёт, загрузку и autosave. Smoke также выявил конфликт расширенной URL-навигации со старой инициализацией владельца.
- Task: отделить чтение от записи без роли full, новых экранов управления и изменений прежних назначений.
- Profile/repo-RAG: page около 33,6k строк; проверены планы Киры/Натальи, QA/change ledger, CODEX_MEMORY, маршруты и реальные fixtures scenario-transfer-parity. Fixture уже задаёт activeTab=scenarios; прежде query не менял его загрузку.
- Contradictions: все сведения нужны, но ни одно чтение не должно создавать сущности или захватывать writer lease; новые ссылки нужны reader, но прежний editor должен инициализироваться как раньше.
- Action: разделение по условиям — точный полный набор шести разделов только view; проверенный allowlist чтений и SQL project/id до обработчика; неизвестное закрыто. Отдельные входы чтения вместо разблокировки редакторов. Новые URL только новому reader, старый контракт владельца сохранён.
- Result: 18 contracts, 32 targeted checks, все шесть экранов на 1440/390, прямые ссылки, роль Киры и owner editor/calculation на 1280/390 PASS; DB/WAL при чтении побайтно совпадают. Полный повтор native QA ещё выполняется отдельно.
- Scope: только текущая codex ветка; production, аккаунт Натальи и прежние пароли не менялись. Публикация/активация не выполнялись.

## 2026-11-05 11:34:17 — TRIZ_TRIGGER
- Task ID: 20261104-201643-8d88
- Branch: codex/20261104-201643-8d88-dostupy
- Title: Просмотр всех данных одного проекта для Натальи Расевич
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["просмотр","данных","одного","проекта","натальи","расевич","projectaccess","routes","planningoptimizationruns","contracts","projectaccesstest","manageprojectaccesstest","components","inlinedatepicker","periodplanningpaneltest","periodplanningpanel","pmplangovernancepaneltest","pmplangovernancepanel","teamplanspanel","weeklyreportpanel","202611042016nataliaprojectreader","public","designreview","projectreaderrecords","projectreader","projectrecordsdialog","projectreaderrecordsreviewtest","projectreaderrecordsreview","projectreaderreviewtest","projectreaderreview"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"одного"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"}]}}

## 2026-11-04 20:08:56 — TRIZ_APPLIED
- Task ID: 20261103-094724-754f
- Branch: codex/20261103-094724-754f-2-stupen
- Title: Сводная критичность уроков
- Status: applied
- Reasons: historical_recurrence
- Summary: Критичность свёрнутых уроков: сведение float/isCritical по конечным потомкам после CPM, отдельно от дат; 35 targeted tests PASS, native calculation preservation and C7 browser PASS.
- Details: Разделение работы и сводного контейнера; использование готовых метрик листьев; даты и процент не меняются. Fallback/долг отсутствуют.

## 2026-11-04 — TRIZ_APPLIED: полная загрузка карты
- Task ID: 20261103-094724-754f
- Противоречие: карта должна показывать все занятые часы, а включение админки в общий task-only map задвоит бюджет и вычитание свободного времени.
- Принцип: разделение по назначению; отдельная сумма представления и общий resolver норм/фактов. Кеш по ресурсу/дате сохраняет скорость.
- Результат: управленческие часы видны, budget/state/scenarios сохранены; 140 ячеек и 812 ресурс-дней сверены, full QA/browser/perf PASS.
- Fallback/долг: без локального обхода и новых задач; прежний знаменатель процентов нестандартной недели вынесен в ignored deferred-work, пятидневка текущего проекта проверена.

## 2026-11-04 10:47:29 — TRIZ_TRIGGER
- Task ID: 20261103-094724-754f
- Branch: codex/20261103-094724-754f-2-stupen
- Title: 2 ступень
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["ступень","resources","resourceloadhourstest","resourceloadhours"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"resources"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"resources"},{"source":"plans/2026-04-15-1142-task-bulk-duplicate.md","token":"resources"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"resources"},{"source":"plans/2026-05-18-1206-planirovanie-perioda.md","token":"resources"}]}}

## 2026-11-04 11:57:53 — TRIZ_TRIGGER
- Task ID: 20261104-101255-430d
- Branch: codex/20261104-101255-430d-dostupy
- Title: доступы
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["доступы","tsconfig","output","playwright","projectaccessbaseline","202611041128kiraprojectviewer","public","designreview","projectaccess","projectaccessreviewtest","projectaccessreview"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"playwright"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"playwright"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"playwright"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"playwright"},{"source":"plans/2026-03-11-1324-critical-path-visual-toggle.md","token":"playwright"}]}}

### T0: анализ доступа и изоляции preview-тестов

- Основание: согласованный план `plans/2026-11-04-1128-kira-project-viewer.md`, раздел «STAR, профиль и TRIZ для текущего этапа».
- Решение: отделить чтение и запись на сервере, видимость вкладки и получение данных; до выбора UI реализована только изолированная review-страница.
- Проверка environment leak: внешний путь auth не должен заменять синтетический fixture. Изоляция через `vi.stubEnv` с восстановлением окружения; профильные тесты 18/18 PASS.
- Статус фичи: основной доступ и production-аккаунт ещё не реализованы; системный TRIZ/finish gate не объявляется закрытым этим промежуточным результатом.

### T1–T3: серверная граница и отдельное представление наблюдателя

- Основание реализации: exact generated prompt владельца из `/gant/design-review/project-access/` и согласованный продуктовый план.
- Разрешение противоречия: чтение назначенного проекта выдаёт только зависимости разрешённых представлений; общая проверка API отделяет это чтение от записи и запрещённых операций. Названия закрытых разделов видны без права получить их содержимое. Параметры просмотра наблюдателя сохраняются локально с ключом аккаунта и проекта.
- Смена полномочий проверяется сервером для текущего аккаунта; клиентский ключ аккаунт+права отделяет очереди, кэши и состояние. Это предотвращает обход через старую вкладку и повтор старой очереди после повышения прав.
- Доказательства: оба API-префикса, смешанные запрещённые поля, неизменность состояния наблюдателя, task round-trip с сохранением скрытого provenance, same-cookie view→edit→view и owner→viewer с закрытым проектом. Профильные access contracts 12/12 PASS, общие API contracts 320 PASS/1 SKIP. Browser evidence и проверка исходного JTBD/AC — в основном плане.
- Production не менялся. Запись фиксирует выбранное и проверенное локальное решение; native finish/TRIZ state не редактировался вручную, общий smoke и публикационные gates остаются отдельными.

### Продолжение: сверка двух smoke с актуальными правилами

- Разрешение: прямой запрос владельца исправить два сбоя и получить зелёные проверки без деплоя.
- STAR/repo-RAG: оба прежних сбоя воспроизведены. План `2026-11-02-1900-workload-white.md` подтверждает белый диапазон; `architecture-map.md` и commit `fcefd098` подтверждают запрет выбора разных сумм по effectiveDate. Менять продукт обратно под устаревший тест нельзя.
- TRIZ: противоречие теста и продукта разрешено разделением допустимого схлопывания равных дублей и отказа при разных суммах. Positive fixture проверяет одинаковые 15; 25 профильных contracts сохраняют строгий отказ, а легенда проверяется также по computed CSS.
- Область исправления — 3 добавленные/2 заменённые строки smoke, без правок приложения и БД; исходные изменения доступа сохранены. Targeted browser и qa:agent PASS; общий последовательный smoke фиксируется в основном плане после завершения. Native pipeline state вручную не редактируется.

### Дополнительный perf-blocker общего smoke

- Общий runner выявил устойчивое небольшое превышение ready budget: 952.1/943.3 ms против 934 ms; остальные метрики были в пределах. Read-only complexity-разбор локализовал избыточную работу в новых компонентах доступа.
- Противоречие: ограничения нужны назначенным аккаунтам, но их hook/route работа выполнялась и при полном доступе. Разделение по условию применимости: состояние замка создаётся только для закрытого control, RouteGate выполняется только для ограниченного аккаунта; общий Provider, ключ аккаунт+права и серверная проверка сохранены.
- Лишние state/useId allocations раньше росли O(V) с числом видимых controls; для разрешённых controls теперь их 0. Общая отрисовка строк остаётся O(V), алгоритм расчёта не менялся.
- Проверка: isolated benchmark PASS, median ready 662.4 ms, max long task 80 ms, пороги не менялись. Реальный viewer/full owner/scoped editor browser oracle и owner→viewer PASS, API contracts дополнили full→view по прежней cookie на обоих mount. После восстановления исходного QA business state закрывающий qa:agent PASS (2614), общий contracts PASS (320/1 SKIP). Полный smoke финальной версии выполняется отдельно без параллельной браузерной нагрузки.
- Итог финальной версии: весь smoke runner exit 0, 52 PASS/7 SKIP/0 FAIL; большой проект median ready 639.5 ms, max long task 79 ms при прежних budget 934/100 ms. QA-данные очищены с read-back, исходные изменения доступа сохранены. Сон Mac во время прежнего прогона устранён временным `caffeinate -is` на время QA-команды, системные настройки не менялись. Публикации и деплоя не было.

## 2026-11-04 18:37:24 — TRIZ_APPLIED
- Task ID: 20261104-101255-430d
- Branch: codex/20261104-101255-430d-dostupy
- Title: доступы
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделены серверные права чтения и записи в пределах проекта и разделов; неизвестные права закрыты. Локальные настройки просмотра отделены от общего плана; смена аккаунта и политики сбрасывает очереди. Общие компоненты не создают лишние hooks для полного доступа. Smoke сверены с утвержденными правилами белого диапазона нагрузки и запрета разных ставок на одну дату; защита и performance budgets сохранены.
- Details: {"applied_at":"2026-11-04 18:37:24"}

## 2026-11-04 13:52:09 — TRIZ_APPLIED
- Task ID: 20261104-131805-634d
- Branch: codex/20261104-131805-634d-publikatsiya
- Title: Исправить три браузерные проверки перед очисткой
- Status: applied
- Reasons: historical_recurrence
- Summary: Разделение по условиям: конфликтующие ставки отклоняются без записи, одинаковые дубли нормализуются. Проверки надписи и белого фона приведены к утверждённому UI; обратная связь и ограниченное ожидание актуального DOM устранили race при resize без изменения продукта и обхода проверок.
- Details: {"applied_at":"2026-11-04 13:52:09"}

## Исправление трёх браузерных проверок перед очисткой

- Источник разрешения: прямое сообщение владельца «Разберись с этими тремя сбоями и исправь их, сохранив согласованное поведение интерфейса. После проверок опубликуй исправления и повтори очистку рабочей папки».
- Charter: безопасное планирование, понятная загрузка и сохранность проекта. Новое продуктовое поведение не вводится.
- STAR — Situation: опубликованная задача не получала допуск к очистке из-за трёх устаревших browser-oracle ожиданий. Task: восстановить проверки без отката согласованного UI. Action: актуализировать надпись и белый цвет; проверить отказ конфликтующим ставкам и объединение одинаковых дублей; синхронизировать чтение DOM после смены ширины. Result: записывается отдельной QA-записью после завершения общего прогона.
- Profile: единственный изменяемый tracked файл — tests/e2e/pr-smoke.spec.ts (5316 строк после правки). Продуктовый код, API, данные, зависимости и правила агента не изменяются. Временный tsconfig восстанавливает изолированный runner.
- Repo-RAG: plans/2026-11-02-1900-workload-white.md подтверждает согласованный белый фон; CODEX_MEMORY.md и backend/tests/contracts/resource-rate-normalization.test.mjs подтверждают отказ разным ставкам одного дня и объединение одинаковых. Historical recurrence подтверждён.
- Топология: single/sequential. Делегирование не запрошено; все изменения в одном тестовом файле и общем browser runner. Публикация и очистка выполняются последовательно штатными командами.
- Класс дефекта: ожидания и входные примеры теста разошлись с действующим контрактом; однократное чтение DOM не переживало responsive rerender.
- Инвариант: тест подтверждает согласованное поведение и сохранность данных; неверный файл ставок не выбирает произвольное значение и не изменяет состояние или projectRevision.
- TRIZ-вклад: применено. Противоречие — получить рабочие строгие проверки, сохранив изменившийся согласованный интерфейс. Разделение по условиям: разные ставки отклоняются, одинаковые нормализуются. Обратная связь: точный ответ preflight, read-back состояния, фактический CSS-цвет и видимость элемента после resize.
- Ограниченный повтор применяется только к чтению и прокрутке актуального DOM, с сохранённой проверкой нахождения текста в viewport; пользовательские записи и Apply не повторяются.
- В консоли допускается только предварительно проверенный единичный HTTP 400 точного preflight URL; все остальные ошибки остаются блокирующими.
- Fallback/долг: обходов и нового долга нет; при любом провале публикация и очистка останавливаются.
- Eval applicability: новые правила, рекомендации и поведение агента не меняются; новый Eval spec не требуется. Codex applicability: обязательные правила не добавлялись в compatibility-only источники.

## 2026-11-04 13:39:02 — TRIZ_TRIGGER
- Task ID: 20261104-131805-634d
- Branch: codex/20261104-131805-634d-publikatsiya
- Title: Исправить три браузерные проверки перед очисткой
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","браузерные","проверки","перед","очисткой","prsmokespec"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проверки"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"проверки"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проверки"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"проверки"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проверки"}]}}

## 2026-11-04 11:54:55 — TRIZ_APPLIED
- Task ID: 20261102-143303-18a7
- Branch: codex/20261102-143303-18a7-publikatsiya
- Title: публикация
- Status: applied
- Reasons: historical_recurrence
- Summary: Разделены доказательства проверок, служебные записи и подтверждение публикации. Повторная отправка использует проверку только при полном совпадении входных данных; итоговая сборка проверяется для точного отправляемого коммита.
- Details: {"applied_at":"2026-11-04 11:54:55"}

## 2026-11-04 — TRIZ contribution: публикация без лишних повторов

- Источник: повторяемый класс из прежнего аудита конвейера и новых regression fixtures.
- Противоречие: сокращение повторов не должно ухудшить доказательство проверенного результата.
- Метод: разделение по условиям и времени; проверяемые входы, служебные записи и Git-публикация имеют отдельные доказательства.
- Решение: строгий input-bound PASS, полный QA нового final SHA, direct operational artifacts; используются existing helper/lock/history, отдельная оркестрация не вводится.
- Fallback: private/unknown environment не даёт reusable PASS; non-secret execution proof проверяется до/после полного QA. Предшествующая terminal publication history не переименовывается в новую проверку.
- Статус работы: локальная реализация и deterministic QA завершены; native publication/activation/cleanup не выполнялись.

## 2026-11-04 11:15:20 — TRIZ_TRIGGER
- Task ID: 20261102-143303-18a7
- Branch: codex/20261102-143303-18a7-publikatsiya
- Title: публикация
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["публикация","coderules","evalspecs","postcommitconveyorresidue","projectcontext","qaplaybook","agents","dependencypreflight","dependencypreflighttest","triztrigger","triztriggertest","worktreefinishcore","worktreefinishcoretest","worktreemergemain","worktreeoperationaldocs","worktreeoperationaldocstest","worktreeqaagent","worktreeqaagenttest","publicationqareuse","worktreepublicationcheckpointintegrationtest","worktreeqacheckpoint","worktreeqacheckpointtest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-11-04 — task 20261104-101928-8df9

- Event: TRIZ_TRIGGER / TRIZ_APPLIED
- Status: applied
- Reasons: historical_recurrence; SSH path drift previously recorded in Docs/qa-implementation-log.md:11244 and :13916.
- Contradiction: automatic fallback improves relocation tolerance but can restore a retired identity.
- Principles: separation by condition (default vs explicit override), taking out the key location from the repository/worktree layout, reuse of the existing shared resolver.
- Result: stable homedir-based Ed25519 default without automatic RSA fallback; default/override/no-fallback regressions and live read-only SSH oracle verify the seam.
- Fallback/debt: explicit DEPLOY_SSH_KEY remains available; old worktrees and credential archive are handled separately with exact-path evidence.

## 2026-11-04 10:41:19 — TRIZ_TRIGGER
- Task ID: 20261104-101928-8df9
- Branch: codex/20261104-101928-8df9-zakrepit-ed25519-dlya-deploya-i-obnovit-navyk
- Title: Закрепить Ed25519 для деплоя и обновить навык
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["закрепить","ed25519","деплоя","обновить","навык","skills","ganttlocaldeploy","skill","references","failureplaybook","evalspecs","ganttlocaldeployskill","projectcontext","qaplaybook","codexmemory","deploy","qaimplementationlog","trizusagelog","deployagent","deployagenttest","202611041019deployed25519default"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"обновить"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"обновить"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"обновить"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"обновить"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"обновить"}]}}

## 2026-11-03 16:19:25 — TRIZ_APPLIED
- Task ID: 20261102-140949-fc3c
- Branch: codex/20261102-140949-fc3c-dobavlenie-sotrudnika
- Title: добавление сотрудника
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Разделены явное назначение и снимок: единая операция сотрудник/день заменяет прежнюю ставку, сохраняя остальные даты, ревизии и точный import rollback. Неоднозначная старая история требует явного выбора с offline backup. Редактор и история проверены в браузере. Повторный QA blocker локализован в Node 24.12.0: неизменённые 23 release-bundle tests PASS под локальным Node 24.22.2; применено process-scoped восстановление runtime без изменения release кода.
- Details: {"applied_at":"2026-11-03 16:19:25"}

## 2026-11-02 17:08:16 — TRIZ_APPLIED
- Task ID: 20261102-140949-fc3c
- Branch: codex/20261102-140949-fc3c-dobavlenie-sotrudnika
- Title: добавление сотрудника
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены разделение явного назначения и снимка и единая операция сотрудник/день. Новая ставка заменяет целевой день; остальные даты, проверка ревизий и импортный rollback сохраняются. Старые неоднозначные суммы требуют явного выбора и offline backup. Редактор, история, импорт, API и browser guards проверены.
- Details: {"applied_at":"2026-11-02 17:08:16"}

## 2026-11-02 17:09:27 — TRIZ_TRIGGER
- Task ID: 20261102-140949-fc3c
- Branch: codex/20261102-140949-fc3c-dobavlenie-sotrudnika
- Title: добавление сотрудника
- Status: applied
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from qa chunk attempt #4
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["добавление","сотрудника","architecturemap","productcharter","trizusagelog","resourceratenormalization","contracts","dbprojectimportrollbacktest","dbresourceratedaypolicytest","resourceratenormalizationtest","staterestoreroutetest","pagebudgetuitest","import","paymentimportplannertest","paymentimportplanner","resourceratedaypolicytest","resourceratedaypolicy","scenarios","catalogsync","prsmokespec","teamrateupdateflow","repairresourceratesnapshot","repairresourceratesnapshottest","catalogsyncratetest","teamaddresourceflow"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"сотрудника"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-11-02 — TRIZ-анализ системной записи ставок, task 20261102-140949-fc3c

- Historical recurrence подтверждён plans/2026-08-18-1218-time-doctor-import-truthful-preview-safe-save.md и plans/2026-10-21-1500-team-rate-update.md: прежнее исправление сняло запрет только с редактора, оставив историю и API с другой семантикой.
- STAR: дубли одного дня блокировали проект; требуется единое назначение/расчёт; внедрён общий helper и effective patch до записи/rollback; editor/history/import/API/day-boundary/reload guards PASS.
- Противоречие: запрещать неоднозначные снимки и одновременно разрешать замену явным назначением. ИКР: старые нецелевые даты сохраняются, явная новая ставка сама делает целевой день уникальным.
- Рассмотрены разделение по условию (операция/снимок), посредник (новый диалог), использование существующего ресурса (единый backend/TS helper). Выбраны разделение и общая точка; UI не расширялся.
- Profile: монолиты page.tsx/db.js не рефакторились; Map helper и CSV batch O(n+k), без N+1; perf guard PASS. Recovery offline, с точной копией и без изменения БД. Три независимых review и регрессионные защиты закрывают найденные края.
- Анализ завершён; lifecycle TRIZ_APPLIED остаётся для канонического finish --triz-summary после зелёного QA. Сейчас общий QA блокируется двумя независимыми release rollback tests; commit/publish не выполнялись.

## 2026-11-02 — Разбор добавления сотрудника, task 20261102-140949-fc3c

- Trigger: cross_module_conflict, historical_recurrence; общий page.tsx классифицируется как core/ui, совпадения по общим словам не доказывают повтор этого дефекта.
- STAR: сотрудник создавался вне видимой области без редактора; требуются немедленные правки при прежнем автосохранении; раскрыт существующий редактор и дан одноразовый фокус; desktop/390px и API/UI reload PASS.
- Противоречие/ИКР: сделать создание заметным без дополнительной формы и нового жизненного цикла сохранения. Уже имеющийся редактор должен появляться сам.
- Concepts: посредник (новый диалог), использование имеющегося ресурса (редактор строки), разделение во времени (одноразовый фокус). Выбраны два последних: pending ref очищается до focus; дальнейший ввод не перехватывается.
- Result: app diff 18 строк, dependencies 0, browser PASS. Общий QA BLOCKED на двух baseline rollback-тестах вне утверждённого scope. Анализ завершён; lifecycle TRIZ_APPLIED оставлен для канонического finish --triz-summary после устранения блокера.

## 2026-11-02 14:32:13 — TRIZ_TRIGGER
- Task ID: 20261102-140949-fc3c
- Branch: codex/20261102-140949-fc3c-dobavlenie-sotrudnika
- Title: добавление сотрудника
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["добавление","сотрудника","prsmokespec","teamaddresourceflow"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"сотрудника"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"добавление"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"добавление"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"добавление"},{"source":"plans/2026-03-10-1840-task-segments-shared-base.md","token":"добавление"}]}}

## 2026-11-02 15:15:52 — TRIZ_TRIGGER
- Task ID: 20261102-150907-2dd6
- Branch: codex/20261102-150907-2dd6-tsvet
- Title: цвет
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2}}
- Scope note: preview-only UI review; application implementation is pending owner review. QA stopped on unchanged release-bundle tests.

## 2026-11-02 17:08:02 — TRIZ_TRIGGER
- Task ID: 20261102-150907-2dd6
- Branch: codex/20261102-150907-2dd6-tsvet
- Title: цвет
- Status: required
- Reasons: qa_repeat_stage, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #2
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["trizusagelog","202611021900workloadwhite","designreview","workloadwhite","workloadwhitereviewtest","workloadwhitereview"],"matches":[{"source":"plans/2026-11-02-1900-workload-white.md","token":"workloadwhite"}]}}

## 2026-11-02 17:12:54 — TRIZ_APPLIED
- Task ID: 20261102-150907-2dd6
- Branch: codex/20261102-150907-2dd6-tsvet
- Title: цвет
- Status: applied
- Reasons: cross_module_conflict, qa_repeat_stage, historical_recurrence
- Summary: Historical Node 24.12 symlink cleanup failure resolved by process-scoped Node 24.22.2; release-bundle 23/23 PASS without source patches or test exceptions. Preserve system runtime and run canonical QA/publication.
- Details: {"applied_at":"2026-11-02 17:12:54"}

## 2026-11-02 13:15:04 — TRIZ_TRIGGER
- Task ID: 20261102-104122-7233
- Branch: codex/20261102-104122-7233-avtoplan3
- Title: Критический путь с очередью исполнителя
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["критический","очередью","исполнителя","evalspecs","workspacecycles","coveragecritical","workspacecyclestest","components","periodplanningpaneltest","periodplanningpanel","schedule","calculateschedule","recalculateproject","202611021045resourcecriticalpath","202611021310periodapply413","apiperiodreplantransporttest","periodplanning","applytransportintegrationtest","resourcecriticalpathtest","resourcecriticalpath","periodapplytransportspec"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"schedule"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"schedule"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"schedule"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"schedule"}]}}

## 2026-11-02 — Критический путь и очередь исполнителя
- Task ID: 20261102-104122-7233
- Trigger: cross_module_conflict.
- Противоречие: учитывать ресурсную очередь, не записывая её в ручные технологические зависимости.
- Решение: отдельный обратный расчёт допустимого размещения по существующему плану часов; исходный план неизменяем.
- Альтернативы: искусственные FS-связи и критичность всех работ одного ресурса отвергнуты.
- Проверка: 13 resource-critical-path тестов; Demo 2 -> 7 критических работ при неизменённых данных; 3000 задач за ~34 ms дополнительного расчёта.

## 2026-11-02 14:17:25 — TRIZ_APPLIED
- Task ID: 20261102-135106-75d9
- Branch: codex/20261102-135106-75d9-test
- Title: Закрыть оставшиеся 19 moderate уязвимостей без деплоя production
- Status: applied
- Reasons: -
- Summary: Разделены безопасность и совместимость: patched minimatch 11.0.1 исполняет matching, тонкий callable facade обслуживает шесть проверенных legacy потребителей, modern parser использует upstream API. Graph guard блокирует любые новые dependency/optional/peer consumers до compatibility review. Vitest и coverage/mocker обновлены до 4.1.12. Clean install и root/backend audit 0, compatibility guards и Nightly PASS. Production исключён.
- Details: {"applied_at":"2026-11-02 14:17:25"}

## 2026-11-02 14:18:49 — TRIZ_TRIGGER
- Task ID: 20261102-135106-75d9
- Branch: codex/20261102-135106-75d9-test
- Title: Закрыть оставшиеся 19 moderate уязвимостей без деплоя production
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["закрыть","оставшиеся","moderate","уязвимостей","деплоя","production","trizusagelog","packagelock","package","securitydependencyruntimetest","202611021351moderatesecurity","minimatchcompattest","vendor","minimatchcompat"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"production"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"}]}}

## 2026-11-02 14:09:37 — TRIZ_APPLIED
- Task ID: 20261102-131441-f530
- Branch: codex/20261102-131441-f530-tsvet-knopok
- Title: цвет кнопок
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Цвет перегрузки отделён от общего мягкого красного ошибок; общий workload-overload синхронизирует легенду и ячейки. Конфликт двух локальных копий устранён отдельными портами без остановки чужих процессов. QA и browser oracle описаны в plans/2026-11-02-1730-workload-scarlet.md.
- Details: {"applied_at":"2026-11-02 14:09:37"}

## 2026-11-02 13:22:41 — TRIZ_TRIGGER
- Task ID: 20261102-131441-f530
- Branch: codex/20261102-131441-f530-tsvet-knopok
- Title: цвет кнопок
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["кнопок","202611021730workloadscarlet","designreview","workloadscarlet","workloadscarletreviewtest","workloadscarletreview"],"matches":[{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"кнопок"},{"source":"plans/2026-03-13-1745-workspace-persistence.md","token":"кнопок"},{"source":"plans/2026-07-29-1604-budget-import-actual-history.md","token":"кнопок"},{"source":"plans/2026-08-24-1113-edinyy-adaptivnyy-optimizator-planirovaniya.md","token":"кнопок"},{"source":"plans/2026-08-26-1403-planning-optimization-cards-implementation.md","token":"кнопок"}]}}

## 2026-11-02 13:09:39 — TRIZ_TRIGGER
- Task ID: 20261102-124539-de46
- Branch: codex/20261102-124539-de46-test
- Title: Исправить уязвимость body-parser без деплоя production
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["исправить","уязвимость","parser","деплоя","production","packagelock","package","contracts","compressedrequestsafetytest","202611021545bodyparsersecurity","securitydependencyruntimetest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"production"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"}]}}

## 2026-11-02 13:30:06 — TRIZ_APPLIED
- Task ID: 20261102-124539-de46
- Branch: codex/20261102-124539-de46-test
- Title: Исправить уязвимость body-parser без деплоя production
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применено разделение безопасности и совместимости: body-parser обновлён в Express 4 без смены основного API; Next.js, Vite и Zod обновлены минимально, лишние зависимости исключены. Изолированный тест воспроизвёл падение до исправления и подтвердил доступность после. Guard сверяет фактические версии с lockfile. Полный QA, браузерные сценарии и Nightly PASS; production исключён.
- Details: {"applied_at":"2026-11-02 13:30:06"}

## 2026-11-02 12:28:02 — TRIZ_APPLIED
- Task ID: 20261102-112533-553f
- Branch: codex/20261102-112533-553f-test
- Title: тест
- Status: applied
- Reasons: -
- Summary: Для безопасного быстрого preview повторно использован единый загрузчик приватной авторизации; переиспользование разрешено только при совпадении конфигурации, проверке 401 и доказанной принадлежности процесса.
- Details: {"applied_at":"2026-11-02 12:28:02"}

## 2026-11-02 12:29:15 — TRIZ_TRIGGER
- Task ID: 20261102-112533-553f
- Branch: codex/20261102-112533-553f-test
- Title: тест
- Status: applied
- Reasons: cross_module_conflict, qa_repeat_stage, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #2
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["qaplaybook","trizusagelog","readme","localfullruntime","worktreepreviewutils","worktreepreviewutilstest","pagebudgetuitest","designpolishspec","prsmokespec","evalspecs","authenticatedtaskpreview","202611021445authenticatedpreview"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"readme"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"readme"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"readme"},{"source":"plans/2026-05-19-1217-optimalnaya-metodika-stsenariev.md","token":"readme"},{"source":"plans/2026-07-17-1255-share-starter-rules.md","token":"readme"}]}}

## 2026-11-02 11:27:47 — TRIZ_TRIGGER
- Task ID: 20261102-112048-4f9c
- Branch: codex/20261102-112048-4f9c-bag-importa
- Title: баг импорта
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["импорта"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорта"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорта"},{"source":"plans/2026-04-23-1032-import-vyplat-csv.md","token":"импорта"}]}}

## 2026-10-15 12:05:18 — TRIZ_TRIGGER
- Task ID: 20261015-113853-85f4
- Branch: codex/20261015-113853-85f4-plan
- Title: Объяснение влияния бюджета и доступности в расчёте периода
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["объяснение","влияния","бюджета","доступности","расчёте","периода","components","periodcandidatedetailstest","periodcandidatedetails","periodplanningpanel","periodplanningpreviewdialog","periodplanning","candidatenarrativetest","candidatenarrative","prsmokespec","202610151138periodconstraintnarrative","constraintnarrativetest","constraintnarrative"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"расчёте"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"расчёте"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"расчёте"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"объяснение"}]}}

## 2026-10-15 12:28:23 — TRIZ_TRIGGER
- Task ID: 20261015-113853-85f4
- Branch: codex/20261015-113853-85f4-plan
- Title: Объяснение влияния бюджета и доступности в расчёте периода
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["объяснение","влияния","бюджета","доступности","расчёте","периода","trizusagelog","components","periodcandidatedetailstest","periodcandidatedetails","periodplanningpanel","periodplanningpreviewdialog","periodplanning","candidatenarrativetest","candidatenarrative","prsmokespec","tsconfig","202610151138periodconstraintnarrative","constraintnarrativetest","constraintnarrative"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"расчёте"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"расчёте"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"расчёте"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"объяснение"}]}}

## 2026-10-21 15:21:47 — TRIZ_TRIGGER
- Task ID: 20261021-135545-c0de
- Branch: codex/20261021-135545-c0de-bag-stavki
- Title: баг ставки
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["ставки","codexmemory","qaimplementationlog","pagebudgetuitest","prsmokespec","202610211500teamrateupdate","teamrateupdateflow"],"matches":[{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"ставки"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"ставки"},{"source":"plans/2026-04-15-1142-task-bulk-duplicate.md","token":"ставки"},{"source":"plans/2026-04-22-1511-timeline-budget.md","token":"ставки"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"ставки"}]}}

## 2026-10-21 15:42:23 — TRIZ_TRIGGER
- Task ID: 20261021-135545-c0de
- Branch: codex/20261021-135545-c0de-bag-stavki
- Title: баг ставки
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["ставки","codexmemory","qaimplementationlog","trizusagelog","pagebudgetuitest","prsmokespec","202610211500teamrateupdate","teamrateupdateflow"],"matches":[{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"ставки"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"ставки"},{"source":"plans/2026-04-15-1142-task-bulk-duplicate.md","token":"ставки"},{"source":"plans/2026-04-22-1511-timeline-budget.md","token":"ставки"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"ставки"}]}}

## 2026-10-21T12:57:50.196Z — TRIZ_APPLIED
- Task ID: 20261021-135545-c0de
- Branch: codex/20261021-135545-c0de-bag-stavki
- Title: баг ставки
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Разделены запрет создания дубля и замена ставки дня: обычный и подтверждённый редактор используют существующий upsert, сервер и перенос дат истории защищены. QA восстановлен свежими изолированными запусками частей профиля; тест scope-флагов изолирует внешнее окружение.
- Details: {"source":"plans/2026-10-21-1500-team-rate-update.md","productionWrites":false,"browserParts":"regular 43 pass / 7 skip; saved-state 1 pass; project-open 2 pass"}

## 2026-10-21 16:20:33 — TRIZ_APPLIED
- Task ID: 20261021-135545-c0de
- Branch: codex/20261021-135545-c0de-bag-stavki
- Title: баг ставки
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Разделены запрет создания дубля и замена ставки дня: обычный и подтверждённый редактор используют существующий upsert, сервер и перенос дат истории защищены. QA восстановлен свежими изолированными запусками частей профиля; тест scope-флагов изолирует внешнее окружение.
- Details: {"applied_at":"2026-10-21 16:20:33"}

## 2026-10-14 15:21:51 — TRIZ_TRIGGER
- Task ID: 20261014-144801-9134
- Branch: codex/20261014-144801-9134-lokalnaya-sborka-po-umolchaniyu-dlya-deploya
- Title: Локальная сборка по умолчанию для деплоя
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["локальная","сборка","умолчанию","деплоя","skills","ganttlocaldeploy","skill","agents","openai","localbackendartifacttest","coderules","evalspecs","ganttlocaldeployskill","releaserollback","projectcontext","qaplaybook","codexmemory","deploy","qaimplementationlog","dbprodagent","deployagent","202610141452localdeploydefault","202610141503deployscripttransport","remoteshell","remoteshelltest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"локальная"}]}}

## 2026-10-15T07:27:26.528Z — TRIZ_APPLIED
- Task ID: 20261014-151709-ed28
- Branch: codex/20261014-151709-ed28-bag-importa-td
- Title: баг импорта тд
- Status: applied
- Reasons: historical_recurrence
- Summary: Dependency recurrence: compatible patched releases plus bounded source fork for unpatched braces; public API parity and negative guards; separate commits preserve approved import fix.
- Details: {"rootAudit":0,"backendAudit":0,"mbaRows":174,"mbaSeconds":244962,"nightlyCandidate":"a4c1ed4f4b04db5dde5b7ad7dd69d0c5f184507eb383f2cb6ca222d5f7d59c10","productionWrites":false}

## 2026-10-14 17:31:43 — TRIZ_TRIGGER
- Task ID: 20261014-151709-ed28
- Branch: codex/20261014-151709-ed28-bag-importa-td
- Title: баг импорта тд
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["импорта","import","timedoctorimportplanner","prsmokespec","timedoctorbatchparitytest","timedoctorbatchflow"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорта"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорта"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"import"}]}}

## 2026-10-14T14:49:34.060Z — TRIZ_APPLIED
- Task ID: 20261014-151709-ed28
- Branch: codex/20261014-151709-ed28-bag-importa-td
- Title: баг импорта тд
- Status: applied
- Reasons: historical_recurrence
- Summary: Новые строки одного файла суммируются независимо от lifecycle; старый факт защищается отдельной политикой, задача/сотрудник/дата образуют самостоятельную группу. Общий simulator заменяет дублирующую completed ветку; precision=8 сохраняет секунды факта без изменения display.
- Details: {"source":"_bmad-output/implementation-artifacts/spec-time-doctor-systemic-batch.md","serverMutations":false}

## 2026-10-15 11:03:37 — TRIZ_APPLIED
- Task ID: 20261014-145241-b8a0
- Branch: codex/20261014-145241-b8a0-avtoplan3
- Title: автоплан3
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Краткость и полнота разделены по уровням; доказательства и история журналов сохраняются полностью. ENOBUFS устранён в общем Git reader с ограничением 64 МиБ и реальным capture/sync regression. Неверные уровни двух новых заголовков исправлены без изменения исторических секций; native capture прошёл.
- Details: {"applied_at":"2026-10-15 11:03:37"}

## 2026-10-14 15:17:41 — TRIZ_TRIGGER
- Task ID: 20261014-145241-b8a0
- Branch: codex/20261014-145241-b8a0-avtoplan3
- Title: автоплан3
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["автоплан3","202610141520periodcardexplanations","public","designreview","periodcardexplanations","periodcardexplanationevidence","periodcardexplanationreviewtest","periodcardexplanationreview"],"matches":[{"source":"plans/2026-07-28-adaptive-subagent-workflow.md","token":"public"},{"source":"plans/2026-07-29-1536-time-doctor-personal-api.md","token":"public"},{"source":"plans/2026-07-29-1627-key-metrics-manual-refresh-plan-fact.md","token":"public"},{"source":"plans/2026-07-29-1715-pm-kpi-plan-baseline.md","token":"public"},{"source":"plans/2026-07-31-1117-safe-import-lifo-rollback.md","token":"public"}]}}

## 2026-10-14 16:23:06 — TRIZ_TRIGGER
- Task ID: 20261014-145241-b8a0
- Branch: codex/20261014-145241-b8a0-avtoplan3
- Title: автоплан3
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["автоплан3","qaimplementationlog","trizusagelog","components","periodcandidatedetails","planningoptimizationworkspace","202610141520periodcardexplanations","public","designreview","periodcardexplanations","periodcardexplanationevidence","periodcardexplanationreviewtest","periodcardexplanationreview","periodplanning","candidatenarrativetest","candidatenarrative","taskchangenarrativetest","taskchangenarrative"],"matches":[{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"components"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"components"},{"source":"plans/2026-05-18-1206-planirovanie-perioda.md","token":"components"},{"source":"plans/2026-05-19-1217-optimalnaya-metodika-stsenariev.md","token":"components"}]}}

## 2026-10-14 — Понятные объяснения карточек периода, разбор реализации

- Task ID: 20261014-145241-b8a0; Branch: codex/20261014-145241-b8a0-avtoplan3.
- Противоречие: короткая карточка и исчерпывающий проверяемый разбор. Разделение по уровням: TL;DR → все изменения с зависимостями → точные профили и технические проверки.
- Исторический общий seam period-concrete-v1 сохранён: новое представление не меняет proof identity, применение или алгоритм. Статьи полной стоимости сверяются отдельно с сохранённым outcome до цента.
- Повторные проверки: baseline ошибки Node устранены временным использованием установленного Node 24.19; старые текстовые assertions обновлены под принятый disclosure. Причины устранены, QA gates не ослаблены.
- Guard: факт и остаток не смешиваются; полный прежний профиль не выдаётся за подтверждённый остаток. Отсутствующие доказательства остаются явно неизвестными.
- Проверки: targeted 44 PASS, performance 2 PASS, desktop/390px browser oracle PASS; общий closing QA фиксируется в продуктовом плане. Накопленные conveyor triggers остаются под штатным finish gate, публикации/cleanup нет.

## 2026-10-15 10:55:53 — TRIZ_APPLIED
- Task ID: 20261014-145241-b8a0
- Branch: codex/20261014-145241-b8a0-avtoplan3
- Title: автоплан3
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Краткость и полнота разделены по уровням: TL;DR в карточке, все изменения с зависимостями в подробностях, точные профили и технические доказательства ниже. Общий reader переиспользует сохранённые доказательства без нового поиска. Факт и остаток разделены; неизвестные причины и отсутствующие источники обозначены явно.
- Details: {"applied_at":"2026-10-15 10:55:53"}

## 2026-10-15 11:01:05 — TRIZ_APPLIED
- Task ID: 20261014-145241-b8a0
- Branch: codex/20261014-145241-b8a0-avtoplan3
- Title: автоплан3
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Краткость и полнота разделены по уровням: TL;DR, полный список изменений и технические доказательства. Общие помощники сохраняют доказательства и весь журнал; воспроизведённый ENOBUFS устранён ограниченным буфером 64 МиБ, capture/sync regression подтверждает отсутствие потерь.
- Details: {"applied_at":"2026-10-15 11:01:05"}

## 2026-10-12 17:04:44 — TRIZ_TRIGGER
- Task ID: 20261007-141551-4fc0
- Branch: codex/20261007-141551-4fc0-plan
- Title: plan
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["periodcandidateevidence","periodcosts","periodforecast","periodplanvalidation","periodworkledger","taskconstraintpolicy","helpers","periodreplanevidence","components","planningdataissuestest","planningdataissues","taskworkfields","periodplanning","applyperiodplan","calculateperiodplanpreview","dataissuenavigationtest","dataissuenavigation","draftstoragetest","draftstorage","periodbudgettest","placeperiodqueuetest","placeperiodqueue","preparedperiodselectiontest","preparedperiodselection","validateperiodplantest","validateperiodplan","workdiagnostics","workledger","planningoptimization","workerprotocol"],"matches":[{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"components"},{"source":"plans/2026-03-10-1840-task-segments-shared-base.md","token":"helpers"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"helpers"},{"source":"plans/2026-03-13-1745-workspace-persistence.md","token":"helpers"}]}}

## 2026-09-08 10:28:14 — TRIZ_TRIGGER
- Task ID: 20260901-181909-c43d
- Branch: codex/20260901-181909-c43d-avtoplan
- Title: Исправление period replan с сохранением истории импорта
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["исправление","period","replan","сохранением","истории","импорта","evalspecs","featurehandoffstandard","interfaceskillsrouting","templates","ganttbbfeaturepmhandofftemplate","uidesigncode","agents","projecttimezone","resourcecapacity","taskloadmodel","periodplans","routes","crossworkload","periodreplans","scenarios","state","contracts","crossworkloadplannedloadtest","dbmigrationstest","dbtaskloadcanonicalizationtest","periodplanstest","periodreplanstest","planningoptimizationrunstest","resourcecapacitytest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"исправление"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"period"}]}}

## 2026-09-09T09:03:53.925Z — TRIZ_TRIGGER
- Task ID: 20260901-181909-c43d
- Branch: codex/20260901-181909-c43d-avtoplan
- Title: Исправление period replan с сохранением истории импорта
- Status: required
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Constraint provenance: separate movable planning anchors from strict external obligations; exact legacy cohort with revision and rollback checks.
- Details: {"plan":"plans/2026-09-08-1413-planning-data-reconciliation.md","principles":"separation by condition; separation in time; preliminary action"}

## 2026-09-09T09:03:53.925Z — TRIZ_APPLIED
- Task ID: 20260901-181909-c43d
- Branch: codex/20260901-181909-c43d-avtoplan
- Title: Исправление period replan с сохранением истории импорта
- Status: applied
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Constraint provenance: separate movable planning anchors from strict external obligations; exact legacy cohort with revision and rollback checks.
- Details: {"plan":"plans/2026-09-08-1413-planning-data-reconciliation.md","principles":"separation by condition; separation in time; preliminary action"}

## 2026-09-01 18:32:44 — TRIZ_TRIGGER
- Task ID: 20260901-181909-c43d
- Branch: codex/20260901-181909-c43d-avtoplan
- Title: Исправление period replan с сохранением истории импорта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["исправление","period","replan","сохранением","истории","импорта","routes","periodreplans","scenarios","contracts","periodreplanstest","planningoptimizationrunstest","components","periodplanningpaneltest","periodplanningpanel","periodplanningpreviewdialogtest","periodplanningpreviewdialog","planningoptimizationworkspacetest","planningoptimizationworkspace","pagessotpresentationtest","apihttpmethodfallbacktest","planningoptimizationperformancetest","periodplanning","calculateperiodplanpreviewtest","calculateperiodplanpreview","calculateperiodplanscenarioschedule","causalanalysis","types","planningoptimization","frontier"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"исправление"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"period"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-09-21T09:17:04.649Z — Повторный запуск расчёта
- TRIZ: разделение идентичности входов и попытки; сохранённая попытка продолжает прежний runId.
- Причина: historical_recurrence, предыдущий фикс 2026-08-31 покрывал только изменённое пространство кандидатов.
- Проверки: регрессия до фикса 2 FAIL, после 36 PASS; 10 server contracts; qa:agent 2183 PASS; browser 40+2 PASS.
- Evidence: tmp/checkpoint-restart-20260921/triage.md

## 2026-09-21T10:38:26.933Z — TRIZ_APPLIED planning-search-progress-20260921
- Противоречие: компактный прогресс смешивал варианты и WIP, скрывая остаток поиска.
- Принципы: разделение по структуре, предварительное действие; используется существующий список specs.
- Решение: Разделены полный план поиска, завершённые проверки, допустимые результаты и полностью завершённые группы WIP; контрольные варианты и продолжения не позволяют преждевременные 100%.
- Альтернативы: dedup WIP недостаточен; отдельный backend-счётчик дублирует состояние.
- Проверки: красная регрессия до исправления; общий helper, UI и реальный изолированный browser oracle после.
- Evidence: tmp/plan-progress-20260921/implementation-triage.md и implementation-task-qa.log.

## 2026-09-24 18:35:11 — TRIZ_TRIGGER
- Task ID: 20260924-173154-c32c
- Branch: codex/20260924-173154-c32c-doverie-codex-k-novym-worktree
- Title: Доверие Codex к новым worktree
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["доверие","codex","новым","worktree"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"codex"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"codex"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"codex"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"codex"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"codex"}]}}

## 2026-09-11 10:17:56 — TRIZ_APPLIED
- Task ID: 20260911-101656-b5c0
- Branch: codex/20260911-101656-b5c0-lokalnyy-qa-nightly-v-codex
- Title: Перевести GitHub QA Nightly в ручной режим
- Status: applied
- Reasons: -
- Summary: Разделены исправность проверки и качество проверяемого кода: настоящий QA FAIL сохраняет отрицательный результат и подтверждает срабатывание проверки. Три своевременных завершенных scheduled запуска проверены; manual dispatch и строгие gates сохранены.
- Details: {"applied_at":"2026-09-11 10:17:56"}

## 2026-09-11 10:19:52 — TRIZ_TRIGGER
- Task ID: 20260911-101656-b5c0
- Branch: codex/20260911-101656-b5c0-lokalnyy-qa-nightly-v-codex
- Title: Перевести GitHub QA Nightly в ручной режим
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["перевести","github","nightly","ручной","режим","workflows","qanightly","evalspecs","nightlylocalautomation","qaplaybook","trizusagelog","qanightlylocaltest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"перевести"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"режим"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"режим"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"режим"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"ручной"}]}}

## 2026-09-11 10:10:05 — TRIZ_APPLIED
- Task ID: 20260911-100508-bffc
- Branch: codex/20260911-100508-bffc-ispravit-bufer-git-pri-prodolzhenii-zadachi
- Title: Исправить буфер Git при продолжении задачи
- Status: applied
- Reasons: -
- Summary: Противоречие: требуется полный ignored inventory для защиты данных, но стандартный буфер обрывает чтение. Применен существующий в snapshot helper ограниченный буфер 64 МиБ; усечение и обход guard исключены. Большой inventory с коллизией и без проверен детерминированно.
- Details: {"applied_at":"2026-09-11 10:10:05"}

## 2026-09-11 10:12:06 — TRIZ_TRIGGER
- Task ID: 20260911-100508-bffc
- Branch: codex/20260911-100508-bffc-ispravit-bufer-git-pri-prodolzhenii-zadachi
- Title: Исправить буфер Git при продолжении задачи
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","буфер","продолжении","evalspecs","workspacecycles","codexmemory","trizusagelog","workspacecyclestest"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-06-05-1341-td-slides-match.md","token":"исправить"},{"source":"plans/2026-07-27-2230-starter-contracts-systemic-adoption.md","token":"исправить"},{"source":"plans/2026-07-29-1618-pm-weekly-kpi-ssot.md","token":"исправить"},{"source":"plans/2026-07-29-1715-pm-kpi-plan-baseline.md","token":"исправить"}]}}

## 2026-09-11 10:13:14 — TRIZ_APPLIED
- Task ID: 20260911-100508-bffc
- Branch: codex/20260911-100508-bffc-ispravit-bufer-git-pri-prodolzhenii-zadachi
- Title: Исправить буфер Git при продолжении задачи
- Status: applied
- Reasons: historical_recurrence
- Summary: Полный inventory необходим для защиты ignored данных. Увеличен ограниченный буфер по существующему snapshot helper без усечения; collision guard сохранен и проверен.
- Details: {"applied_at":"2026-09-11 10:13:14"}

## 2026-09-10 10:46:22 — TRIZ_TRIGGER
- Task ID: 20260910-094948-1f18
- Branch: codex/20260910-094948-1f18-ispravit-ochistku-worktree-ganttbb
- Title: Исправить очистку worktree GanttBB
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","очистку","worktree","ganttbb","finishprofile","qaplaybook","workspacecycles","worktreefinishcore","worktreelocalonlyinventory","worktreelocalonlyinventorytest","worktreetaskutils","evalspecs","processcleanup","202609100955processcleanup","worktreeprocesscleanup","worktreeprocesscleanuptest"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-20-2214-plan-mode-only-governance.md","token":"worktree"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"worktree"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"worktree"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"worktree"}]}}

## 2026-09-10 10:15:00 — TRIZ_APPLIED
- Task ID: 20260910-094948-1f18
- Branch: codex/20260910-094948-1f18-ispravit-ochistku-worktree-ganttbb
- Title: Исправить очистку worktree GanttBB
- Status: APPLIED
- Reasons: historical_recurrence
- Summary: Внешний runner и receipt остаются вне source; native адаптер сохраняет проверки публикации, процессов, SQLite и runtime. Полная readiness до удаления, без inventory чатов.
- Details: {"plan":"plans/2026-09-10-0955-process-cleanup.md","principles":["separation in space","preliminary action","intermediary"],"verification":"external disposable preview-confirm-status PASS; native/local-only targeted 27 PASS; full QA retry pending"}

## 2026-09-10 10:06:08 — TRIZ_APPLIED
- Task ID: 20260910-091920-cd4b
- Branch: codex/20260910-091920-cd4b-ispravit-qa-security-zavisimosti
- Title: Исправить QA security зависимости
- Status: applied
- Reasons: historical_recurrence
- Summary: historical_recurrence: безопасность зависимостей без усложнения graph; штатный Next 16.3.4 требует исправленный Sharp 0.35.4 вместо устаревшего parent-scoped override; точечные обновления и clean install, exact npm ls, security, candidate Nightly и agent QA подтверждают результат. Автогенерация AGENTS отключена согласованным agentRules:false. Backend moderate остаются отдельным долгом.
- Details: {"applied_at":"2026-09-10 10:06:08"}

## 2026-09-09 10:27:44 — TRIZ_TRIGGER
- Task ID: 20260909-095734-e497
- Branch: codex/20260909-095734-e497-save-otchet
- Title: save отчет
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["отчет","202609091045weeklysaverecovery","public","designreview","weeklysave","weeklysavereviewtest","weeklysavereview"],"matches":[{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"отчет"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"отчет"},{"source":"plans/2026-04-23-1032-import-vyplat-csv.md","token":"отчет"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"отчет"},{"source":"plans/2026-05-13-1320-payment-reconciliation-td-summary.md","token":"отчет"}]}}

## 2026-09-09 11:30:44 — TRIZ_APPLIED
- Task ID: 20260909-095734-e497
- Branch: codex/20260909-095734-e497-save-otchet
- Title: save отчет
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделено отсутствие неудачного повтора и ненулевая попытка: свежая ожидающая запись продолжает отправку без обхода задержек и остановки при конфликте. До правки воспроизведены остановка очереди и потеря отправки после retry; после правки unit и browser/API read-back PASS.
- Details: {"applied_at":"2026-09-09 11:30:44"}

## 2026-09-08T11:44:36.862Z — TRIZ_TRIGGER
- Task ID: 20260908-142733-24c1
- Branch: codex/20260908-142733-24c1-lokalnyy-qa-nightly-v-codex
- Title: Локальный QA Nightly в Codex
- Status: required
- Reasons: historical_recurrence
- Summary: historical_recurrence: prior Nightly isolation and dependency recovery
- Details: Copying, spatial separation and preliminary action; verification by focused guards and exact candidate oracle.

## 2026-09-08T11:44:36.904Z — TRIZ_APPLIED
- Task ID: 20260908-142733-24c1
- Branch: codex/20260908-142733-24c1-lokalnyy-qa-nightly-v-codex
- Title: Локальный QA Nightly в Codex
- Status: applied
- Reasons: historical_recurrence
- Summary: Exact source export isolates QA mutations; pinned preflight preserves strict gates; GitHub fallback remains
- Details: Copying, spatial separation and preliminary action; verification by focused guards and exact candidate oracle.

## 2026-09-08 15:46:20 — TRIZ_APPLIED
- Task ID: 20260908-142733-24c1
- Branch: codex/20260908-142733-24c1-lokalnyy-qa-nightly-v-codex
- Title: Локальный QA Nightly в Codex
- Status: applied
- Reasons: -
- Summary: Exact source export separates QA mutations from main; pinned preflight keeps all gates strict; GitHub remains the fallback until three confirmed local nights
- Details: {"applied_at":"2026-09-08 15:46:20"}

## 2026-09-08 15:48:04 — TRIZ_TRIGGER
- Task ID: 20260908-142733-24c1
- Branch: codex/20260908-142733-24c1-lokalnyy-qa-nightly-v-codex
- Title: Локальный QA Nightly в Codex
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["локальный","nightly","codex","qaplaybook","codexmemory","qaimplementationlog","trizusagelog","package","evalspecs","nightlylocalautomation","202609081742localqanightly","nightlytools","qanightlylocal","qanightlylocaltest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"codex"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"codex"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"codex"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"codex"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"codex"}]}}

## 2026-09-03 11:50:44 — TRIZ_TRIGGER
- Task ID: 20260903-112747-c08d
- Branch: codex/20260903-112747-c08d-ispravit-browserslist-security-advisory
- Title: Исправить Browserslist security advisory
- Status: required
- Reasons: historical_recurrence
- Summary: Повтор класса dependency advisory drift после js-yaml/nanoid: безопасность без широкого обновления graph.
- Details: {"scope":"package-lock.json; no commit/push/merge/deploy","qa":"nightly PASS; VITEST_MAX_WORKERS=1 qa:agent PASS","snapshot":"70ae9d711c6c309d5b2b89db233d9aae83ec63bda43427e53d11da444bfc9c26"}

## 2026-09-03 11:50:44 — TRIZ_APPLIED
- Task ID: 20260903-112747-c08d
- Branch: codex/20260903-112747-c08d-ispravit-browserslist-security-advisory
- Title: Исправить Browserslist security advisory
- Status: applied
- Reasons: historical_recurrence
- Summary: Локальное качество и обратная связь: browserslist 4.28.7 + обязательный mapping 2.10.44, строгий audit сохранён, clean install и полный QA PASS; runtime/publication не выполнялись.
- Details: {"scope":"package-lock.json; no commit/push/merge/deploy","qa":"nightly PASS; VITEST_MAX_WORKERS=1 qa:agent PASS","snapshot":"70ae9d711c6c309d5b2b89db233d9aae83ec63bda43427e53d11da444bfc9c26"}

## 2026-08-31 18:12:00 — TRIZ_TRIGGER
- Task ID: 20260821-111528-63a7
- Branch: codex/20260821-111528-63a7-avtoplan
- Title: stale planning checkpoint recovery
- Status: required
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Исторический 409 от детерминированного run ID повторился после изменения candidate space и пересёк core identity с UI deep link.
- Details: Старый checkpoint должен оставаться fail-closed, но явный свежий расчёт обязан сохраняться отдельно.

## 2026-08-31 18:12:00 — TRIZ_APPLIED
- Task ID: 20260821-111528-63a7
- Branch: codex/20260821-111528-63a7-avtoplan
- Title: stale planning checkpoint recovery
- Status: applied
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Separation by condition: совместимый resume сохраняет исторический run ID, новое пространство кандидатов получает отдельный детерминированный ID.
- Details: Method/policy v2 и чистый planning deep link закрывают повторение без изменения старой строки или ослабления stale guard.

## 2026-08-26 15:48:44 — TRIZ_TRIGGER
- Task ID: 20260821-111528-63a7
- Branch: codex/20260821-111528-63a7-avtoplan
- Title: автоплан
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["автоплан","components","periodplanningpreviewdialogtest","periodplanningpreviewdialog","planningoptimizationworkspacetest","planningoptimizationworkspace","periodplanning","calculateperiodplanpreviewtest","calculateperiodplanpreview","calculateperiodplanscenarioschedule","causalanalysis","planningoptimization","frontier","protocoltest","protocol","types","scenarios","optimizer","prsmokespec","202608251812planningoptimizationcardclarity","202608261403planningoptimizationcardsimplementation","metrichelptooltiptest","metrichelptooltip","designreview","planningoptimizationcards","planningoptimizationcardsreviewtest","planningoptimizationcardsreview","projectplancomparisontest","projectplancomparison","cardpresentationtest"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"}]}}

## 2026-08-30 18:10:22 — TRIZ_TRIGGER
- Task ID: 20260830-150849-b455
- Branch: codex/20260830-150849-b455-granitsy-podtverzhdeniy
- Title: Границы подтверждений
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["границы","подтверждений","coderules","evalspecs","goalseed","projectcontext","qaplaybook","starterruleadoptions","starterruleregistry","agents","claude","readme","template","worktreestart","worktreestarttest","confirmationboundaries","202608301515confirmationboundaries","confirmationboundariestest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"подтверждений"}]}}

## 2026-08-30 — TRIZ_APPLIED: границы подтверждений

- Task ID: `20260830-150849-b455`.
- Trigger: `historical_recurrence`; related source `plans/2026-07-20-goal-seed-staged-handoff-rules.md`.
- Противоречие: самодостаточный handoff помогает продолжать задачу, но не должен создавать разрешение из шаблона или терять исходные ограничения.
- ИКР: существующий parser/generator сохраняет literal input, а режим и границы берутся из прямого owner request без новой подсистемы.
- Принципы: разделение по структуре (source/generated instructions), разделение по условию (QA только для разрешённого режима), предварительная проверка (exact operator limits/read-back).
- Результат: исправлен shared seam; 32 focused tests и native QA PASS. UI prompt, продуктовые правила, SQLite/domain/lifecycle implementation не менялись.
- Fallback/долг: повторяемое поведение агента не измерялось; existing пустой QA-created SQLite artifact сохранён, его удаление не входит в перенос правил.

## 2026-08-30 16:10:00 — TRIZ_APPLIED

- Task ID: 20260830-154635-d350
- Title: постоянная папка и циклы публикации
- Trigger: historical_recurrence — existing `beginPublishedContinuation`, `plans/2026-08-03-gantt-subagent-adoption-parity.md`, post-commit recovery tests/log.
- Противоречие: папка должна продолжаться, но доказательства принятого результата должны оставаться неизменными. OZ/OT: публикация -> следующая связанная правка.
- ИКР: использовать ту же папку и native Git/state/history без копирования окружения или потери прошлого evidence.
- Battle route: разделение во времени (циклы), в структуре (workspace identity отдельно от task identity), предварительное действие (atomic receipt до checkout) и посредник (общий lifecycle guard/lock). Альтернатива mutable reset отклонена: сохраняла папку ценой evidence; новая папка отклонена в unchanged scope: переносила контекст без необходимости.
- Проверка: 19/19 isolated cycle regression cases PASS, включая raw evidence drift, retry, locks и stale-id CLI. Полный QA — отдельный обязательный gate, не заменён ТРИЗ-анализом. Риск: устаревшие selectors/partial retries; guards fail-closed. Fallback: сохранить dirty/legacy state и диагностировать, без автоматического reset/migration. Runtime-history дописывает native conveyor при последующем owner-authorized finish; в этой bounded implementation common state не менялся.

## 2026-08-30 16:41:06 — TRIZ_TRIGGER
- Task ID: 20260830-154635-d350
- Branch: codex/20260830-154635-d350-postoyannaya-rabochaya-papka-i-tsikly-publikatsi
- Title: Постоянная рабочая папка и циклы публикации
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["постоянная","рабочая","папка","циклы","публикации","coderules","evalspecs","worktreefinishsafety","projectcontext","qaplaybook","starterruleadoptions","agents","claude","codexmemory","qaimplementationlog","trizusagelog","package","worktreeabandon","worktreefinishcoreintegrationtest","worktreefinishcore","worktreemergemain","worktreeoperationaldocs","worktreeqaagent","worktreereconcile","worktreestart","workspacecycles","202608301550workspacecycles","workspacecyclestest","workspacelock","worktreecontinue"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-25 20:20:49 — TRIZ_APPLIED
- Task ID: 20260825-184647-4ed7
- Branch: codex/20260825-184647-4ed7-composed-successor-cleanup-recovery
- Title: composed successor cleanup recovery
- Status: applied
- Reasons: -
- Summary: historical_recurrence: historical recorded merge и ordered managed successor transitions разделены; exact state/history/tree, lock, crash-recovery и no-force guards предотвращают unsafe cleanup
- Details: {"applied_at":"2026-08-25 20:20:49"}

## 2026-08-25 20:22:01 — TRIZ_TRIGGER
- Task ID: 20260825-184647-4ed7
- Branch: codex/20260825-184647-4ed7-composed-successor-cleanup-recovery
- Title: composed successor cleanup recovery
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["composed","successor","cleanup","recovery","coderules","evalspecs","composedcleanmergecleanup","worktreefinishsafety","codexmemory","trizusagelog","worktreecomposedcleanmerge","worktreecomposedcleanmergetest","worktreefinishcoreintegrationtest","worktreefinishcore","worktreefinishcoretest"],"matches":[{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"successor"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"cleanup"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"cleanup"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"cleanup"},{"source":"plans/2026-03-31-1827-gantt-timeline-flat-helicopter.md","token":"recovery"}]}}

## 2026-08-25 20:13:25 — TRIZ_APPLIED
- Task ID: 20260825-190847-24e7
- Branch: codex/20260825-190847-24e7-ispravit-cleanup-direct-blob-guard
- Title: исправить cleanup direct-blob guard
- Status: applied
- Reasons: -
- Summary: Разделили противоречие между строгим fail-closed cleanup и допустимым продвижением main: ordinary route опирается на exact task tree entries и accepted-current lineage, а sealed composed proof сохраняется только для реальной композиции; добавлены общие object-graph и mode guards.
- Details: {"applied_at":"2026-08-25 20:13:25"}

## 2026-08-25 20:14:47 — TRIZ_TRIGGER
- Task ID: 20260825-190847-24e7
- Branch: codex/20260825-190847-24e7-ispravit-cleanup-direct-blob-guard
- Title: исправить cleanup direct-blob guard
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","cleanup","direct","guard","trizusagelog"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"guard"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"guard"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"cleanup"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"guard"}]}}

## 2026-08-25 17:54:47 — TRIZ_TRIGGER
- Task ID: 20260825-160633-3d36
- Branch: codex/20260825-160633-3d36-bag-import-imya
- Title: баг импорт имя
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорт","pagebudgetuitest","assignments","assignmentfactsafetytest","assignmentfactsafety","import","timedoctorimportplannertest","timedoctorimportplanner","periodplanning","applyperiodplan","calculateperiodplanpreviewtest","prsmokespec","202608251629timedoctorassigneereplacement","designreview","timedoctorassigneereplacement","timedoctorassigneereplacementreviewtest","timedoctorassigneereplacementreview"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"assignments"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"assignments"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"}]}}

## 2026-08-25 18:17:54 — TRIZ_APPLIED
- Task ID: 20260825-105223-16e5
- Branch: codex/20260825-105223-16e5-bag-dat
- Title: баг дат
- Status: applied
- Reasons: historical_recurrence
- Summary: historical_recurrence: timezone boundary was fixed at shared Moscow-date seam; existing exact task HEAD is adopted by verified Git/QA state without synthetic commit
- Details: {"applied_at":"2026-08-25 18:17:54"}

## 2026-08-25 16:14:07 — TRIZ_TRIGGER
- Task ID: 20260825-105223-16e5
- Branch: codex/20260825-105223-16e5-bag-dat
- Title: баг дат
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["reportingcalendartest","reportingcalendar","scenarios","optimizertest","optimizer","scenarioiterationoptimizer"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-08-25 16:23:10 — TRIZ_APPLIED
- Task ID: 20260825-105223-16e5
- Branch: codex/20260825-105223-16e5-bag-dat
- Title: баг дат
- Status: applied
- Reasons: historical_recurrence
- Summary: Разделено browser-local представление и бизнес-календарь: отчётные и сценарные даты проходят только через канонические GMT+3 helpers; инвариант закреплён unit- и browser-матрицей пяти TZ.
- Details: {"applied_at":"2026-08-25 16:23:10"}

## 2026-08-25 18:14:35 — TRIZ_APPLIED
- Task ID: 20260825-165928-c977
- Branch: codex/20260825-165928-c977-bezopasnoe-prinyatie-suschestvuyuschego-task-kom
- Title: Безопасное принятие существующего task-коммита
- Status: applied
- Reasons: -
- Summary: historical_recurrence: exact Git HEAD и QA snapshot используются как существующий ресурс; separation by state заменяет synthetic empty commit на fail-closed adoption без ручной правки state
- Details: {"applied_at":"2026-08-25 18:14:35"}

## 2026-08-25 18:15:39 — TRIZ_TRIGGER
- Task ID: 20260825-165928-c977
- Branch: codex/20260825-165928-c977-bezopasnoe-prinyatie-suschestvuyuschego-task-kom
- Title: Безопасное принятие существующего task-коммита
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["безопасное","принятие","существующего","коммита","trizusagelog"],"matches":[{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"коммита"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"коммита"},{"source":"plans/2026-02-20-1502-unignore-docs-gitignore.md","token":"коммита"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"существующего"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"существующего"}]}}

## 2026-08-25 17:53:57 — TRIZ_TRIGGER
- Task ID: 20260825-104021-7604
- Branch: codex/20260825-104021-7604-diagramma-bag
- Title: диаграмма баг
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from qa chunk attempt #5
- Details: {"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["диаграмма","202608251058workerraschetdiagrammy"],"matches":[{"source":"plans/2026-08-25-1058-worker-raschet-diagrammy.md","token":"диаграмма"}]}}

## 2026-08-25 16:53:57 — TRIZ_TRIGGER
- Task ID: 20260825-165159-7f8d
- Branch: codex/20260825-165159-7f8d-ubrat-owner-token-pauzu-iz-deploy-md
- Title: Убрать owner-token паузу из DEPLOY.md
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["убрать","owner","token","паузу","deploy","skills","ganttlocaldeploy","localbackendartifacttest"],"matches":[{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"убрать"},{"source":"plans/2026-02-20-1502-unignore-docs-gitignore.md","token":"убрать"},{"source":"plans/2026-02-23-1601-deploy-conveyor.md","token":"deploy"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"deploy"},{"source":"plans/2026-03-10-1825-actionable-overload-highlight.md","token":"убрать"}]}}

## 2026-08-25 16:49:44 — TRIZ_TRIGGER
- Task ID: 20260825-083459-f5bc
- Branch: codex/20260825-083459-f5bc-avtonomnyy-lokalnyy-deploy-bez-token-pauzy
- Title: Автономный локальный деплой без token-паузы
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["автономный","локальный","деплой","token","паузы","skills","ganttlocaldeploy","skill","agents","openai","localbackendartifacttest","coderules","evalspecs","ganttlocaldeployskill","qaplaybook"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-25 11:27:06 — TRIZ_TRIGGER
- Task ID: 20260825-110730-2357
- Branch: codex/20260825-110730-2357-optimizirovat-checkpoint-optimizatora
- Title: Оптимизировать checkpoint оптимизатора
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["оптимизировать","checkpoint","оптимизатора","contracts","planningoptimizationrunstest","planningoptimization","protocoltest","protocol","types","apitest"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"оптимизировать"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"types"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-08-25 16:07:59 — TRIZ_APPLIED
- Task ID: 20260825-110730-2357
- Branch: codex/20260825-110730-2357-optimizirovat-checkpoint-optimizatora
- Title: Оптимизировать checkpoint оптимизатора
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разрешено противоречие между полным безопасным resume и лимитом публичного ingress: логический checkpoint сохранён полностью, транспорт сжат gzip, неиспользуемый problemInput удалён, вложенная копия checkpoint исключена; single-writer, resume и Apply-контракты закреплены тестами.
- Details: {"applied_at":"2026-08-25 16:07:59"}

## 2026-08-24 19:09:19 — TRIZ_APPLIED
- Task ID: 20260824-182848-4515
- Branch: codex/20260824-182848-4515-ispravit-tracked-playwright-screenshot-residue
- Title: Исправить tracked Playwright screenshot residue
- Status: applied
- Reasons: -
- Summary: Historical recurrence: tracked Playwright residue. Contradiction resolved by separating durable assertions from ignored run-specific PNG artifacts; feedback guards are git check-ignore and identical pre/post tracked-status digests.
- Details: {"applied_at":"2026-08-24 19:09:19"}

## 2026-08-24 19:10:09 — TRIZ_TRIGGER
- Task ID: 20260824-182848-4515
- Branch: codex/20260824-182848-4515-ispravit-tracked-playwright-screenshot-residue
- Title: Исправить tracked Playwright screenshot residue
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","tracked","playwright","screenshot","residue","trizusagelog"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"playwright"},{"source":"plans/2026-02-20-1502-unignore-docs-gitignore.md","token":"tracked"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"playwright"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"playwright"}]}}

## 2026-08-24 12:29:14 — TRIZ_TRIGGER
- Task ID: 20260821-111528-63a7
- Branch: codex/20260821-111528-63a7-avtoplan
- Title: автоплан
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["автоплан","designreview","implementationprompt","tsconfig","202608241113edinyyadaptivnyyoptimizatorplanirovaniya","unifiedadaptiveoptimizer","unifiedadaptiveoptimizerreviewtest","unifiedadaptiveoptimizerreview"],"matches":[{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"tsconfig"},{"source":"plans/2026-04-23-1032-import-vyplat-csv.md","token":"tsconfig"},{"source":"plans/2026-04-29-1159-scenario-budget-deadline-optimization.md","token":"tsconfig"},{"source":"plans/2026-05-05-1204-linear-orchestrator.md","token":"tsconfig"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"tsconfig"}]}}

## 2026-08-24 16:33:02 — TRIZ_APPLIED
- Task ID: 20260824-162811-e605
- Branch: codex/20260824-162811-e605-dobavit-retry-post-cleanup-verification-posle-ud
- Title: Добавить retry post-cleanup verification после удаления
- Status: applied
- Reasons: -
- Summary: Разделены необратимое удаление и повторяемая проверка: retry допускается только по sealed inventory, exact local absence, сохранённой remote ветке и lineage к current main; removal повторно не вызывается.
- Details: {"applied_at":"2026-08-24 16:33:02"}

## 2026-08-24 16:34:05 — TRIZ_TRIGGER
- Task ID: 20260824-162811-e605
- Branch: codex/20260824-162811-e605-dobavit-retry-post-cleanup-verification-posle-ud
- Title: Добавить retry post-cleanup verification после удаления
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["добавить","retry","cleanup","verification","после","удаления","evalspecs","successorawareworktreecleanup","worktreecleanupownerchoice","trizusagelog","worktreefinishcore","worktreefinishcoretest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"добавить"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"добавить"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"добавить"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"добавить"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"добавить"}]}}

## 2026-08-24 16:25:27 — TRIZ_TRIGGER
- Task ID: 20260824-162323-25f1
- Branch: codex/20260824-162323-25f1-ispravit-zavisanie-period-replans-contract-teard
- Title: Исправить зависание period replans contract teardown
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","зависание","period","replans","contract","teardown","contracts","periodreplanstest"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"contract"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"period"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"зависание"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contract"}]}}

## 2026-08-24 16:01:00 — TRIZ_TRIGGER
- Task ID: 20260824-155744-0598
- Branch: codex/20260824-155744-0598-ustranit-konflikt-myshi-i-klaviatury-v-time-doct
- Title: Устранить конфликт мыши и клавиатуры в Time Doctor smoke
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["устранить","конфликт","клавиатуры","doctor","smoke","components","timedoctortargetcandidatepicker"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"конфликт"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"устранить"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"конфликт"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"конфликт"},{"source":"plans/2026-02-20-2214-plan-mode-only-governance.md","token":"конфликт"}]}}

## 2026-08-24 16:02:04 — TRIZ_TRIGGER
- Task ID: 20260824-155744-0598
- Branch: codex/20260824-155744-0598-ustranit-konflikt-myshi-i-klaviatury-v-time-doct
- Title: Устранить конфликт мыши и клавиатуры в Time Doctor smoke
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from qa chunk attempt #2
- Details: {"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["устранить","конфликт","клавиатуры","doctor","smoke","trizusagelog","components","timedoctortargetcandidatepicker"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"конфликт"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"устранить"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"конфликт"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"конфликт"},{"source":"plans/2026-02-20-2214-plan-mode-only-governance.md","token":"конфликт"}]}}

## 2026-08-24 16:03:43 — TRIZ_APPLIED
- Task ID: 20260824-155744-0598
- Branch: codex/20260824-155744-0598-ustranit-konflikt-myshi-i-klaviatury-v-time-doct
- Title: Устранить конфликт мыши и клавиатуры в Time Doctor smoke
- Status: applied
- Reasons: historical_recurrence, qa_repeat_stage
- Summary: Разделили алгоритмический инвариант и wall-clock: project-wide fuzzy regression проверяется линейным бюджетом чтений task.name, независимым от параллельной нагрузки; UI mouse/keyboard seam исправлен onMouseMove.
- Details: {"applied_at":"2026-08-24 16:03:43"}

## 2026-08-24 16:04:43 — TRIZ_TRIGGER
- Task ID: 20260824-155744-0598
- Branch: codex/20260824-155744-0598-ustranit-konflikt-myshi-i-klaviatury-v-time-doct
- Title: Устранить конфликт мыши и клавиатуры в Time Doctor smoke
- Status: applied
- Reasons: cross_module_conflict
- Summary: Auto-trigger from qa chunk attempt #3
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["устранить","конфликт","клавиатуры","doctor","smoke","trizusagelog","components","timedoctortargetcandidatepicker","import","timedoctorimportplannertest"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"конфликт"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"устранить"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"конфликт"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"конфликт"},{"source":"plans/2026-02-20-2214-plan-mode-only-governance.md","token":"конфликт"}]}}

## 2026-08-24 15:45:15 — TRIZ_TRIGGER
- Task ID: 20260824-153852-0b25
- Branch: codex/20260824-153852-0b25-ispravit-time-doctor-smoke-blocker-cleanup
- Title: Исправить Time Doctor smoke blocker cleanup
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["исправить","doctor","smoke","blocker","cleanup","components","timedoctortargetcandidatepicker","prsmokespec"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"smoke"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"smoke"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"smoke"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"cleanup"}]}}

## 2026-08-24 15:14:05 — TRIZ_APPLIED
- Task ID: 20260824-150620-5f5c
- Branch: codex/20260824-150620-5f5c-ispravit-otmenu-lozhnogo-keep-pri-cleanup
- Title: Исправить отмену ложного keep при cleanup
- Status: applied
- Reasons: -
- Summary: Разделение противоречия: finish только публикует, отдельный exact task:cleanup повторно проверяет условия и append-only переоткрывает kept после нового явного решения владельца.
- Details: {"applied_at":"2026-08-24 15:14:05"}

## 2026-08-24 15:15:16 — TRIZ_TRIGGER
- Task ID: 20260824-150620-5f5c
- Branch: codex/20260824-150620-5f5c-ispravit-otmenu-lozhnogo-keep-pri-cleanup
- Title: Исправить отмену ложного keep при cleanup
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","отмену","ложного","cleanup","qaplaybook","agents","trizusagelog","package","worktreefinishcoreintegrationtest","worktreefinishcore","worktreefinishcoretest","evalspecs","worktreecleanupownerchoice"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-24 12:01:36 — TRIZ_TRIGGER
- Task ID: 20260824-114159-330b
- Branch: codex/20260824-114159-330b-lokalnyy-deploy-skill-bez-github-actions
- Title: Локальный deploy skill без GitHub Actions
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["локальный","deploy","skill","github","actions","coderules","qaplaybook","agents","package","deployagent","deployagenttest","vitestconfig","skills","ganttlocaldeploy","evalspecs","ganttlocaldeployskill"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-24 11:22:38 — TRIZ_TRIGGER
- Task ID: 20260824-110846-86ab
- Branch: codex/20260824-110846-86ab-ispravit-lozhnyy-qa-bloker-lokalnogo-deploya
- Title: Исправить ложный QA-блокер локального деплоя
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","ложный","блокер","локального","деплоя","projectopenperformancespec"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"локального"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1601-deploy-conveyor.md","token":"деплоя"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"блокер"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"блокер"}]}}

## 2026-08-21 13:39:14 — TRIZ_TRIGGER
- Task ID: 20260821-095004-66f8
- Branch: codex/20260821-095004-66f8-bagi
- Title: баги
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["routes","snapshots","contracts","savedstateperformancetest","savedstateretentiontest","savedstateroutestest","components","savedstatesdialogcontroller","pagebudgetuitest","pageperformancetest","apisavedstatestest","tsconfig","202608211142revisionsafenamedstatecapture","designreview","revisionsafenamedstate","revisionsafenamedstatereviewtest","revisionsafenamedstatereview"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"snapshots"}]}}

## 2026-08-21 15:08:08 — TRIZ_APPLIED
- Task ID: 20260821-095004-66f8
- Branch: codex/20260821-095004-66f8-bagi
- Title: баги
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделены бизнес-ревизия и каталог именованных состояний: capture атомарно снимает текущий server workspace по exact revision, catalog operations не создают business conflict, а единый preflight блокирует импорт и сохранение при stale business intent.
- Details: {"applied_at":"2026-08-21 15:08:08"}

## 2026-08-20 13:11:06 — TRIZ_TRIGGER
- Task ID: 20260820-130723-023f
- Branch: codex/20260820-130723-023f-workspace-import-continue-bug
- Title: workspace import continue bug
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["workspace","import","continue"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-13-1745-workspace-persistence.md","token":"workspace"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"workspace"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"import"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"import"}]}}

## 2026-08-20 13:32:43 — TRIZ_TRIGGER
- Task ID: 20260820-130723-023f
- Branch: codex/20260820-130723-023f-workspace-import-continue-bug
- Title: workspace import continue bug
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["workspace","import","continue","trizusagelog","contracts","requestbodylimittest","tsconfig"],"matches":[{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"contracts"},{"source":"plans/2026-03-13-1745-workspace-persistence.md","token":"workspace"}]}}

## 2026-08-20 12:10:59 — TRIZ_APPLIED
- Task ID: 20260820-120055-70d1
- Branch: codex/20260820-120055-70d1-finish-browser-oracle-artifacts
- Title: finish browser oracle artifacts
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены принципы локального качества и предварительного действия: producer и finish связаны одним exact disposable root .agent-optimization/outputs; постоянный backup и расширение generated allowlist исключены; реальный finish-profile и двух-root cleanup защищены contract и integration tests.
- Details: {"applied_at":"2026-08-20 12:10:59"}

## 2026-08-20 12:05:46 — TRIZ_TRIGGER
- Task ID: 20260820-120055-70d1
- Branch: codex/20260820-120055-70d1-finish-browser-oracle-artifacts
- Title: finish browser oracle artifacts
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["finish","browser","oracle","artifacts","readme","evalspecs","worktreefinishsafety","finishprofile","qaplaybook","worktreefinishcoreintegrationtest","worktreefinishcoretest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"readme"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"readme"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"browser"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"browser"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"finish"}]}}

## 2026-08-20 11:43:30 — TRIZ_APPLIED
- Task ID: 20260820-100023-596f
- Branch: codex/20260820-100023-596f-dates-bug
- Title: dates bug
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Посредник и изменение физического состояния: крупный workspace передаётся как browser-native gzip, а exact source hash и двухфазная валидация сохраняются по распакованному JSON; raw fallback остаётся безопасным.
- Details: {"applied_at":"2026-08-20 11:43:30"}

## 2026-08-20 10:51:09 — TRIZ_TRIGGER
- Task ID: 20260820-100023-596f
- Branch: codex/20260820-100023-596f-dates-bug
- Title: dates bug
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["dates","contracts","requestbodylimittest","apihttpmethodfallbacktest"],"matches":[{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"dates"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"contracts"},{"source":"plans/2026-03-13-1745-workspace-persistence.md","token":"contracts"}]}}

## 2026-08-20 10:08:07 — TRIZ_APPLIED
- Task ID: 20260820-094145-665e
- Branch: codex/20260820-094145-665e-ispravit-qa-nightly-keymetrics-performance
- Title: Исправить QA Nightly keyMetrics performance
- Status: applied
- Reasons: -
- Summary: Разделение по условию: O(1) для пустых admin inputs, полный алгоритм для non-empty data
- Details: {"applied_at":"2026-08-20 10:08:07"}

## 2026-08-20 10:09:13 — TRIZ_TRIGGER
- Task ID: 20260820-094145-665e
- Branch: codex/20260820-094145-665e-ispravit-qa-nightly-keymetrics-performance
- Title: Исправить QA Nightly keyMetrics performance
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","nightly","keymetrics","performance","codexmemory","trizusagelog","administrativeworkloadtest","administrativeworkload"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-05-18-1206-planirovanie-perioda.md","token":"performance"},{"source":"plans/2026-05-19-1217-optimalnaya-metodika-stsenariev.md","token":"performance"},{"source":"plans/2026-06-05-1341-td-slides-match.md","token":"исправить"},{"source":"plans/2026-07-27-2230-starter-contracts-systemic-adoption.md","token":"исправить"}]}}

## 2026-08-19 15:07:58 — TRIZ_TRIGGER
- Task ID: 20260819-140219-2409
- Branch: codex/20260819-140219-2409-bagi
- Title: баги
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["manualpmplan","periodplans","pmkpi","routes","pmplans","contracts","manualpmplantest","pmkpitest"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"contracts"},{"source":"plans/2026-03-13-1745-workspace-persistence.md","token":"routes"}]}}

## 2026-08-19 16:58:45 — TRIZ_APPLIED
- Task ID: 20260819-140219-2409
- Branch: codex/20260819-140219-2409-bagi
- Title: баги
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделение и единый посредник: completion и exact task-set закреплены в shared PM-plan/KPI seams, а минутный ввод конвертируется только на UI-границе; PM получает видимый результат без расхождения API, расчётов и часового хранения.
- Details: {"applied_at":"2026-08-19 16:58:45"}

## 2026-08-19 16:29:21 — TRIZ_TRIGGER
- Task ID: 20260819-153042-6f9e
- Branch: codex/20260819-153042-6f9e-login
- Title: логин
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["логин","projectcontext","codexmemory","readme","package","qadevserver","qadevservertest","tsconfig","localfullruntime","localfullruntimetest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"readme"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"readme"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"readme"}]}}

## 2026-08-19 13:59:05 — TRIZ_APPLIED
- Task ID: 20260819-104147-ebeb
- Branch: codex/20260819-104147-ebeb-bmad
- Title: bmad
- Status: applied
- Reasons: historical_recurrence
- Summary: Противоречие: сохранить полный BMAD и обязательные GanttBB gates без повторного approval уже согласованного продукта. Применены разделение по условию и обратная связь: technical approval стал условным, а QA completion — fail-closed; generated entrypoints защищены contract-тестом от будущего drift.
- Details: {"applied_at":"2026-08-19 13:59:05"}

## 2026-08-19 13:43:27 — TRIZ_TRIGGER
- Task ID: 20260819-104147-ebeb
- Branch: codex/20260819-104147-ebeb-bmad
- Title: bmad
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["skills","bmadquickdev","spectemplate","step01clarifyandroute","step02plan","step03implement","step04review","step05present","steponeshot","workflow","evalspecs","bmadquickdevganttbbintegration","bmadquickdevgovernancetest"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"workflow"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"workflow"},{"source":"plans/2026-02-20-2214-plan-mode-only-governance.md","token":"workflow"},{"source":"plans/2026-03-13-1225-security-governance.md","token":"workflow"},{"source":"plans/2026-05-05-1204-linear-orchestrator.md","token":"workflow"}]}}

## 2026-08-19 09:43:18 — TRIZ_TRIGGER
- Task ID: 20260819-082727-e048
- Branch: codex/20260819-082727-e048-optimize
- Title: optimize
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["optimize","pagessotpresentationtest","prsmokespec","202608190849savecalculationstatus","designreview","savecalculationstatus","savecalculationstatusreviewtest","savecalculationstatusreview","workspacesavestatuspresentationtest","workspacesavestatuspresentation"],"matches":[{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"optimize"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"optimize"},{"source":"plans/2026-04-22-1313-scenario-budget-deadline.md","token":"optimize"},{"source":"plans/2026-04-29-1159-scenario-budget-deadline-optimization.md","token":"optimize"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"optimize"}]}}

## 2026-08-19 10:17:05 — TRIZ_TRIGGER
- Task ID: 20260819-082727-e048
- Branch: codex/20260819-082727-e048-optimize
- Title: optimize
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["optimize","trizusagelog","routes","state","contracts","statesectionstest","pagebudgetuitest","pageganttuitest","pageperformancetest","pagessotpresentationtest","apiprojectstatesectionstest","prsmokespec","projectopenperformancespec","tsconfig","202608190849savecalculationstatus","designreview","savecalculationstatus","savecalculationstatusreviewtest","savecalculationstatusreview","workspacesavestatuspresentationtest","workspacesavestatuspresentation"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"state"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"state"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-08-19 10:46:38 — TRIZ_APPLIED
- Task ID: 20260819-082636-eb4d
- Branch: codex/20260819-082636-eb4d-produktovaya-preza
- Title: продуктовая преза
- Status: applied
- Reasons: historical_recurrence
- Summary: Противоречие: PM нужна актуальная история функций, но накопление старых презентаций создаёт ложную документацию. Применены изъятие устаревшего и сегментация: удалены девять неактуальных PDF, оставлены три отдельно проверенных и подтверждённых PM-хэндоффа в PPTX и PDF.
- Details: {"applied_at":"2026-08-19 10:46:38"}

## 2026-08-19 10:39:46 — TRIZ_TRIGGER
- Task ID: 20260819-082636-eb4d
- Branch: codex/20260819-082636-eb4d-produktovaya-preza
- Title: продуктовая преза
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["продуктовая","преза","output","ganttbbperiodplanningpmhandoff","ganttbbtimedoctortargetcandidatespmhandoff","ganttbbwipcausalpreviewpmhandoff","obnovleniefunktsionalaplanirovanieperiodaiutverzhdenieplanov260731","obnovleniefunktsionalapmkpiiversiiplanov260730","obnovleniefunktsionalapmkpiiversiiplanov260730precjm","obucheniepmkpiiversiiplanov","planplanirovanieperiodapreview20260731","planpmkpiineizmenyaemyeversii20260729","ganttbbdeadlinebufferpmhandoff","ganttbbmanualpmplanhandoff","ganttbbstaleprojectdatahandoff","presentations"],"matches":[{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"продуктовая"},{"source":"plans/2026-05-13-1320-payment-reconciliation-td-summary.md","token":"продуктовая"},{"source":"plans/2026-05-18-1206-planirovanie-perioda.md","token":"продуктовая"},{"source":"plans/2026-06-05-1341-td-slides-match.md","token":"продуктовая"},{"source":"plans/2026-07-23-1633-connect-time-doctor-api.md","token":"продуктовая"}]}}

## 2026-08-18 23:01:57 — TRIZ_APPLIED
- Task ID: 20260818-224256-a878
- Branch: codex/20260818-224256-a878-ispravit-canonical-frontend-digest-i-production
- Title: Исправить canonical frontend digest и production recovery
- Status: applied
- Reasons: -
- Summary: Applied: canonicalized frontend paths with one UTF-8 byte comparator; separated sealed compose location from canonical project directory; separated DB proof from legacy runtime and bound tooling to the sealed content-addressed image ID. Result: local/remote digest parity, env-safe recovery, retag-safe DB evidence.
- Details: {"applied_at":"2026-08-18 23:01:57"}

## 2026-08-18 23:02:42 — TRIZ_TRIGGER
- Task ID: 20260818-224256-a878
- Branch: codex/20260818-224256-a878-ispravit-canonical-frontend-digest-i-production
- Title: Исправить canonical frontend digest и production recovery
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","canonical","digest","production","recovery","trizusagelog","releaseagent","releasebundle","releasebundletest","releaseproductionadapter","releaseproductionadaptertest"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"production"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"recovery"},{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"production"},{"source":"plans/2026-03-13-1225-security-governance.md","token":"canonical"}]}}

## 2026-08-18 22:11:59 — TRIZ_APPLIED
- Task ID: 20260818-214550-793a
- Branch: codex/20260818-214550-793a-ispravit-deterministic-frontend-build-digest-dly
- Title: Исправить deterministic frontend build digest для release resume
- Status: applied
- Reasons: -
- Summary: Exact Git SHA заменяет случайный Next build ID; сохранены full-tree digest guard и fail-closed release resume без fallback.
- Details: {"applied_at":"2026-08-18 22:11:59"}

## 2026-08-18 22:12:49 — TRIZ_TRIGGER
- Task ID: 20260818-214550-793a
- Branch: codex/20260818-214550-793a-ispravit-deterministic-frontend-build-digest-dly
- Title: Исправить deterministic frontend build digest для release resume
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","deterministic","build","digest","release","resume","trizusagelog","nextconfig","nextconfigtest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"deterministic"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"deterministic"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"build"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"build"}]}}

## 2026-08-18 20:52:47 — TRIZ_TRIGGER
- Task ID: 20260818-204629-2c0e
- Branch: codex/20260818-204629-2c0e-ispravit-read-only-proverku-root-owned-release-s
- Title: Исправить read-only проверку root-owned release snapshot
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","проверку","owned","release","snapshot","releaseproductionadapter","releaseproductionadaptertest"],"matches":[{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проверку"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"проверку"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"проверку"}]}}

## 2026-08-18 21:15:46 — TRIZ_APPLIED
- Task ID: 20260818-204629-2c0e
- Branch: codex/20260818-204629-2c0e-ispravit-read-only-proverku-root-owned-release-s
- Title: Исправить read-only проверку root-owned release snapshot
- Status: applied
- Reasons: historical_recurrence
- Summary: Принципы 2, 3 и 24: root-owned DB snapshot сохраняет строгие права, а privilege локализован только на exact read-only sha256sum после path/no-symlink guards; compose и запрет мутаций остаются непривилегированными.
- Details: {"applied_at":"2026-08-18 21:15:46"}

## 2026-08-18 20:06:36 — TRIZ_APPLIED
- Task ID: 20260818-184602-a28b
- Branch: codex/20260818-184602-a28b-ispravit-release-inventory-i-vozvrat-rollback-dr
- Title: Исправить release inventory и возврат rollback drill
- Status: applied
- Reasons: historical_recurrence
- Summary: Противоречие «rollback должен быть обратимым, но SQLite и immutable target evidence нельзя менять» разделено по направлению и времени: один sealed manifest, отдельные to-previous/to-target preview и confirmations, предварительно запечатанные image ID/receipt и feedback через повторный runtime/DB read-back; full return запрещён.
- Details: {"applied_at":"2026-08-18 20:06:36"}

## 2026-08-18 18:47:06 — TRIZ_TRIGGER
- Task ID: 20260818-184032-d13c
- Branch: codex/20260818-184032-d13c-ispravit-enobufs-merge-forecast-bolshogo-fayla
- Title: Исправить ENOBUFS merge forecast большого файла
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","enobufs","merge","forecast","большого","файла","codexmemory","qaimplementationlog","worktreedocconflicts","worktreefinishcoretest"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"файла"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"файла"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"merge"},{"source":"plans/2026-02-23-1601-deploy-conveyor.md","token":"файла"}]}}

## 2026-08-18 18:48:18 — TRIZ_APPLIED
- Task ID: 20260818-184032-d13c
- Branch: codex/20260818-184032-d13c-ispravit-enobufs-merge-forecast-bolshogo-fayla
- Title: Исправить ENOBUFS merge forecast большого файла
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены предварительное действие и отсечение лишнего: обычные code conflicts классифицируются fail-closed по allowlist до чтения blob; content comparison сохранён только для explicit tsconfig policy path.
- Details: {"applied_at":"2026-08-18 18:48:18"}

## 2026-08-18 20:01:01 — TRIZ_TRIGGER
- Task ID: 20260818-184602-a28b
- Branch: codex/20260818-184602-a28b-ispravit-release-inventory-i-vozvrat-rollback-dr
- Title: Исправить release inventory и возврат rollback drill
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","release","inventory","возврат","rollback","drill","evalspecs","releaserollback","deploy","202608181452releaserollback","deployagent","deployagenttest","releaseagent","releaseagenttest","releasebundle","releasebundletest","releaseproductionadapter","releaseproductionadaptertest","releaserehearsaltest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"rollback"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"rollback"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"rollback"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"}]}}

## 2026-08-18 18:17:39 — TRIZ_TRIGGER
- Task ID: 20260818-181254-f72d
- Branch: codex/20260818-181254-f72d-ispravit-period-replans-contract-dlya-deadline-b
- Title: Исправить period-replans contract для deadline buffer defaults
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","period","replans","contract","deadline","buffer","defaults","contracts","periodreplanstest"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"contract"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"period"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contract"},{"source":"plans/2026-02-23-1601-deploy-conveyor.md","token":"defaults"}]}}

## 2026-08-18 17:51:59 — TRIZ_TRIGGER
- Task ID: 20260818-145015-b83c
- Branch: codex/20260818-145015-b83c-deploy-seyv
- Title: деплой сейв
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["деплой","202608181452releaserollback"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"деплой"},{"source":"plans/2026-02-23-1601-deploy-conveyor.md","token":"деплой"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"деплой"},{"source":"plans/2026-07-27-2230-starter-contracts-systemic-adoption.md","token":"деплой"},{"source":"plans/2026-08-05-1517-business-only-version-conflicts.md","token":"деплой"}]}}

## 2026-08-18 16:55:31 — TRIZ_TRIGGER
- Task ID: 20260818-161432-a330
- Branch: codex/20260818-161432-a330-import-svyazka
- Title: импорт связка
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорт","связка","202608181640timedoctortargetcandidates","designreview","timedoctortargetcandidates","timedoctortargetcandidatesreviewtest","timedoctortargetcandidatesreview"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорт"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорт"}]}}

## 2026-08-18 17:15:23 — TRIZ_TRIGGER
- Task ID: 20260818-161432-a330
- Branch: codex/20260818-161432-a330-import-svyazka
- Title: импорт связка
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорт","связка","trizusagelog","202608181640timedoctortargetcandidates","designreview","timedoctortargetcandidates","timedoctortargetcandidatesreviewtest","timedoctortargetcandidatesreview"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорт"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорт"}]}}

## 2026-08-18 19:32:00 — TRIZ_APPLIED
- Task ID: 20260818-161432-a330
- Branch: codex/20260818-161432-a330-import-svyazka
- Title: импорт связка
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Разделили snapshot-паспорт и live target: сохранили project-wide поиск и canonical ID, добавили fail-closed drift guard, scoped refresh и ленивое построение паспортов без изменения import math.
- Details: {"applied_at":"2026-08-18 19:32:00"}

## 2026-08-18 10:28:31 — TRIZ_TRIGGER
- Task ID: 20260818-093225-37c2
- Branch: codex/20260818-093225-37c2-admin
- Title: admin
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2}}

## 2026-08-18 11:57:20 — TRIZ_TRIGGER
- Task ID: 20260818-093225-37c2
- Branch: codex/20260818-093225-37c2-admin
- Title: admin
- Status: required
- Reasons: qa_repeat_stage, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["admin","ssotmetriccoveragematrix","trizusagelog","importrollback","resourcesafety","contracts","dbmigrationstest","resourcesafetytest","eslintconfig","analytics","bottleneck","keymetricsperformancetest","import","projectimportrollback","timedoctorimportplannertest","timedoctorimportplanner","timedoctorimportreceiptstest","timedoctorimportreceipts","metrics","registry","projectviewstatetest","projectviewstate","reports","periodreportstest","periodreports","resources","resourcecalendartest","resourcecalendar","scenarios","calculateresourcebasedscheduletest"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"resources"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-08-18 12:09:03 — TRIZ_APPLIED
- Task ID: 20260818-103342-2ce5
- Branch: codex/20260818-103342-2ce5-lokalnyy-brauzer
- Title: локальный браузер
- Status: applied
- Reasons: -
- Summary: Разделены qaBrowser и deliveryBrowser; owner-visible success сделан fail-closed по authoritative read-back, а local in-app failure больше не вызывает silent Chrome fallback.
- Details: {"applied_at":"2026-08-18 12:09:03"}

## 2026-08-18 12:09:48 — TRIZ_TRIGGER
- Task ID: 20260818-103342-2ce5
- Branch: codex/20260818-103342-2ce5-lokalnyy-brauzer
- Title: локальный браузер
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["локальный","браузер","codexoperatingplaybook","connectionaccesspolicy","qaplaybook","agents","trizusagelog","evalspecs","browsersurfacerouting","202608181056marshrutizatsiyabrauzeracodex","browsersurfaceroutingtest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"браузер"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-18 14:53:54 — TRIZ_TRIGGER
- Task ID: 20260818-092343-7ea1
- Branch: codex/20260818-092343-7ea1-bagi-importa
- Title: баги импорта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорта","202608181218timedoctorimporttruthfulpreviewsafesave","designreview","timedoctorimporttruthfulpreview","timedoctorimporttruthfulreviewtest","timedoctorimporttruthfulreview"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорта"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорта"},{"source":"plans/2026-04-23-1032-import-vyplat-csv.md","token":"импорта"}]}}

## 2026-08-18 14:59:00 — TRIZ_TRIGGER
- Task ID: 20260818-092343-7ea1
- Branch: codex/20260818-092343-7ea1-bagi-importa
- Title: баги импорта
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорта","trizusagelog","202608181218timedoctorimporttruthfulpreviewsafesave","designreview","timedoctorimporttruthfulpreview","timedoctorimporttruthfulreviewtest","timedoctorimporttruthfulreview"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорта"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорта"},{"source":"plans/2026-04-23-1032-import-vyplat-csv.md","token":"импорта"}]}}

## 2026-08-18 15:55:54 — TRIZ_APPLIED
- Task ID: 20260818-092343-7ea1
- Branch: codex/20260818-092343-7ea1-bagi-importa
- Title: баги импорта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Выравнивание смыслового контракта: frontend и backend теперь сохраняют одинаковую полную planning policy, а exact saved-state hash остаётся строгим системным guard.
- Details: Красный roundtrip contract доказал потерю deadlineBufferMode/deadlineBufferValue; общий backend-нормализатор исправлен, contract/route/task QA и browser Save/Load на 2500 задачах прошли без ослабления assertions.

## 2026-08-18 18:35:15 — TRIZ_APPLIED
- Task ID: 20260818-092343-7ea1
- Branch: codex/20260818-092343-7ea1-bagi-importa
- Title: баги импорта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Разделены source-row identity, дневная persistence-нормализация и lifecycle canonical schedule: входные действия остаются наблюдаемыми, запись агрегируется безопасно, временный snapshot не считается результатом расчёта.
- Details: {"applied_at":"2026-08-18 18:35:15"}

## 2026-08-18 12:25:55 — TRIZ_TRIGGER
- Task ID: 20260813-110043-7430
- Branch: codex/20260813-110043-7430-sqlite
- Title: SQLite
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["sqlite","202608111554artifactdeploysqlitecompaction","pageperformancetest","202608181151largeprojectopenperformance","designreview","projectopenperformance","projectopenperformancereviewtest","projectopenperformancereview"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"sqlite"},{"source":"plans/2026-03-10-1827-shared-task-view-filters.md","token":"sqlite"},{"source":"plans/2026-03-10-1840-task-segments-shared-base.md","token":"sqlite"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"sqlite"},{"source":"plans/2026-03-13-1745-workspace-persistence.md","token":"sqlite"}]}}

## 2026-08-18 15:30:12 — TRIZ_TRIGGER
- Task ID: 20260813-110043-7430
- Branch: codex/20260813-110043-7430-sqlite
- Title: SQLite
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["sqlite","trizusagelog","routes","state","nextconfig","202608111554artifactdeploysqlitecompaction","qadevserver","qae2eisolated","qae2eisolatedtest","components","savedstatesdialogcontroller","pagebudgetuitest","pageperformancetest","calculation","projectcalculationstatetest","projectcalculationstate","tsconfig","contracts","statesectionstest","202608181151largeprojectopenperformance","designreview","projectopenperformance","apiprojectstatesectionstest","projectcalculationtest","projectcalculation","projectopenperformancereviewtest","projectopenperformancereview","gantt","rowvirtualizationtest","rowvirtualization"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"state"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"sqlite"}]}}

## 2026-08-18 17:32:52 — TRIZ_APPLIED
- Task ID: 20260813-110043-7430
- Branch: codex/20260813-110043-7430-sqlite
- Title: SQLite
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Вынесение и разделение во времени: тяжёлый schedule/allocation перенесён в worker, shell, sections и viewport готовятся поэтапно, а revision-aware controller принимает только актуальный snapshot при единой канонической математике; state-section и planning-policy контракты выровнены после синхронизации.
- Details: {"applied_at":"2026-08-18 17:32:52"}

## 2026-08-18 09:45:17 — TRIZ_TRIGGER
- Task ID: 20260818-091745-2613
- Branch: codex/20260818-091745-2613-plan-kpi
- Title: plan KPI
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["output","playwright","manualplancurrentplanningbottomdesktop","manualplancurrentplanningdesktop","202608180931ruchnayafiksatsiyaplanakpi","designreview","manualpmplan","manualpmplanreviewtest","manualpmplanreview"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"playwright"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"playwright"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"playwright"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"playwright"},{"source":"plans/2026-03-11-1324-critical-path-visual-toggle.md","token":"playwright"}]}}

## 2026-08-18 09:53:50 — TRIZ_APPLIED
- Task ID: 20260818-091745-2613
- Branch: codex/20260818-091745-2613-plan-kpi
- Title: plan KPI
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Battle-route: разделили простой PM confirm и внутренний governance; readonly summary плюс одна атомарная запись переиспользуют immutable pm_plan_versions, отдельная manual KPI сущность отклонена.
- Details: {"route":"battle","contradiction":"PM needs one simple confirmation while governance needs validated immutable and auditable state transitions.","principles":["separation by structure and time","preliminary action","intermediary","trimming and existing resources"],"verification":"contract read-back, revision and idempotency guards, KPI source check, deterministic QA, browser oracle","fallback":"automatic replan remains unchanged; material year scope drift returns to owner"}

## 2026-08-18 11:25:07 — TRIZ_TRIGGER
- Task ID: 20260818-091745-2613
- Branch: codex/20260818-091745-2613-plan-kpi
- Title: plan KPI
- Status: applied
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["trizusagelog","routes","pmplans","components","periodplanningpanel","pmkpipanelpresentationtest","pmkpipanel","pmplangovernancepanel","periodplanning","draftstoragetest","draftstorage","types","vitestconfig","manualpmplan","contracts","manualpmplantest","202608180931ruchnayafiksatsiyaplanakpi","manualpmplandialogtest","manualpmplandialog","designreview","manualpmplanreviewtest","manualpmplanreview"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"types"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-08-17 12:04:49 — TRIZ_TRIGGER
- Task ID: 20260817-104915-1288
- Branch: codex/20260817-104915-1288-kpi-project-manager
- Title: KPI project manager
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["project","manager","components","periodplanningpaneltest","apihttpmethodfallbacktest","periodplanning","calculateperiodplanpreviewtest","projectplanningpolicytest","projectplanningpolicy","schedule","projectmetricenvelopetest","recalculateproject","types"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"project"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"project"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"project"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"project"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"project"}]}}

## 2026-08-13 13:14:02 — TRIZ_APPLIED
- Task ID: 20260813-122742-fd15
- Branch: codex/20260813-122742-fd15-composed-merge-cleanup-proof
- Title: Composed merge cleanup proof
- Status: applied
- Reasons: -
- Summary: Устранено противоречие между строгой direct-blob эквивалентностью и безопасным cleanup штатного composed merge: proof вынесен в отдельный non-deleting режим, запечатывает exact Git tree/path/QA/state/history evidence и повторно проверяется обычным cleanup.
- Details: {"applied_at":"2026-08-13 13:14:02"}

## 2026-08-13 13:14:59 — TRIZ_TRIGGER
- Task ID: 20260813-122742-fd15
- Branch: codex/20260813-122742-fd15-composed-merge-cleanup-proof
- Title: Composed merge cleanup proof
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["composed","merge","cleanup","proof","qaplaybook","agents","trizusagelog","worktreefinishcore","worktreefinishcoretest","evalspecs","composedcleanmergecleanup","worktreecomposedcleanmerge","worktreecomposedcleanmergetest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-13 09:44:14 — TRIZ_TRIGGER
- Task ID: 20260813-092458-e982
- Branch: codex/20260813-092458-e982-bagi
- Title: баги
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2}}

## 2026-08-13 09:50:01 — TRIZ_APPLIED
- Task ID: 20260813-092458-e982
- Branch: codex/20260813-092458-e982-bagi
- Title: баги
- Status: applied
- Reasons: cross_module_conflict
- Summary: Разделить выбор по контексту: текущий курс показывать первым, другие курсы раскрывать по запросу; не смешивать structural order с dependency order, сохранять ID-связи и проверять циклы.
- Details: {"contradiction":"минимум шума vs межкурсовая гибкость","separation":"по контексту выбора","invariant":"structural order не является dependency order","validation":"stable ID + cycle guard"}

## 2026-08-13 10:33:43 — TRIZ_TRIGGER
- Task ID: 20260813-092458-e982
- Branch: codex/20260813-092458-e982-bagi
- Title: баги
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["trizusagelog","components","scenariodependencypickertest","scenariodependencypicker","designreview","scenariodependencypickerreviewtest","scenariodependencypickerreview","scenarios"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-08-13 11:10:11 — TRIZ_APPLIED
- Task ID: 20260813-092746-38b1
- Branch: codex/20260813-092746-38b1-konflikt-versiy-bag
- Title: конфликт версий баг
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Устранили противоречие между атомарным переносом сценария и строгой optimistic locking: сериализовали pending autosave до transfer, перенесли state + version + baseline в одну транзакцию и закрепили инвариант contract, parity и browser guards без ослабления 409 для реальных внешних конфликтов.
- Details: {"applied_at":"2026-08-13 11:10:11"}

## 2026-08-12 12:22:33 — TRIZ_TRIGGER
- Task ID: 20260812-112151-eaac
- Branch: codex/20260812-112151-eaac-bagi
- Title: баги
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["pagessotpresentationtest","calculation","projectdatafreshnesstest","projectdatafreshness","prsmokespec"],"matches":[{"source":"plans/2026-04-22-1511-timeline-budget.md","token":"calculation"},{"source":"plans/2026-05-18-1206-planirovanie-perioda.md","token":"calculation"},{"source":"plans/2026-07-29-1604-budget-import-actual-history.md","token":"calculation"},{"source":"plans/2026-07-29-1618-pm-weekly-kpi-ssot.md","token":"calculation"},{"source":"plans/2026-07-29-1627-key-metrics-manual-refresh-plan-fact.md","token":"calculation"}]}}

## 2026-08-12 14:47:31 — TRIZ_APPLIED
- Task ID: 20260812-144400-1f4d
- Branch: codex/20260812-144400-1f4d-ispravit-enobufs-successor-cleanup-dlya-bolshih
- Title: Исправить ENOBUFS successor cleanup для больших binary diff
- Status: applied
- Reasons: -
- Summary: Противоречие между полным binary-proof и ограниченным spawnSync-буфером разрешено на общем successor-equivalence seam: явный 64 MiB Git buffer сохраняет строгую проверку без обхода, а детерминированный large-binary regression test предотвращает повторение.
- Details: {"applied_at":"2026-08-12 14:47:31"}

## 2026-08-12 14:48:17 — TRIZ_TRIGGER
- Task ID: 20260812-144400-1f4d
- Branch: codex/20260812-144400-1f4d-ispravit-enobufs-successor-cleanup-dlya-bolshih
- Title: Исправить ENOBUFS successor cleanup для больших binary diff
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","enobufs","successor","cleanup","больших","binary","trizusagelog","worktreesuccessorequivalence","worktreesuccessorequivalencetest"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"больших"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"successor"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"cleanup"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"cleanup"}]}}

## 2026-08-12 10:02:06 — TRIZ_TRIGGER
- Task ID: 20260812-095617-1ebf
- Branch: codex/20260812-095617-1ebf-ispravit-qa-nightly-calculateschedule-perf-regre
- Title: Исправить QA Nightly calculateSchedule perf regression
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","nightly","calculateschedule","regression","qaimplementationlog","schedule","datestest","dates"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"schedule"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"schedule"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"schedule"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"calculateschedule"}]}}

## 2026-08-12 10:03:04 — TRIZ_APPLIED
- Task ID: 20260812-095617-1ebf
- Branch: codex/20260812-095617-1ebf-ispravit-qa-nightly-calculateschedule-perf-regre
- Title: Исправить QA Nightly calculateSchedule perf regression
- Status: applied
- Reasons: historical_recurrence
- Summary: Разделение по времени выполнения: project-date нормализуется один раз на публичной границе, а внутренние scheduler loops используют уже нормализованную UTC-noon дату; сохранены date-only semantics и прежние perf/security thresholds.
- Details: {"applied_at":"2026-08-12 10:03:04"}

## 2026-08-11 16:59:32 — TRIZ_TRIGGER
- Task ID: 20260811-162909-13d2
- Branch: codex/20260811-162909-13d2-integratsiya-nezakommichennyh-izmeneniy-planbase
- Title: Интеграция незакоммиченных изменений planbaseline
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["интеграция","незакоммиченных","изменений","planbaseline","evalspecs","featurehandoffstandard","templates","ganttbbfeaturepmhandofftemplate","projectplanningpolicy","reportingcalendar","periodplans","pmkpi","routes","pmplans","contracts","periodplanstest","periodreplanstest","pmkpitest","pmplanversionstest","projectplanningpolicytest","reportingcalendartest","output","ganttbbperiodplanningpmhandoff","ganttbbwipcausalpreviewpmhandoff","obucheniepmkpiiversiiplanov","planplanirovanieperiodapreview20260731","planpmkpiineizmenyaemyeversii20260729","playwright","periodplanningcausaldetails390","periodplanningcausaldetailsdesktop"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"изменений"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"изменений"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"изменений"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"playwright"},{"source":"plans/2026-02-20-1502-unignore-docs-gitignore.md","token":"изменений"}]}}

## 2026-08-11 17:31:24 — TRIZ_APPLIED
- Task ID: 20260811-162909-13d2
- Branch: codex/20260811-162909-13d2-integratsiya-nezakommichennyh-izmeneniy-planbase
- Title: Интеграция незакоммиченных изменений planbaseline
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Противоречия разрешены через SSOT и разделение слоёв: сохранён более новый прямой Gantt-toolbar без пустого «Ещё», устаревший E2E-oracle синхронизирован; модалки сохранений портализированы в body вместо повышения всего header; календарные даты сведены к projectTimeZone/canonical noon, а planningPolicy сохраняет fail-closed optimistic-lock контракты.
- Details: {"applied_at":"2026-08-11 17:31:24"}

## 2026-08-11 16:52:45 — TRIZ_TRIGGER
- Task ID: 20260811-164539-7d34
- Branch: codex/20260811-164539-7d34-private-ci-image-artifact-fallback-dlya-producti
- Title: Private CI image artifact fallback для production deploy
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["private","image","artifact","fallback","production","deploy","workflows","backendimage","coderules","evalspecs","artifactonlydeploy","qaplaybook","agents","readme","202608111554artifactdeploysqlitecompaction","backendimageworkflowtest","deployagent","deployagenttest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"fallback"}]}}

## 2026-08-11 16:52:56 — TRIZ_APPLIED
- Task ID: 20260811-164539-7d34
- Branch: codex/20260811-164539-7d34-private-ci-image-artifact-fallback-dlya-producti
- Title: Private CI image artifact fallback для production deploy
- Status: applied
- Reasons: historical_recurrence
- Summary: Применён принцип 24 — посредник: private exact-SHA Actions artifact доставляет заранее собранный image из CI на production без registry credential; SHA-256, OCI revision и image ID проверяются до runtime switch.
- Details: {"applied_at":"2026-08-11 16:52:56"}

## 2026-08-11 16:15:20 — TRIZ_TRIGGER
- Task ID: 20260811-155326-5cd2
- Branch: codex/20260811-155326-5cd2-artifact-only-deploy-i-bezopasnoe-uplotnenie-sql
- Title: Artifact-only deploy и безопасное уплотнение SQLite
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["artifact","deploy","безопасное","уплотнение","sqlite","coderules","qaplaybook","agents","readme","dbcli","dbmaintenance","contracts","savedstateperformancetest","package","dbmaintenancetest","dbprodagent","dbprodagenttest","deployagent","deployagenttest","packagescriptstest","workflows","backendimage","evalspecs","artifactonlydeploy","dockercomposeprod","202608111554artifactdeploysqlitecompaction","backendimageworkflowtest","dbclimaintenancetest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-11 16:35:06 — TRIZ_APPLIED
- Task ID: 20260811-155326-5cd2
- Branch: codex/20260811-155326-5cd2-artifact-only-deploy-i-bezopasnoe-uplotnenie-sql
- Title: Artifact-only deploy и безопасное уплотнение SQLite
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены принципы 10, 2, 24 и 13: backend заранее собирается в exact-SHA image вне production; SQLite уплотняется только в проверенный отдельный candidate с manifest parity и сохранённым rollback.
- Details: {"applied_at":"2026-08-11 16:35:06"}

## 2026-08-10 17:35:14 — TRIZ_TRIGGER
- Task ID: 20260810-151106-16f4
- Branch: codex/20260810-151106-16f4-bagi
- Title: баги
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["reportingcalendar","pmkpi","routes","pmplans","snapshots","contracts","pmkpitest","pmplanversionstest","responsecompressiontest","savedstateroutestest","package","packagescriptstest","qae2eisolated","qae2eisolatedtest","components","calendarpopover","inlinedatepicker","pmkpipanel","pagebudgetuitest","pageperformancetest","pagessotpresentationtest","analytics","keymetricsperformancetest","keymetricstest","keymetrics","apihttpmethodfallbacktest","apisavedstatestest","apisnapshotserializationtest","budget","paymentreconciliationtest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"}]}}

## 2026-08-10 18:11:47 — TRIZ_TRIGGER
- Task ID: 20260810-151106-16f4
- Branch: codex/20260810-151106-16f4-bagi
- Title: баги
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["trizusagelog","reportingcalendar","pmkpi","routes","pmplans","snapshots","contracts","pmkpitest","pmplanversionstest","responsecompressiontest","savedstateroutestest","package","packagescriptstest","qae2eisolated","qae2eisolatedtest","components","calendarpopover","inlinedatepicker","pmkpipanel","pagebudgetuitest","pageperformancetest","pagessotpresentationtest","analytics","keymetricsperformancetest","keymetricstest","keymetrics","apihttpmethodfallbacktest","apisavedstatestest","apisnapshotserializationtest","budget"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"}]}}

## 2026-08-10 13:57:01 — TRIZ_TRIGGER
- Task ID: 20260810-134620-358f
- Branch: codex/20260810-134620-358f-bezopasnoe-udalenie-nenuzhnyh-worktree
- Title: Безопасное удаление ненужных worktree
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["безопасное","удаление","ненужных","worktree","evalspecs","worktreefinishsafety","qaplaybook","agents","package","worktreeabandon","worktreeabandontest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-10 10:21:07 — TRIZ_TRIGGER
- Task ID: 20260810-100749-3b10
- Branch: codex/20260810-100749-3b10-bag-ui
- Title: баг UI
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["designreview","implementationprompt","groupdeletelayer","groupdeletelayerreviewtest","groupdeletelayerreview"],"matches":[{"source":"plans/2026-08-04-1617-epic-assignee-replacement.md","token":"implementationprompt"}]}}

## 2026-08-10 11:09:50 — TRIZ_APPLIED
- Task ID: 20260810-100749-3b10
- Branch: codex/20260810-100749-3b10-bag-ui
- Title: баг UI
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделили Gantt-слои 0–55 и destructive modal-layer 1400: overlay удаления группы использует общий Gantt modal-инвариант выше sticky header без изменения трёх destructive-flow сценариев; regression guard фиксирует порядок слоёв.
- Details: {"applied_at":"2026-08-10 11:09:50"}

## 2026-08-10 11:02:32 — TRIZ_TRIGGER
- Task ID: 20260810-105802-3da1
- Branch: codex/20260810-105802-3da1-ispravit-qa-nightly-nanoid-security-advisory
- Title: Исправить QA Nightly nanoid security advisory
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","nightly","nanoid","security","advisory","packagelock"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"security"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"security"},{"source":"plans/2026-03-13-1225-security-governance.md","token":"security"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"security"}]}}

## 2026-08-10 11:04:50 — TRIZ_APPLIED
- Task ID: 20260810-105802-3da1
- Branch: codex/20260810-105802-3da1-ispravit-qa-nightly-nanoid-security-advisory
- Title: Исправить QA Nightly nanoid security advisory
- Status: applied
- Reasons: historical_recurrence
- Summary: Separation by condition: обновлён только semver-совместимый leaf lockfile node nanoid внутри postcss range; parent dependency, product code и fail-closed security gate сохранены, clean graph read-back и полный QA подтвердили результат.
- Details: {"applied_at":"2026-08-10 11:04:50"}

## 2026-08-07 10:17:34 — TRIZ_TRIGGER
- Task ID: 20260807-101311-8139
- Branch: codex/20260807-101311-8139-ispravit-qa-nightly-js-yaml-advisory
- Title: Исправить QA Nightly js-yaml advisory
- Status: required
- Reasons: historical_recurrence
- Summary: Новый js-yaml advisory повторил класс nightly security drift в транзитивном dev/tooling graph.
- Details: {"advisory":"GHSA-5p4m-2wfm-xmqj","path":"eslint/@eslint/eslintrc/js-yaml","baseline":{"version":"4.3.0","high":1,"critical":0}}

## 2026-08-07 10:17:34 — TRIZ_APPLIED
- Task ID: 20260807-101311-8139
- Branch: codex/20260807-101311-8139-ispravit-qa-nightly-js-yaml-advisory
- Title: Исправить QA Nightly js-yaml advisory
- Status: applied
- Reasons: historical_recurrence
- Summary: Separation by condition сохранило неизменными dependency contract и security policy: обновлён только совместимый lockfile node, а clean install и runtime read-back подтвердили patched graph до полного QA.
- Details: {"advisory":"GHSA-5p4m-2wfm-xmqj","from":"4.3.0","to":"4.3.1","verification":["clean npm ci","npm ls js-yaml --all","qa:security","qa:nightly","qa:agent"]}

## 2026-08-07 10:19:33 — TRIZ_TRIGGER
- Task ID: 20260807-101311-8139
- Branch: codex/20260807-101311-8139-ispravit-qa-nightly-js-yaml-advisory
- Title: Исправить QA Nightly js-yaml advisory
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","nightly","advisory","codexmemory","qaimplementationlog","trizusagelog","packagelock"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-06-05-1341-td-slides-match.md","token":"исправить"},{"source":"plans/2026-07-27-2230-starter-contracts-systemic-adoption.md","token":"исправить"},{"source":"plans/2026-07-29-1618-pm-weekly-kpi-ssot.md","token":"исправить"},{"source":"plans/2026-07-29-1715-pm-kpi-plan-baseline.md","token":"исправить"}]}}

## 2026-08-05 14:53:12 — TRIZ_TRIGGER
- Task ID: 20260805-141938-1038
- Branch: codex/20260805-141938-1038-srez-byudzheta
- Title: срез бюджета
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["бюджета","designreview","logoutscope","logoutscopereviewtest","logoutscopereview"],"matches":[{"source":"plans/2026-04-22-1313-scenario-budget-deadline.md","token":"бюджета"},{"source":"plans/2026-04-22-1511-timeline-budget.md","token":"бюджета"},{"source":"plans/2026-04-23-1032-import-vyplat-csv.md","token":"бюджета"},{"source":"plans/2026-04-29-1159-scenario-budget-deadline-optimization.md","token":"бюджета"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"бюджета"}]}}

## 2026-08-06 10:54:51 — TRIZ_APPLIED
- Task ID: 20260805-141938-1038
- Branch: codex/20260805-141938-1038-srez-byudzheta
- Title: срез бюджета
- Status: applied
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Применено разделение по условию и времени: финансовые расчёты вынесены в общие pure helpers, история отделена от активного интервала, а редактирование и выход показываются только в нужном контексте; инварианты закреплены unit и browser guards.
- Details: {"applied_at":"2026-08-06 10:54:51"}

## 2026-08-04 17:05:16 — TRIZ_TRIGGER
- Task ID: 20260804-155949-b2e6
- Branch: codex/20260804-155949-b2e6-stuff-new
- Title: stuff new
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2}}

## 2026-08-04 17:57:59 — TRIZ_TRIGGER
- Task ID: 20260804-155949-b2e6
- Branch: codex/20260804-155949-b2e6-stuff-new
- Title: stuff new
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["stuff","trizusagelog","routes","state","contracts","dbmigrationstest","routeparitytest","pagessotpresentationtest","designreview","implementationprompt","import","paymentimportplanner","timedoctorimportplannertest","timedoctorimportplanner","namematchtest","namematch","types","resourcesafety","dbresourcesafetytest","resourcesafetytest","resourcesafetyreviewtest","resourcesafetyreview"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"state"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"types"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"state"}]}}

## 2026-08-04 18:04:24 — TRIZ_APPLIED
- Task ID: 20260804-155949-b2e6
- Branch: codex/20260804-155949-b2e6-stuff-new
- Title: stuff new
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применено разделение по условию и во времени: hard delete разрешён только при нулевых бизнес-связях после повторного server preflight; связанные карточки сохраняют историю через merge или деактивацию, а order-independent identity resolver и aliases предотвращают повторное создание дублей.
- Details: {"applied_at":"2026-08-04 18:04:24","verification":["npm run qa:agent","qa:smoke:pr","desktop browser oracle","390px browser oracle"]}

## 2026-08-04 16:31:32 — TRIZ_TRIGGER
- Task ID: 20260804-152832-fc42
- Branch: codex/20260804-152832-fc42-change-stuff
- Title: change stuff
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["stuff","coderules","codexoperatingplaybook","evalspecs","defaultgoalloop","implementationnotes","superpowersrouting","projectcontext","agents","codexmemory","template","worktreeledger","plantemplatetest","productfeatureplanning","202608041558productfeatureplanning","202608041617epicassigneereplacement","featuretemplate"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-04 16:43:14 — TRIZ_TRIGGER
- Task ID: 20260804-152832-fc42
- Branch: codex/20260804-152832-fc42-change-stuff
- Title: change stuff
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["stuff","coderules","codexoperatingplaybook","evalspecs","defaultgoalloop","implementationnotes","superpowersrouting","projectcontext","agents","codexmemory","trizusagelog","template","worktreeledger","designreview","implementationprompt","plantemplatetest","tsconfig","productfeatureplanning","202608041558productfeatureplanning","202608041617epicassigneereplacement","featuretemplate","epicassigneereplacement","epicassigneereplacementreviewtest","epicassigneereplacementreview"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-04 18:03:37 — TRIZ_APPLIED
- Task ID: 20260804-152832-fc42
- Branch: codex/20260804-152832-fc42-change-stuff
- Title: change stuff
- Status: applied
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Разделили будущий план и исторический факт: preview классифицирует безопасные назначения, done/fact/Time Doctor и конфликты пропускаются; fingerprint блокирует устаревшее применение, а точная немедленная отмена возвращает только затронутый срез.
- Details: {"applied_at":"2026-08-04 18:03:37"}

## 2026-08-04 15:37:57 — TRIZ_TRIGGER
- Task ID: 20260804-100018-4f73
- Branch: codex/20260804-100018-4f73-ispravit-qa-nightly-selector-sozdaniya-proekta
- Title: Исправить QA Nightly selector создания проекта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["исправить","nightly","selector","создания","проекта","helpers","nightlyfullspec","e2eselectorcontracttest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"selector"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"создания"}]}}

## 2026-08-04 15:39:05 — TRIZ_APPLIED
- Task ID: 20260804-100018-4f73
- Branch: codex/20260804-100018-4f73-ispravit-qa-nightly-selector-sozdaniya-proekta
- Title: Исправить QA Nightly selector создания проекта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применено разделение по контексту: selectors ограничены точным dialog и exact accessible name на общем Playwright helper; regression guard запрещает возврат к unscoped locator и first-visible обходу.
- Details: {"applied_at":"2026-08-04 15:39:05"}

## 2026-08-04 16:10:47 — TRIZ_TRIGGER
- Task ID: 20260804-152850-eb4d
- Branch: codex/20260804-152850-eb4d-bug-import
- Title: bug import
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["import","coderules","codexoperatingplaybook","evalspecs","adaptivesubagentworkflow","subagentworkflow","agents","plantemplatetest","designreview","importtaskname","timedoctortasknamereviewtest","timedoctortasknamereview"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-04 16:17:56 — TRIZ_APPLIED
- Task ID: 20260804-152850-eb4d
- Branch: codex/20260804-152850-eb4d-bug-import
- Title: bug import
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделены display name, group name и legacy match aliases: новая задача должна сохранять номер и название без синтетического `Курс`, а `Курс …` остаётся только у группы и в backward-compatible ключах поиска.
- Details: История показала повторное смешение presentation и matching: canonical title-rule одновременно формировал пользовательское имя, group hint и ключи совместимости. Выбран shared title-rule seam с prefix-free canonicalTaskName и явными aliases для prefix-free, `Курс …` и raw `Ст. 1 К…`; UI-only replace и переименование существующих задач исключены.

## 2026-07-31 16:35:54 — TRIZ_TRIGGER
- Task ID: 20260731-160442-a539
- Branch: codex/20260731-160442-a539-ui
- Title: UI
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["uidesigncode","skills","betteraccessibility","bettercolors","betterinterface","betterlayout","bettertypography","betterui","betterwriting","jakubkrehelinterfaceskillsprovenance","evalspecs","interfaceskillsrouting","designreview"],"matches":[{"source":"Docs/qa-implementation-log.md","token":"skills"}]}}

## 2026-07-31 16:42:20 — TRIZ_APPLIED
- Task ID: 20260731-160442-a539
- Branch: codex/20260731-160442-a539-ui
- Title: UI
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделение по системе и условию: внешние interface-скиллы работают как advisory-аудит в изолированном /design-review, а рабочий UI меняется только после выбора владельца; применены segmentation и local quality без новой UI-библиотеки.
- Details: {"contradiction":"Методика должна влиять на решения, но не должна самовольно менять рабочий интерфейс.","resources":["existing Next route","local UI Design Code","native controls","localStorage","browser evidence"],"newRisk":"review route can drift from working UI","guard":"source evidence, pinned revision, explicit owner opt-in, no automatic implementation","verification":"qa:agent PASS; smoke 25 passed; browser oracle PASS"}

## 2026-08-03 16:58:08 — TRIZ_TRIGGER
- Task ID: 20260803-164409-1911
- Branch: codex/20260803-164409-1911-gantt-subagent-adoption-parity
- Title: Gantt subagent adoption parity
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["gantt","subagent","adoption","parity","starterruleadoptions","worktreefinishcoreintegrationtest","plantemplatetest","20260803ganttsubagentadoptionparity"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"gantt"}]}}

## 2026-08-03 16:20:29 — TRIZ_TRIGGER
- Task ID: 20260803-154109-a853
- Branch: codex/20260803-154109-a853-unified-subagent-governance
- Title: unified subagent governance
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["unified","subagent","governance","coderules","contexthygiene","evalspecs","adaptivesubagentworkflow","qaplaybook","starterruleregistry","subagentworkflow","agents","claude","codexmemory","readme","bugfixtemplate","template","plantemplatetest","20260803unifiedsubagentgovernance"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"governance"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"governance"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-08-03 16:20:46 — TRIZ_APPLIED
- Task ID: 20260803-154109-a853
- Branch: codex/20260803-154109-a853-unified-subagent-governance
- Title: unified subagent governance
- Status: applied
- Reasons: historical_recurrence
- Summary: Объединили legacy read-only и adaptive contracts в один fail-closed workflow; reusable frozen contract проверяется per-project assertions, а shared/live/finish stages остаются sequential.
- Details: {"applied_at":"2026-08-03 16:20:46"}

## 2026-08-03 16:21:18 — TRIZ_APPLIED
- Task ID: 20260803-154109-a853
- Branch: codex/20260803-154109-a853-unified-subagent-governance
- Title: unified subagent governance
- Status: applied
- Reasons: historical_recurrence
- Summary: Объединили legacy read-only и adaptive contracts в один fail-closed workflow; frozen reusable contract проверяется project-owned assertions, а shared/live/finish stages остаются sequential.
- Details: {"applied_at":"2026-08-03 16:21:18"}

## 2026-08-03 15:43:28 — TRIZ_TRIGGER
- Task ID: 20260803-130138-dd6e
- Branch: codex/20260803-130138-dd6e-import-cash
- Title: import cash
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["import","pagebudgetuitest","pagessotpresentationtest","paymentimportplannertest","paymentimportplanner","prsmokespec"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"import"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"import"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"import"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"import"}]}}

## 2026-08-03 15:43:43 — TRIZ_APPLIED
- Task ID: 20260803-130138-dd6e
- Branch: codex/20260803-130138-dd6e-import-cash
- Title: Непрерывный импорт выплат после применения справочников
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Стабильный raw CSV и решения пользователя отделены от derived preview; после master-data-only пересчитывается только preview, а раздельное подтверждение выплат и history contract сохраняются.
- Details: {"contradiction":"preview нужно обновить после изменения справочников, но источник и решения нельзя терять","principles":["separation in parts","dynamics","feedback","continuity"],"rejected":["combined auto-apply","persistent import draft","second file chooser"],"verification":["focused unit and UI 44 passed","targeted Chromium 1 passed","task qa agent PASS","Chromium 25 passed 3 skipped"]}

## 2026-08-03 15:57:05 — TRIZ_APPLIED
- Task ID: 20260803-130138-dd6e
- Branch: codex/20260803-130138-dd6e-import-cash
- Title: import cash
- Status: applied
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Stable raw CSV and user decisions are separated from derived preview; after master-data-only only preview is rebuilt, while payment and history confirmation remain explicit.
- Details: {"applied_at":"2026-08-03 15:57:05"}

## 2026-07-31 17:05:32 — TRIZ_APPLIED
- Task ID: 20260731-165839-ca9c
- Branch: codex/20260731-165839-ca9c-idempotentnyy-resume-rewritten-successor-cleanup
- Title: идемпотентный resume rewritten successor cleanup
- Status: applied
- Reasons: -
- Summary: Разделили sealed local-only backup и lint scope; полные successor task ranges отделены от покрытия исходных путей
- Details: {"applied_at":"2026-07-31 17:05:32"}

## 2026-07-31 17:06:03 — TRIZ_TRIGGER
- Task ID: 20260731-165839-ca9c
- Branch: codex/20260731-165839-ca9c-idempotentnyy-resume-rewritten-successor-cleanup
- Title: идемпотентный resume rewritten successor cleanup
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["идемпотентный","resume","rewritten","successor","cleanup","evalspecs","successorawareworktreecleanup","qaplaybook","trizusagelog","eslintconfig","worktreefinishcore","worktreefinishcoretest","worktreerewrittensuccessorlineage","worktreerewrittensuccessorlineagetest"],"matches":[{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"successor"},{"source":"plans/2026-02-23-1601-deploy-conveyor.md","token":"resume"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"cleanup"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"resume"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"cleanup"}]}}

## 2026-07-31 16:31:00 — TRIZ_APPLIED
- Task ID: 20260731-161557-7ab0
- Branch: codex/20260731-161557-7ab0-successor-lineage-dlya-perepisannogo-importa
- Title: successor-lineage для переписанного импорта
- Status: applied
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Применено разделение по условию: ordinary ancestry/equivalence gate оставлен строгим, а conflict-resolved перенос получил отдельный manifest-based supersession gate с результатом `superseded_verified`, двумя acceptance-прогонами и теми же inventory/pre-post барьерами.
- Details: {"originalTaskId":"20260729-161955-fe79","successorTaskId":"20260731-125136-ae01","proof":"38/38 functional paths","negativeGuards":["state/main drift","incomplete coverage","undeclared mutation","custom merge resolution","missing runtime provenance"]}

## 2026-07-31 16:32:54 — TRIZ_APPLIED
- Task ID: 20260731-161557-7ab0
- Branch: codex/20260731-161557-7ab0-successor-lineage-dlya-perepisannogo-importa
- Title: successor-lineage для переписанного импорта
- Status: applied
- Reasons: -
- Summary: Применено разделение по условию: строгий ancestry cleanup сохранён, а conflict-resolved перенос получил отдельный manifest-based supersession gate с immutable provenance, двумя acceptance-прогонами и теми же inventory/pre-post барьерами.
- Details: {"applied_at":"2026-07-31 16:32:54"}

## 2026-07-31 16:33:32 — TRIZ_TRIGGER
- Task ID: 20260731-161557-7ab0
- Branch: codex/20260731-161557-7ab0-successor-lineage-dlya-perepisannogo-importa
- Title: successor-lineage для переписанного импорта
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["successor","lineage","переписанного","импорта","coderules","evalspecs","successorawareworktreecleanup","qaplaybook","agents","codexmemory","qaimplementationlog","trizusagelog","worktreefinishcore","worktreefinishcoretest","worktreerewrittensuccessorlineage","worktreerewrittensuccessorlineagetest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-07-31 12:57:56 — TRIZ_TRIGGER
- Task ID: 20260731-125136-ae01
- Branch: codex/20260731-125136-ae01-integratsiya-bezopasnogo-otkata-importa
- Title: интеграция безопасного отката импорта
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["интеграция","безопасного","отката","импорта"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"отката"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"отката"},{"source":"plans/2026-02-20-1502-unignore-docs-gitignore.md","token":"отката"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"отката"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"отката"}]}}

## 2026-07-31 13:10:53 — TRIZ_APPLIED
- Task ID: 20260731-125136-ae01
- Branch: codex/20260731-125136-ae01-integratsiya-bezopasnogo-otkata-importa
- Title: интеграция безопасного отката импорта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Сегментация по состоянию сохранила строгий блокер для нерешённых строк и разрешила подтверждение только для уже валидного решения «создать новую задачу» с непустым нормализованным названием; production-логика не ослаблялась, устаревшее smoke-ожидание синхронизировано с действующим контрактом.
- Details: {"situation":"personal Time Doctor preview already selected create-new with a non-empty normalized title","task":"preserve unresolved-row safety while accepting valid create-new decisions","action":"reuse the shared row-decision invariant and update only the stale browser oracle","result":"targeted 1/1 and full 25 passed / 3 skipped","guards":["named unresolved-row footer blocker","arbitrary non-empty task title","valid create-new preview"]}

## 2026-07-31 11:43:54 — TRIZ_APPLIED
- Task ID: 20260731-104944-afba
- Branch: codex/20260731-104944-afba-td-token
- Title: TD token
- Status: applied
- Reasons: historical_recurrence
- Summary: Разделены provisioning и rollout: канонический Time Doctor crypto-validator проверяет server capability до остановки backend; тесты фиксируют fail-closed порядок и отсутствие frontend шага при ошибке.
- Details: {"applied_at":"2026-07-31 11:43:54"}

## 2026-07-31 10:33:47 — TRIZ_TRIGGER
- Task ID: 20260731-101954-9d99
- Branch: codex/20260731-101954-9d99-double-epic
- Title: double epic
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["double","gantt","epiccreationtest","epiccreation"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"gantt"}]}}

## 2026-07-31 10:35:00 — TRIZ_APPLIED
- Task ID: 20260731-101954-9d99
- Branch: codex/20260731-101954-9d99-double-epic
- Title: Устранить накопительное дублирование номера при копировании эпика
- Status: applied
- Reasons: historical_recurrence
- Summary: Верхнее поле номера закреплено как единственный источник; общий helper снимает предыдущий ведущий draft-префикс перед применением нового и сохраняет описательную часть названия.
- Details: {"principles":["24: посредник","2: вынесение","10: предварительное действие"],"verification":["focused unit 23/23","full QA 945 tests","browser 21 tasks","console errors 0"]}

## 2026-07-31 10:41:00 — TRIZ_APPLIED
- Task ID: 20260731-101954-9d99
- Branch: codex/20260731-101954-9d99-double-epic
- Title: Разрешить выбор одного исполнителя копии из нескольких исполнителей источника
- Status: applied
- Reasons: historical_recurrence
- Summary: Валидация разделена по состояниям: fingerprint сохраняет неизменность multi-assignee источника, а итоговый draft создаёт копию ровно с одним явно выбранным исполнителем.
- Details: {"principles":["1: сегментация","24: посредник","3: локальное качество"],"verification":["focused unit 23/23","isolated browser smoke 1/1","Save/Load PASS","full QA 945 tests"]}

## 2026-07-31 11:05:03 — TRIZ_APPLIED
- Task ID: 20260731-101954-9d99
- Branch: codex/20260731-101954-9d99-double-epic
- Title: double epic
- Status: applied
- Reasons: historical_recurrence
- Summary: Разделены source snapshot и target draft: верхний номер заменяет предыдущий префикс, multi-assignee источник допускается, копия получает одного выбранного исполнителя; регрессии закреплены unit и isolated browser smoke.
- Details: {"applied_at":"2026-07-31 11:05:03"}

## 2026-07-31 11:42:02 — TRIZ_TRIGGER
- Task ID: 20260731-104944-afba
- Branch: codex/20260731-104944-afba-td-token
- Title: TD token
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["token","deploy","deployagent","deployagenttest"],"matches":[{"source":"plans/2026-02-23-1601-deploy-conveyor.md","token":"deploy"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"deploy"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"token"},{"source":"plans/2026-05-05-1204-linear-orchestrator.md","token":"token"},{"source":"plans/2026-05-27-1153-openai-codex-rules-audit.md","token":"deploy"}]}}

## 2026-07-30 11:56:46 — TRIZ_TRIGGER
- Task ID: 20260729-175822-affe
- Branch: codex/20260729-175822-affe-save-db
- Title: save DB
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["package","routes","snapshots","contracts","dbmigrationstest","savedstateretentioncli","savedstateretentionoperator","savedstateretentionoperatortest","savedstateretentiontest","202607301048savedstateretention2010"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"package"}]}}

## 2026-07-30 12:28:17 — TRIZ_APPLIED
- Task ID: 20260729-175822-affe
- Branch: codex/20260729-175822-affe-save-db
- Title: save DB
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделение по условию и времени: legacy-проекты остаются retention_pending до sealed hash-confirmation; новые проекты работают по 20+10. Предварительное действие: export и backup; обратная связь: drift hash; локальное качество: pinned не ротируются.
- Details: {"applied_at":"2026-07-30 12:28:17"}

## 2026-07-29 16:11:05 — TRIZ_TRIGGER
- Task ID: 20260729-105304-372c
- Branch: codex/20260729-105304-372c-bagi-ui
- Title: баги UI
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["deploy","dockercompose","contracts","dbmigrationstest","routeparitytest","timedoctorcompanionlib","components","timedoctorconnectdialog","prsmokespec","routes","timedoctor","timedoctorapi","timedoctorconnectionservice","timedoctorcredentialcrypto","timedoctorapitest","timedoctorconnectionservicetest","timedoctorconnectionstoretest","timedoctorcredentialcryptotest","timedoctorroutestest","202607291536timedoctorpersonalapi","timedoctorconnectdialogtest","timedoctorconnectiontest","timedoctorconnection"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-23-1601-deploy-conveyor.md","token":"deploy"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"deploy"}]}}

## 2026-07-31 17:36:00 — TRIZ_APPLIED
- Task ID: 20260729-162501-1461
- Branch: codex/20260729-162501-1461-planbaseline
- Title: Decision-first планирование периода и единый baseline
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделение по уровням скрыло сложный Gantt за управленческой сводкой, а разделение по времени и функции оставило browser только кандидатом плана: исходное состояние и revision проверяет backend; утверждение и создание correct version объединены в одну транзакцию.
- Details: {"contradictions":["PM должен принять решение быстро, но при необходимости видеть полный расчёт","preview должен блокировать реальный stale state, но browser и backend по-разному нормализуют производные поля","применение графика и утверждение версии не должны оставлять промежуточное состояние"],"principles":["separation in space","separation in time","preliminary action"],"result":["summary -> changes -> optional Gantt","persisted backend source + project revision gate","atomic apply + immutable correct version","rollback restores prior correct assignment"],"verification":["15 backend contracts","923 tests and build","21 browser smokes","MBA RUS primary and replan oracle","qa:perf:critical"]}

## 2026-08-06 10:15:16 — TRIZ_TRIGGER
- Task ID: 20260729-162501-1461
- Branch: codex/20260729-162501-1461-planbaseline
- Title: planbaseline
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["planbaseline","qaimplementationlog","trizusagelog","periodplans","routes","periodreplans","contracts","periodreplanstest","components","periodplanningpaneltest","periodplanningpanel","periodplanningpreviewdialogtest","periodplanningpreviewdialog","output","obnovleniefunktsionalaplanirovanieperiodaiutverzhdenieplanov260731","202607311127periodplanningpreviewandcomparison"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"components"}]}}

## 2026-08-06 10:38:21 — TRIZ_APPLIED
- Task ID: 20260729-162501-1461
- Branch: codex/20260729-162501-1461-planbaseline
- Title: planbaseline
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Разделили продуктовый инвариант утверждения версии плана и конкретную UI-компоновку: синхронизировали component, source-string и browser guards с decision-first flow; единичный timeline flake подтвердили независимым повтором без несвязанных изменений.
- Details: {"applied_at":"2026-08-06 10:38:21"}

## 2026-07-30 11:57:11 — TRIZ_TRIGGER
- Task ID: 20260729-162501-1461
- Branch: codex/20260729-162501-1461-planbaseline
- Title: planbaseline
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["planbaseline","ssotmetriccoveragematrix","periodplans","contracts","routeparitytest","metrics","registry","types","pmkpi","routes","pmplans","pmkpitest","pmplanversionstest","fixtures","output","202607291715pmkpiplanbaseline","components","pmkpipanel","pmplangovernancepanel"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"metrics"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-07-30 12:40:00 — TRIZ_APPLIED
- Task ID: 20260729-162501-1461
- Branch: codex/20260729-162501-1461-planbaseline
- Title: planbaseline
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Изменяемый выбор корректной версии отделён от неизменяемых plan payload; Analytics оставлена read-only, а API/core/UI сведены к одному backend-owned KPI calculator и ledger.
- Details: {"principles":["separation_in_time","separation_by_condition","prior_action","feedback"],"result":"immutable_versions_mutable_correct_pointer_reader_only_analytics"}

## 2026-07-30 15:16:16 — TRIZ_APPLIED
- Task ID: 20260729-162501-1461
- Branch: codex/20260729-162501-1461-planbaseline
- Title: planbaseline review fixes
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Workspace v3 отделяет полный новый PM-snapshot от legacy v2; последний completion/reopen event определяет факт периода, а удаление проекта очищает весь PM lifecycle без переписывания истории при удалении отдельной задачи.
- Details: {"principles":["separation_in_time","separation_by_condition","feedback"],"verification":["26 contract tests","qa:agent","qa:perf:critical"]}

## 2026-02-24 17:35:13 — TRIZ_TRIGGER
- Task ID: 20260224-170433-6f85
- Branch: codex/20260224-170433-6f85-triz
- Title: ТРИЗ
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["coderules","projectcontext","qaplaybook","agents","codexmemory","qaimplementationlog","taskhistory","deterministicfeedbackloop","worktreefinishcore","worktreefinishcoretest","worktreehistory","worktreeqaagent","worktreeqaagenttest","worktreestart","worktreetaskutils","worktreetaskutilstest","trizusagelog","research","triztrigger","triztriggertest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-02-25 10:48:25 — TRIZ_TRIGGER
- Task ID: 20260225-102935-1c1f
- Branch: codex/20260225-102935-1c1f-bug-import-csv
- Title: Bug import CSV
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["import","codexmemory","qaimplementationlog"],"matches":[{"source":"Docs/qa-implementation-log.md","token":"import"},{"source":"Docs/change-ledger.md","token":"import"}]}}

## 2026-02-25 10:54:42 — TRIZ_TRIGGER
- Task ID: 20260225-104341-6ee5
- Branch: codex/20260225-104341-6ee5-stsenarii-2
- Title: сценарии 2
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["сценарии","codexmemory"],"matches":[{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"сценарии"},{"source":"plans/smooth-segment-drag_5b05f682.plan.md","token":"сценарии"},{"source":"Docs/qa-implementation-log.md","token":"сценарии"}]}}

## 2026-02-25 11:22:49 — TRIZ_TRIGGER
- Task ID: 20260225-103603-c1e3
- Branch: codex/20260225-103603-c1e3-scenarios
- Title: Scenarios
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["scenarios","codexmemory","qaimplementationlog"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-02-25 11:59:00 — TRIZ_TRIGGER
- Task ID: 20260225-114705-c7ec
- Branch: codex/20260225-114705-c7ec-normativy-perenos
- Title: нормативы перенос
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["нормативы","перенос","codexmemory"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перенос"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"перенос"},{"source":"Docs/qa-implementation-log.md","token":"перенос"}]}}

## 2026-02-25 12:15:52 — TRIZ_TRIGGER
- Task ID: 20260225-115836-56cd
- Branch: codex/20260225-115836-56cd-konveyer-vorktrii
- Title: конвейер ворктрии
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["конвейер","ворктрии","coderules","qaplaybook","agents","codexmemory","deterministicfeedbackloop","worktreefinishcore","dependencypreflight","dependencypreflighttest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-02-25 12:16:20 — TRIZ_TRIGGER
- Task ID: 20260225-114434-9f60
- Branch: codex/20260225-114434-9f60-stsenarii3
- Title: единый расчёт сценарных часов и перенос в проект
- Status: required
- Reasons: historical_recurrence
- Summary: History scan выявил повторяющийся класс дефекта «рассинхрон источников расчёта сценарий/проект/загрузка».
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"рассинхрон"},{"source":"Docs/change-ledger.md","token":"scenarios"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"загрузки"}]}}

## 2026-02-25 12:16:21 — TRIZ_APPLIED
- Task ID: 20260225-114434-9f60
- Branch: codex/20260225-114434-9f60-stsenarii3
- Title: единый расчёт сценарных часов и перенос в проект
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены принципы TRIZ 24/3/15 для устранения расхождений формулы, даты переноса и источника часов.
- Details: {"contradiction":"нужна простая визуальная модель сегментов без потери точности малых норм","principles":["24: посредник (единый helper расчёта часов)","3: локальное качество (разделение вычисления и отображения)","15: динамичность (расчёт от scenario.startDate)"]}

## 2026-02-25 12:26:11 — TRIZ_TRIGGER
- Task ID: 20260225-114434-9f60
- Branch: codex/20260225-114434-9f60-stsenarii3
- Title: сценарии3
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сценарии3","coderules","codexmemory","qaimplementationlog","trizusagelog","scenarios","calculateresourcebasedscheduletest","calculateresourcebasedschedule","calculatescenariometricstest","calculatescenariometrics","catalogsync","linemath","schedule","resourceallocationtest"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"}]}}

## 2026-02-25 12:42:25 — TRIZ_TRIGGER
- Task ID: 20260225-122400-591b
- Branch: codex/20260225-122400-591b-lokalnaya-bd
- Title: локальная БД
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["локальная","coderules","projectcontext","agents","codexmemory","readme","worktreestart","worktreestarttest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"локальная"}]}}

## 2026-02-25 13:49:30 — TRIZ_TRIGGER
- Task ID: 20260225-130428-6bd2
- Branch: codex/20260225-130428-6bd2-sravnenie-stsenariev
- Title: side-by-side сравнение сценариев + оптимизатор
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: History scan перед завершением задачи подтвердил повторяемость сценарного домена и затронутые зоны `ui + core`.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"сценарии"},{"source":"Docs/change-ledger.md","token":"scenarios"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"оптимизатор"}]}}

## 2026-02-25 13:49:31 — TRIZ_APPLIED
- Task ID: 20260225-130428-6bd2
- Branch: codex/20260225-130428-6bd2-sravnenie-stsenariev
- Title: side-by-side сравнение сценариев + оптимизатор
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены принципы TRIZ для разделения расчетного ядра и UI-слоя и для ограниченного v1-оптимизатора с безопасным apply patch.
- Details: {"contradiction":"нужна более сильная оптимизация команды без изменения ядра multi-assignee","principles":["1: сегментация (вынос comparison/optimizer в отдельные модули)","3: локальное качество (отдельные метрики, дельты, cash-flow)","16: частичное/избыточное действие (bounded hill-climbing с лимитами +3/10..40/step 5)"],"resolved":"добавлены расширенное side-by-side сравнение, top-2 визуализация и управляемое применение рекомендаций без изменения scope сценария"}

## 2026-02-25 14:51:40 — TRIZ_TRIGGER
- Task ID: 20260225-130428-6bd2
- Branch: codex/20260225-130428-6bd2-sravnenie-stsenariev
- Title: сравнение сценариев
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сравнение","сценариев","coderules","codexmemory","qaimplementationlog","trizusagelog","scenarios","transferunitstest","transferunits","202602251328sidebysideoptimizer","components","scenariocomparisoncharts","comparisonanalysistest","comparisonanalysis","optimizertest","optimizer"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-02-25 15:16:50 — TRIZ_TRIGGER
- Task ID: 20260225-131703-bf70
- Branch: codex/20260225-131703-bf70-otchety
- Title: отчеты
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["отчеты","codexmemory","qaimplementationlog","nodemodules","bettersqlite3","build","makefile","release","ba23eeee118cd63e16015df367567cb043fed872intermediate","config","reports"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"build"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"build"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"build"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"build"}]}}

## 2026-02-25 15:28:04 — TRIZ_TRIGGER
- Task ID: 20260225-132343-aab7
- Branch: codex/20260225-132343-aab7-bottleneck
- Title: Bottleneck
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["bottleneck","codexmemory","qaimplementationlog","analytics"],"matches":[{"source":"Docs/qa-implementation-log.md","token":"bottleneck"}]}}

## 2026-02-25 16:58:47 — TRIZ_TRIGGER
- Task ID: manual-db-policy-20260225
- Branch: bdb6 (worktree)
- Title: manual-only prod DB + local promote
- Status: required
- Reasons: historical_recurrence
- Summary: Перед финализацией выполнен history-scan по DB/worktree конвейеру; подтверждена повторяемость класса рисков "авто-изменение схемы и рассинхрон локальных БД".
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"локальная БД"},{"source":"Docs/change-ledger.md","token":"worktree"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"pipeline"}]}}

## 2026-02-25 16:58:48 — TRIZ_APPLIED
- Task ID: manual-db-policy-20260225
- Branch: bdb6 (worktree)
- Title: manual-only prod DB + local promote
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены принципы TRIZ для разделения контуров локальной и прод БД и для обратимой ручной DB-операции.
- Details: {"contradiction":"нужно быстро обновлять среду разработки и одновременно исключить риск автоматического изменения рабочей прод-БД","principles":["1: сегментация (раздельные команды local promote и prod migrate)","10: предварительное действие (backup+integrity-check до миграции/копирования)","11: заранее подстраховаться (rollback как обязательный шаг)","15: динамичность (strict startup policy зависит от окружения)"],"resolved":"автоматика миграций убрана из deploy/startup, добавлены manual-only db:prod:* и task:db:promote-local с lock/backup/verify/rollback"}

## 2026-02-25 17:05:46 — TRIZ_TRIGGER
- Task ID: 20260225-170528-bdb6
- Branch: codex/20260225-170453-bdb6-manual-prod-db-policy
- Title: DB policy hardening manual-only prod and local promote
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["policy","hardening","manual","local","promote","coderules","projectcontext","qaplaybook","agents","codexmemory","deploy","qaimplementationlog","taskhistory","trizusagelog","readme","dockerfile","dockercompose","package","deployagent","deployagenttest","worktreefinishcore","worktreehistory","worktreemergemain","worktreeqaagent","worktreestart","dbcli","dbmaintenance","dbmaintenancetest","dbprodagent","dbprodagenttest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"manual"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"policy"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-02-25 17:30:32 — TRIZ_TRIGGER
- Task ID: 20260225-170954-e0ba
- Branch: codex/20260225-170954-e0ba-raspredelenie-zadach-v-stsenarii
- Title: распределение задач в сценарии
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: History scan перед финализацией подтвердил повторяемость дефекта перегруза при переносе сценария (`plans/*`, `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`).
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"перенос сценария"},{"source":"Docs/change-ledger.md","token":"scenario-to-project"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"перегруз"}]}}

## 2026-02-25 17:30:33 — TRIZ_APPLIED
- Task ID: 20260225-170954-e0ba
- Branch: codex/20260225-170954-e0ba-raspredelenie-zadach-v-stsenarii
- Title: распределение задач в сценарии
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-подходы для отделения проектной fallback-аллокации от сценарного day-by-day профиля и устранения фронтлоада на старте.
- Details: {"contradiction":"нужно сохранить гибкость project allocation и одновременно исключить перегруз по умолчанию после переноса сценария","principles":["3: локальное качество (explicit segments.loadHours только для переноса из сценария)","24: посредник (helper buildScenarioTransferSegments между scenario slot и project task)","15: динамичность (required-hours в перегрузе берутся из фактической дневной доли ownHoursForDate)"],"resolved":"профиль slot.hoursPerDay переносится в сегменты и используется allocation-контуром приоритетно"}

## 2026-02-25 18:00:13 — TRIZ_TRIGGER
- Task ID: 20260225-170954-e0ba
- Branch: codex/20260225-170954-e0ba-raspredelenie-zadach-v-stsenarii
- Title: регрессия перегруза после переноса сценария
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Повторный history scan при пользовательской валидации (`не изменилось`) подтвердил рецидив дефекта после предыдущего фикса переноса.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"перенос сценария"},{"source":"Docs/change-ledger.md","token":"scenario-to-project"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"перегруз"}]}}

## 2026-02-25 18:00:14 — TRIZ_APPLIED
- Task ID: 20260225-170954-e0ba
- Branch: codex/20260225-170954-e0ba-raspredelenie-zadach-v-stsenarii
- Title: регрессия перегруза после переноса сценария
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены принципы TRIZ для разделения контуров авто-длительности и explicit day-by-day профиля задач, импортированных из сценария.
- Details: {"contradiction":"нужно сохранять авто-оптимизацию длительности для обычных задач, но не ломать day-by-day профиль задач, уже рассчитанный сценарием","principles":["3: локальное качество (отдельное правило для задач с explicit segments.loadHours)","1: сегментация (выделен helper hasExplicitSegmentLoadProfile)","15: динамичность (из leveling исключены только задачи с явным профилем)"],"resolved":"убрано авто-растягивание duration и spillover-leveling для explicit segment profile; перегруз в базовом импортированном сценарии исчез"}

## 2026-02-25 19:05:10 — TRIZ_TRIGGER
- Task ID: 20260225-170954-e0ba
- Branch: codex/20260225-170954-e0ba-raspredelenie-zadach-v-stsenarii
- Title: follow-up регрессия переноса сценария (не изменилось)
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: History scan показал повторяемость класса дефекта в переносе сценария; добавочный анализ выявил конфликт миграций (`applied legacy id` без новой колонки).
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"перенос сценария"},{"source":"Docs/triz-usage-log.md","token":"регрессия перегруза после переноса"},{"source":"Docs/change-ledger.md","token":"scenario-to-project"}]}}

## 2026-02-25 19:05:11 — TRIZ_APPLIED
- Task ID: 20260225-170954-e0ba
- Branch: codex/20260225-170954-e0ba-raspredelenie-zadach-v-stsenarii
- Title: follow-up регрессия переноса сценария (не изменилось)
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы для разделения «исторической» legacy-миграции и нового schema-fix без повторного изменения уже applied id.
- Details: {"contradiction":"нужно быстро расширить схему для нового поля и одновременно не ломать уже мигрированные локальные БД","principles":["1: сегментация (новая отдельная миграция для точечного DDL)","3: локальное качество (фиксация только целевой колонки tasks.planned_daily_hours)","10: предварительное действие (регрессионный тест на legacy-applied БД до финальной валидации)"],"resolved":"добавлена миграция `20260225_tasks_planned_daily_hours`, подтверждена автоприменяемость на существующей БД и восстановлена корректная персистентность профиля после переноса сценария"}

## 2026-02-25 19:10:25 — TRIZ_TRIGGER
- Task ID: 20260225-170954-e0ba
- Branch: codex/20260225-170954-e0ba-raspredelenie-zadach-v-stsenarii
- Title: распределение задач в сценарии
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["распределение","задач","сценарии","coderules","codexmemory","qaimplementationlog","trizusagelog","dateutilstest","dateutils","scenarios","calculateresourcebasedschedule","transferunitstest","transferunits","schedule","resourceallocationtest","resourceallocation","types","contracts","dbmigrationstest","segmentprofilestest","segmentprofiles"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"задач"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"задач"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"задач"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"задач"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"задач"}]}}

## 2026-03-02 12:11:32 — TRIZ_TRIGGER
- Task ID: 20260302-120231-162e
- Branch: codex/20260302-120231-162e-undo-redo
- Title: undo/redo
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["codexmemory","qaimplementationlog","modulehistorytest","modulehistory"],"matches":[{"source":"Docs/qa-implementation-log.md","token":"modulehistory"}]}}

## 2026-03-02 12:18:35 — TRIZ_TRIGGER
- Task ID: 20260302-120136-c87f
- Branch: codex/20260302-120136-c87f-sohranenie-proekta-v-bd
- Title: сохранение проекта в БД
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сохранение","проекта","codexmemory","qaimplementationlog","contracts","dbmigrationstest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"проекта"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"проекта"}]}}

## 2026-03-02 12:26:10 — TRIZ_TRIGGER
- Task ID: 20260302-120036-289d
- Branch: worktree/20260302-120036-289d
- Title: групповой перенос эпиков из сценария в проект
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: History scan подтвердил повторяемость дефектов в зоне `scenario -> project transfer`; изменения затронули зоны `ui + core`.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"перенос сценария"},{"source":"Docs/change-ledger.md","token":"scenarios"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"сценарий"}]}}

## 2026-03-02 12:26:11 — TRIZ_APPLIED
- Task ID: 20260302-120036-289d
- Branch: worktree/20260302-120036-289d
- Title: групповой перенос эпиков из сценария в проект
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы для разделения структурных уровней переноса (`group -> epicType -> unit`) и устранения конфликта legacy/fallback именования.
- Details: {"contradiction":"нужно добавить групповой перенос и гибкое именование эпиков, не ломая legacy-сценарии и текущий расчет загрузки","principles":["1: сегментация (вынос структуры переноса в отдельный helper-модуль)","24: посредник (единый слой реконструкции epic/group metadata из scenario lines)","15: динамичность (переключение между explicit metadata и legacy-template fallback)"],"resolved":"эпики распределяются по сценарным группам, имена формируются по шаблону `<epicName> № <group>.<index>`, orphan-lines выделяются в `Без эпиков` без регрессии расчетного контура"}

## 2026-03-02 12:42:25 — TRIZ_TRIGGER
- Task ID: 20260302-120432-f8af
- Branch: codex/20260302-120432-f8af-import-td
- Title: импорт ТД
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Ручной TRIZ-перепросмотр по запросу пользователя выявил повторяемые противоречия в логике импорта Time Doctor.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"Bugfix CSV import: персональные даты старта и часы задач (Budget + Time Doctor)"},{"source":"Docs/qa-implementation-log.md","token":"Feature: Time Doctor import decisions (merge candidates + checkbox override + collision policy)"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"склейка похожих задач + override"}]},"focus":["ui-preview-vs-finalize-consistency","resource-remap-vs-merge-candidates-scope"]}

## 2026-03-02 12:42:26 — TRIZ_APPLIED
- Task ID: 20260302-120432-f8af
- Branch: codex/20260302-120432-f8af-import-td
- Title: импорт ТД
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применён TRIZ-анализ для выявления и декомпозиции противоречий без внесения немедленных кодовых правок.
- Details: {"contradictions":[{"id":"td-import-ct-01","title":"UI preview допускает подтверждение, но finalize может тихо пропустить часть включенных строк","codeRefs":["src/app/page.tsx:14236","src/app/page.tsx:4251"],"impact":"silent partial apply without explicit user decision"},{"id":"td-import-ct-02","title":"Ручной маппинг нового сотрудника в шаге staff не пересчитывает scope кандидатов склейки и оценку duplicate/conflict","codeRefs":["src/lib/import/timeDoctorImportPlanner.ts:811","src/app/page.tsx:4036"],"impact":"user cannot merge to existing tasks after remap, possible unnecessary new task creation"}],"principles":["1: сегментация (разделить immutable preview и mutable effective decisions)","3: локальное качество (разные правила оценки для первичного и последовательного контекста)","10: предварительное действие (предрасчёт cumulative-assessment до confirm)","24: посредник (helper уровня planner для effective-assessment/target-scope recompute)"],"resolutionPlan":["добавить cumulative derive-функцию для блокеров collision policy по реальному порядку применения решений","при изменении matchedResourceId пересчитывать effective targetCandidates и эвристики для связанных decisions"],"codeChangesApplied":false}

## 2026-03-02 12:50:31 — TRIZ_APPLIED
- Task ID: 20260302-120432-f8af
- Branch: codex/20260302-120432-f8af-import-td
- Title: импорт ТД
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Реализованы кодовые правки по TRIZ-гипотезам для устранения выявленных противоречий в decision-flow импорта Time Doctor.
- Details: {"implemented":[{"area":"core","change":"buildTimeDoctorDecisionAssessments with cumulative runtime context"},{"area":"ui/core","change":"recomputeTimeDoctorDecisionForResource on staff remap"},{"area":"core","change":"deriveTimeDoctorCompletedConflicts supports resource resolver"}],"tests":["src/lib/import/timeDoctorImportPlanner.test.ts (8/8)","npm run qa:agent PASS"],"codeChangesApplied":true}

## 2026-03-02 12:53:43 — TRIZ_TRIGGER
- Task ID: 20260302-120322-de37
- Branch: codex/20260302-120322-de37-perenos-na-vyhodnoy
- Title: перенос на выходной
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["перенос","выходной","codexmemory","qaimplementationlog","gantt","dragpreviewtest","dragpreview"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перенос"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"перенос"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"}]}}

## 2026-03-02 13:16:20 — TRIZ_TRIGGER
- Task ID: 20260302-120036-289d
- Branch: worktree/20260302-120036-289d
- Title: UX follow-up по группам сценария (вся структура в одном окне)
- Status: required
- Reasons: historical_recurrence
- Summary: Повторная пользовательская валидация показала, что после первого релиза функционал групп остался неинтуитивным (`нужно переключаться между группами`).
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"групповой перенос эпиков"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"группы"}]}}

## 2026-03-02 13:16:21 — TRIZ_APPLIED
- Task ID: 20260302-120036-289d
- Branch: worktree/20260302-120036-289d
- Title: UX follow-up по группам сценария (вся структура в одном окне)
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-принципы для устранения переключательного UX и перевода управления эпиками в локальный контекст каждой группы.
- Details: {"contradiction":"нужно сохранить гибкость настройки нескольких групп/типов эпиков и одновременно убрать необходимость глобального переключения контекста","principles":["1: сегментация (структура `группа -> эпики` выводится секциями в таблице)","15: динамичность (inline-добавление эпиков в каждой группе вместо общего селектора)","10: предварительное действие (явный блок `Без эпиков` и кнопка `Строка без эпика` для предсказуемого флоу)"],"resolved":"все группы отображаются последовательно в одном окне, редактирование/добавление выполняется локально в секции группы"}

## 2026-03-02 13:32:55 — TRIZ_TRIGGER
- Task ID: 20260302-122714-e782
- Branch: codex/20260302-122714-e782-dedlayn
- Title: дедлайн
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["дедлайн","qaimplementationlog","types","schedule","recalculateprojecttest","recalculateproject"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"schedule"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"schedule"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"schedule"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"schedule"}]}}

## 2026-03-02 14:10:40 — TRIZ_TRIGGER
- Task ID: main-local-20260302-projects-method-fallback
- Branch: main
- Title: продовый сбой mutating-операций списка проектов
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Изменения затронули одновременно frontend API client (`ui`) и backend routing middleware (`api`); в истории уже был релевантный кейс по «проект не сохраняется в список».
- Details: {"crossModuleConflict":{"zones":["ui","api"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"новый проект не сохраняется в список проектов"},{"source":"CODEX_MEMORY.md","token":"Fix project creation persistence failure in projects list"}]}}

## 2026-03-02 14:10:41 — TRIZ_APPLIED
- Task ID: main-local-20260302-projects-method-fallback
- Branch: main
- Title: продовый сбой mutating-операций списка проектов
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применён TRIZ-подход для совместимости mutating API с ограниченным transport-слоем без изменения бизнес-контрактов.
- Details: {"contradiction":"нужно сохранить REST-поведение (PATCH/PUT/DELETE), но одновременно обеспечить работу в окружениях, где эти методы блокируются proxy","principles":["24: посредник (метод-override middleware между transport и роутами)","15: динамичность (клиентский fallback: первичный метод -> POST override)","1: сегментация (ограничили fallback только критичными project/state mutating-операциями)"],"resolved":"project save/archive/delete продолжают работать при method restrictions через POST override; регрессия покрыта тестами"}

## 2026-03-02 14:22:30 — TRIZ_TRIGGER
- Task ID: main-local-20260302-preview-mode-gate
- Branch: main
- Title: preview mode gate (ask/reuse/restart)
- Status: required
- Reasons: historical_recurrence
- Summary: Пользовательская коррекция по уже известной зоне preview/runtime lock подтвердила повторяемость операционного дефекта (`partial` вместо управляемого решения).
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"CODEX_MEMORY.md","token":"Stabilize finish preview URLs"},{"source":"CODEX_MEMORY.md","token":"Add dependency preflight and mandatory runtime preview reporting"},{"source":"Docs/qa-implementation-log.md","token":"Local preview verification (Default-mode completion rule)"}]}}

## 2026-03-02 14:22:31 — TRIZ_APPLIED
- Task ID: main-local-20260302-preview-mode-gate
- Branch: main
- Title: preview mode gate (ask/reuse/restart)
- Status: applied
- Reasons: historical_recurrence
- Summary: Применён TRIZ-подход для разрешения противоречия между стабильностью preview-gate и безопасностью локального окружения.
- Details: {"contradiction":"нужно гарантировать валидный preview перед завершением задачи, но нельзя неявно вмешиваться в уже запущенные локальные процессы","principles":["24: посредник (централизованный preview session manager)","15: динамичность (режимы ask/reuse/restart вместо одного жёсткого поведения)","10: предварительное действие (preflight детекция lock/ports до запуска)"],"resolved":"preview pipeline теперь требует явный выбор при конфликте и поддерживает controlled restart без ложного partial-статуса"}

## 2026-03-02 14:53:20 — TRIZ_TRIGGER
- Task ID: main-local-20260302-fast-nav-persistence
- Branch: main
- Title: сохранение проекта и правок при быстром переходе в список
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Изменения затронули `ui + api + core`; в истории уже был повторяющийся дефект «проект не появляется в списке/правки не сохраняются».
- Details: {"crossModuleConflict":{"zones":["ui","api","core"],"zoneCount":3},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"новый проект не отображается в списке"},{"source":"CODEX_MEMORY.md","token":"Fix project creation persistence failure in projects list"}]}}

## 2026-03-02 14:53:21 — TRIZ_APPLIED
- Task ID: main-local-20260302-fast-nav-persistence
- Branch: main
- Title: сохранение проекта и правок при быстром переходе в список
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применён TRIZ-подход для разрешения противоречия между route-first UX и гарантированной персистентностью.
- Details: {"contradiction":"нужно открыть новый проект мгновенно по route-first flow, но одновременно гарантировать, что проект и первые правки не потеряются при немедленной навигации назад","principles":["10: предварительное действие (явный POST create до открытия workspace)","24: посредник (единый API createProject между UI и backend)","15: динамичность (teardown autosave по pagehide/visibilitychange + unmount)"],"resolved":"проект создаётся серверно до перехода в /p/<id>, а изменения дополнительно страхуются teardown persist-логикой; headless проверки create/edit -> instant list PASS"}

## 2026-03-02 15:55:59 — TRIZ_TRIGGER
- Task ID: 20260302-151129-4571
- Branch: codex/20260302-151129-4571-qa-proverka
- Title: QA проверка
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["проверка","coderules","projectcontext","qaplaybook","agents","codexmemory","qaimplementationlog","readme","package","playwrightconfig","worktreeqaagent","worktreeqaagenttest","helpers","nightlyfullspec","qae2eisolated","qae2eisolatedtest","projectcrudstatusspec"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"проверка"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проверка"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проверка"}]}}

## 2026-03-04 18:08:52 — TRIZ_TRIGGER
- Task ID: 20260304-170802-65ab
- Branch: codex/20260304-170802-65ab-taymlayn3
- Title: Таймлайн3
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["таймлайн3","codexmemory","qaimplementationlog","modulehistorytest","modulehistory","gantt","timelineviewtest","timelineview"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"gantt"}]}}

## 2026-03-04 18:11:41 — TRIZ_TRIGGER
- Task ID: 20260304-171228-6a32
- Branch: codex/20260304-171228-6a32-zagruzka
- Title: загрузка
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["загрузка","codexmemory","qaimplementationlog","components","projectslist","202603041732busybuttonindicators"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"загрузка"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"загрузка"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"загрузка"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"components"}]}}

## 2026-03-10 19:19:13 — TRIZ_TRIGGER
- Task ID: 20260310-190615-04cc
- Branch: codex/20260310-190615-04cc-integratsiya-otkrytyh-worktree
- Title: интеграция открытых worktree
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["интеграция","открытых","worktree","coderules","codexmemory","qaimplementationlog","gantt","filterstest","filters","segmentstest","segments","timelineviewtest","timelineview","helpers","prsmokespec","playwrightresults","lastrun","202603101825actionableoverloadhighlight","202603101827sharedtaskviewfilters","202603101840tasksegmentssharedbase","taskleveloverloadvisibilitytest","taskleveloverloadvisibility","projectcrudstatusprojec4fe34eeditarchivedeletechromium"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-20-2214-plan-mode-only-governance.md","token":"worktree"}]}}

## 2026-03-11 13:33:56 — TRIZ_TRIGGER
- Task ID: 20260311-114455-2850
- Branch: codex/20260311-114455-2850-kriticheskiy-put
- Title: критический путь
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["критический","codexmemory","qaimplementationlog","202603111324criticalpathvisualtoggle"],"matches":[{"source":"plans/2026-03-11-1324-critical-path-visual-toggle.md","token":"критический"},{"source":"Docs/qa-implementation-log.md","token":"критический"}]}}

## 2026-03-12 14:47:00 — TRIZ_TRIGGER
- Task ID: 20260312-1436-plan-fact-periods
- Branch: codex/20260312-143057-cde1-plan-fakt
- Title: Доработка сравнения план/факт по периодам
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: History scan перед завершением подтвердил повторяемость домена period plan/fact и затронутые зоны `ui + core`.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"period plan/fact"},{"source":"Docs/change-ledger.md","token":"reports"},{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"периодам"}]}}

## 2026-03-12 14:47:01 — TRIZ_APPLIED
- Task ID: 20260312-1436-plan-fact-periods
- Branch: codex/20260312-143057-cde1-plan-fakt
- Title: Доработка сравнения план/факт по периодам
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены принципы TRIZ для разделения расчетного ядра и UI-представления period plan/fact без дублирования формул в `page.tsx`.
- Details: {"contradiction":"нужно сделать period plan/fact аналитическим и сортируемым, не размазывая расчет по UI и не ломая существующие разрезы","principles":["1: сегментация (total-row и sort-поля формируются в reconciliation, а UI отвечает только за рендер/сортировку)","3: локальное качество (отдельные правила для total/detail rows и services table)","24: посредник (единый buildPlanFactByPeriods как источник данных для всех разрезов)"],"resolved":"ядро reconciliation теперь отдает deterministic rows с total-row и стабильными label, а таблица в analytics работает поверх готовых данных без повторного расчета"}

## 2026-03-12 16:32:52 — TRIZ_TRIGGER
- Task ID: 20260312-142602-77d9
- Branch: codex/20260312-142602-77d9-review
- Title: review
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["review","workflows","qanightly","qaplaybook","agents","codexmemory","qaimplementationlog","codexcodereview"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-03-12 16:33:08 — TRIZ_TRIGGER
- Task ID: 20260312-142602-77d9
- Branch: codex/20260312-142602-77d9-review
- Title: review
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from qa chunk attempt #2
- Details: {"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["review","workflows","qanightly","qaplaybook","agents","codexmemory","qaimplementationlog","codexcodereview"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-03-12 16:33:25 — TRIZ_TRIGGER
- Task ID: 20260312-142602-77d9
- Branch: codex/20260312-142602-77d9-review
- Title: review
- Status: required
- Reasons: qa_chunk_exhausted
- Summary: Auto-trigger from qa chunk attempt #3
- Details: {"qaRepeatStage":{"stage":"tests","repeatCount":3},"qaChunkExhausted":{"attempts":3,"minChunkSize":3},"historicalRecurrence":{"matched":true,"tokens":["review","workflows","qanightly","qaplaybook","agents","codexmemory","qaimplementationlog","codexcodereview"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-03-12 16:47:19 — TRIZ_TRIGGER
- Task ID: 20260312-142749-e3fd
- Branch: codex/20260312-142749-e3fd-otchety
- Title: отчеты
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["отчеты","codexmemory","qaimplementationlog","contracts","dbmigrationstest","routeparitytest","types","periodplans","routes","periodplanstest","components","teamplanspanel"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"types"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-03-12 16:47:38 — TRIZ_TRIGGER
- Task ID: 20260312-142749-e3fd
- Branch: codex/20260312-142749-e3fd-otchety
- Title: отчеты
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from qa chunk attempt #2
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["отчеты","codexmemory","qaimplementationlog","contracts","dbmigrationstest","routeparitytest","types","periodplans","routes","periodplanstest","components","teamplanspanel"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"types"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-03-12 16:47:56 — TRIZ_TRIGGER
- Task ID: 20260312-142749-e3fd
- Branch: codex/20260312-142749-e3fd-otchety
- Title: отчеты
- Status: required
- Reasons: qa_chunk_exhausted
- Summary: Auto-trigger from qa chunk attempt #3
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"tests","repeatCount":3},"qaChunkExhausted":{"attempts":3,"minChunkSize":3},"historicalRecurrence":{"matched":true,"tokens":["отчеты","codexmemory","qaimplementationlog","contracts","dbmigrationstest","routeparitytest","types","periodplans","routes","periodplanstest","components","teamplanspanel"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"types"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-03-12 16:48:00 — TRIZ_TRIGGER
- Task ID: main-local-20260312-scenario-pareto-optimizer
- Branch: main
- Title: scenario comparison team mix + Pareto optimizer refresh
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Изменения затронули одновременно `core + ui`; в истории уже был близкий кейс `side-by-side optimizer`, но требовалось снять противоречие между наглядностью team mix и математически полезной оптимизацией.
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"optimizer"},{"source":"Docs/qa-implementation-log.md","token":"Implement side-by-side scenario comparison extension with team optimizer"}]}}

## 2026-03-12 16:48:01 — TRIZ_APPLIED
- Task ID: main-local-20260312-scenario-pareto-optimizer
- Branch: main
- Title: scenario comparison team mix + Pareto optimizer refresh
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применён TRIZ-подход для развязки противоречия между простой таблицей сравнения и необходимостью показать пользователю реальную узкую роль и Pareto-компромиссы по бюджету/сроку.
- Details: {"contradiction":"нужно сохранить простое сравнение сценариев и безопасный apply-flow, но одновременно дать математически обоснованные рекомендации по ролям и нескольким trade-off вариантам без перехода к тяжелой multi-assignee модели","principles":["1: сегментация (разделили анализ на role-level breakdown, bottleneck insights и frontier candidates)","13: наоборот/инверсия (вместо одного 'лучшего' ответа показывается Pareto-набор компромиссных решений)","15: динамичность (popup позволяет переключаться между вариантами `дешевле / быстрее / баланс` и применять выбранный сценарий)"],"resolved":"comparison rows теперь показывают дефицит/утилизацию ролей, а optimizer строит и объясняет Pareto-варианты с выбором и применением role-level рекомендации"}

## 2026-03-13 11:07:33 — TRIZ_TRIGGER
- Task ID: 20260312-143057-cde1
- Branch: codex/20260312-143057-cde1-plan-fakt
- Title: план факт
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["codexmemory","qaimplementationlog","trizusagelog","reconciliation","202603121436planfactperiods","reconciliationtest"],"matches":[{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"reconciliation"},{"source":"Docs/qa-implementation-log.md","token":"reconciliation"}]}}

## 2026-03-13 11:07:51 — TRIZ_TRIGGER
- Task ID: 20260312-143057-cde1
- Branch: codex/20260312-143057-cde1-plan-fakt
- Title: план факт
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from qa chunk attempt #2
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["codexmemory","qaimplementationlog","trizusagelog","reconciliation","202603121436planfactperiods","reconciliationtest"],"matches":[{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"reconciliation"},{"source":"Docs/qa-implementation-log.md","token":"reconciliation"}]}}

## 2026-03-13 11:08:08 — TRIZ_TRIGGER
- Task ID: 20260312-143057-cde1
- Branch: codex/20260312-143057-cde1-plan-fakt
- Title: план факт
- Status: required
- Reasons: qa_chunk_exhausted
- Summary: Auto-trigger from qa chunk attempt #3
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"tests","repeatCount":3},"qaChunkExhausted":{"attempts":3,"minChunkSize":3},"historicalRecurrence":{"matched":true,"tokens":["codexmemory","qaimplementationlog","trizusagelog","reconciliation","202603121436planfactperiods","reconciliationtest"],"matches":[{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"reconciliation"},{"source":"Docs/qa-implementation-log.md","token":"reconciliation"}]}}

## 2026-03-13 11:15:02 — TRIZ_APPLIED
- Task ID: 20260312-143057-cde1
- Branch: codex/20260312-143057-cde1-plan-fakt
- Title: план факт
- Status: applied
- Reasons: qa_chunk_exhausted, historical_recurrence
- Summary: Повторный perf-fail закрыт через выделение lightweight scenario-forecast вместо повторного использования полного CPM scheduler.
- Details: {"contradiction":"нужно пройти жесткий perf-baseline для scenario metrics, не ослабляя порог и не ломая общий scheduling stack","principles":["2: вынесение (forecast finish вынесен в отдельный forward-only путь без backward-pass)","10: предварительное действие (каталожные индексы кешируются один раз до многократных расчетов)","28: замена механической схемы (вместо общего CPM для прогноза используется более легкая специализированная схема)"],"resolved":"calculateScenarioMetrics больше не вызывает полный calculateSchedule для default forecast, поэтому perf-gate проходит без изменения baseline"}

## 2026-03-13 11:23:59 — TRIZ_TRIGGER
- Task ID: 20260312-143828-e7aa
- Branch: codex/20260312-143828-e7aa-stsenarii
- Title: сценарии
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сценарии","codexmemory","qaimplementationlog","trizusagelog","scenarios","comparisonanalysistest","comparisonanalysis","optimizertest","optimizer"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-03-13 11:24:16 — TRIZ_TRIGGER
- Task ID: 20260312-143828-e7aa
- Branch: codex/20260312-143828-e7aa-stsenarii
- Title: сценарии
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from qa chunk attempt #2
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"tests","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["сценарии","codexmemory","qaimplementationlog","trizusagelog","scenarios","comparisonanalysistest","comparisonanalysis","optimizertest","optimizer"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-03-13 11:24:32 — TRIZ_TRIGGER
- Task ID: 20260312-143828-e7aa
- Branch: codex/20260312-143828-e7aa-stsenarii
- Title: сценарии
- Status: required
- Reasons: qa_chunk_exhausted
- Summary: Auto-trigger from qa chunk attempt #3
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"tests","repeatCount":3},"qaChunkExhausted":{"attempts":3,"minChunkSize":3},"historicalRecurrence":{"matched":true,"tokens":["сценарии","codexmemory","qaimplementationlog","trizusagelog","scenarios","comparisonanalysistest","comparisonanalysis","optimizertest","optimizer"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-03-13 12:35:00 — TRIZ_TRIGGER
- Task ID: 20260313-120110-012c
- Branch: codex/20260313-120110-012c-qa
- Title: Системная стабилизация finish/publish конвейера в multi-worktree
- Status: required
- Reasons: historical_recurrence, qa_chunk_exhausted
- Summary: История подтвердила рецидив finish/publish проблем: repeated `qa_fail | билд не прошел`, старые блокеры вокруг `Docs/task-history.md`, и пользовательский кейс с исчерпанием 3-attempt QA chunk на вне-scope baseline fail.
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"Docs/task-history.md publish blocker"},{"source":"Docs/qa-implementation-log.md","token":"auto-stash Docs/task-history.md around pull"},{"source":"Docs/change-ledger.md","token":"qa_fail | билд не прошел"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"--publish-main retry"}]},"qaChunkExhausted":{"evidence":"user report described repeated 3-attempt QA chunks on the same baseline perf guard outside changed scope"}}

## 2026-03-13 12:35:01 — TRIZ_APPLIED
- Task ID: 20260313-120110-012c
- Branch: codex/20260313-120110-012c-qa
- Title: Системная стабилизация finish/publish конвейера в multi-worktree
- Status: applied
- Reasons: historical_recurrence, qa_chunk_exhausted
- Summary: Применён TRIZ-подход для развязки противоречия между строгим deterministic gate и устойчивым multi-worktree publish без ложных retry/skip циклов и failed-build commits.
- Details: {"contradiction":"нужно сохранить строгий task-QA и publish discipline, но не загонять unrelated baseline debt и generated-doc conflicts в повторяющийся retry/skip цикл с commit `| билд не прошел`","principles":["1: сегментация (task-QA и main publish разделены как отдельные фазы state machine)","2: вынесение (generated `Docs/task-history.md` убран из task-branch path и генерируется только на `main`)","10: предварительное действие (первый qa-fail классифицируется по machine summary и baseline registry до запуска лишних повторов)","24: посредник (machine-readable fingerprint + baseline registry связывают raw QA output с conveyor decision)"],"resolved":"`--publish-main retry` стал publish-only resume, failed task-QA останавливается до commit с structured analysis, а auto-merge ограничен только generated/append-only docs"}

## 2026-03-13 13:23:02 — TRIZ_TRIGGER
- Task ID: 20260313-120332-6fa4
- Branch: codex/20260313-120332-6fa4-bezop
- Title: безоп
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["безоп","coderules","qaplaybook","agents","codexmemory","qaimplementationlog","202603131225securitygovernance"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"безоп"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-03-13 13:40:22 — TRIZ_TRIGGER
- Task ID: 20260313-120110-012c
- Branch: codex/20260313-120110-012c-qa
- Title: QA
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["coderules","projectcontext","qaplaybook","agents","codexmemory","qabaseline","qaimplementationlog","trizusagelog","deterministicfeedbackloop","worktreefinishcore","worktreefinishcoretest","worktreemergemain","worktreeqaagent","202603131222finishpublishstabilization","worktreedocconflicts","worktreedocconflictstest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-03-13 14:38:00 — TRIZ_TRIGGER
- Task ID: 20260313-140712-9ca5
- Branch: codex/20260313-140712-9ca5-bagi-koda
- Title: System hardening audit
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: History scan и состав diff подтвердили рецидив класса проблем "грязный QA runtime + тихая деградация persistence + hotspot-page монолит" сразу в нескольких зонах.
- Details: {"crossModuleConflict":{"zones":["ui","api","core"],"zoneCount":3},"historicalRecurrence":{"matched":true,"sources":["plans/*","Docs/qa-implementation-log.md","Docs/change-ledger.md","CODEX_MEMORY.md"]}}

## 2026-03-13 14:38:01 — TRIZ_APPLIED
- Task ID: 20260313-140712-9ca5
- Branch: codex/20260313-140712-9ca5-bagi-koda
- Title: System hardening audit
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы для устранения системных рисков без широкого rewrite: изоляция QA side effects, явная диагностика corruption и локальная сегментация hotspot-seams.
- Details: {"contradiction":"нужно резко снизить риск будущих регрессий и environment leaks, но не заходить в дорогой и опасный полный rewrite монолитов","principles":["1: сегментация (вынос scenario/resource/plan-fact helpers из page-hotspot)","10: предварительное действие (runtime-temp + clean-tree self-check для coverage)","24: посредник (context-aware JSON parser между raw SQLite payloads и runtime-моделью)"],"resolved":"убраны tracked QA side effects, critical corruption больше не маскируется fallback-ами, а самые рискованные seams page.tsx переведены на typed pure helpers"}

## 2026-03-13 14:53:13 — TRIZ_TRIGGER
- Task ID: 20260313-140712-9ca5
- Branch: codex/20260313-140712-9ca5-bagi-koda
- Title: баги кода
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["coderules","agents","codexmemory","qaimplementationlog","trizusagelog","coveragecritical","types2","coveragesummary","overlayaftersegmentsave","overlaydetect","playwrightafternewproject","projectopened","projectsaftercreate","qacontracts1771838837422","qacontracts1771838916370","qacontracts1771839629511","qacontracts1771839735372","qacontracts1771839753930","smokedragvsclick","smokefail","smokepopupfilled","smokepopupsyncstable","smokesegmentpopupfinal","tasksmoduleafterpopupedit","contracts","dbjsonsafetytest","202603131424systemhardeningaudit","planfactcontrolstest","planfactcontrols","resources"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-03-13 17:02:00 — TRIZ_TRIGGER
- Task ID: 20260313-155904-d92e
- Branch: codex/20260313-155904-d92e-weekly-otchet
- Title: weekly отчет
- Status: required
- Reasons: cross_module_conflict
- Summary: Weekly-реализация затронула одновременно `ui`, `api/persistence` и `core report engine`, при этом нужно было совместить legacy markdown-формат и текущую project model без отдельного route-sprawl.
- Details: {"crossModuleConflict":{"zones":["ui","api","core"],"zoneCount":3},"historyScan":{"sources":["plans/*","Docs/qa-implementation-log.md","Docs/change-ledger.md","CODEX_MEMORY.md"],"matchedSpecificWeeklyCase":false}}

## 2026-03-13 17:02:01 — TRIZ_APPLIED
- Task ID: 20260313-155904-d92e
- Branch: codex/20260313-155904-d92e-weekly-otchet
- Title: weekly отчет
- Status: applied
- Reasons: cross_module_conflict
- Summary: Применены TRIZ-принципы для встраивания weekly без тяжелого rewrite `page.tsx` и без размножения backend endpoints.
- Details: {"contradiction":"нужно добавить weekly-архив, legacy-import и project-level persistence сразу в нескольких слоях, но не раздувать систему новыми таблицами/роутами и не ломать существующие snapshot-контракты","principles":["1: сегментация (weekly engine и UI вынесены в отдельные `weeklyReports.ts` и `WeeklyReportPanel.tsx`)","24: посредник (explicit `weeklyReportLineConfig` связывает фиксированные строки legacy-отчета с живыми rollup по group/milestone)","10: предварительное действие (legacy parser + validation block generation до user-edit при битом mapping)"],"resolved":"weekly собран поверх существующего snapshot/persistence контура, legacy markdown импортируется в history, а генерация блокируется явной конфигурационной ошибкой вместо тихой деградации"}

## 2026-03-13 17:11:58 — TRIZ_TRIGGER
- Task ID: 20260313-155904-d92e
- Branch: codex/20260313-155904-d92e-weekly-otchet
- Title: weekly отчет
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["weekly","отчет","codexmemory","qaimplementationlog","trizusagelog","contracts","dbjsonsafetytest","dbmigrationstest","periodplanstest","modulehistorytest","initialstate","reconciliationtest","reports","periodreportstest","types","components","weeklyreportpanel","weeklyreportstest","weeklyreports"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"types"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"}]}}

## 2026-03-13 17:12:46 — TRIZ_TRIGGER
- Task ID: 20260313-155904-d92e
- Branch: codex/20260313-155904-d92e-weekly-otchet
- Title: weekly отчет
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["weekly","отчет","codexmemory","qaimplementationlog","trizusagelog","contracts","dbjsonsafetytest","dbmigrationstest","periodplanstest","modulehistorytest","initialstate","reconciliationtest","reports","periodreportstest","types","components","weeklyreportpanel","weeklyreportstest","weeklyreports"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"types"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"}]}}

## 2026-03-13 17:53:19 — TRIZ_TRIGGER
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: автоотчет периода
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Day-mode regression затронул одновременно `ui` и `core reports`, при этом рядом уже был свежий related history по legacy `Автоотчету периода`.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"sources":["plans/2026-03-12-1436-plan-fact-periods.md","Docs/qa-implementation-log.md","CODEX_MEMORY.md"]}}

## 2026-03-13 17:53:20 — TRIZ_APPLIED
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: автоотчет периода
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы для восстановления day-flow и перестановки блока без расширения persistence/API и без второго rewrite аналитики.
- Details: {"contradiction":"нужно вернуть рабочий daily flow и сделать автоотчет заметным наверху аналитики, но не раздувать и без того тяжелый analytics/page слой новыми сущностями и параллельной логикой","principles":["1: сегментация (выделен локальный render helper для панели auto report)","24: посредник (shared parser `parsePeriodReportDayValue` между day-input и range resolver)","10: предварительное действие (регрессия закреплена отдельным unit-test до финального прогона UI/QA)"],"resolved":"дневной диапазон снова детерминированно парсится, CTA в day-mode активируются, markdown modal открывается, а панель автоотчета отображается первой во вкладке `Аналитика`"}

## 2026-03-13 18:09:45 — TRIZ_TRIGGER
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: автоотчет периода
- Status: required
- Reasons: historical_recurrence
- Summary: Повторно всплыл дефект в том же legacy auto-report контуре: day-plan для будущей даты обнулялся, хотя Гант уже показывал плановые сегменты и загрузку.
- Details: {"historicalRecurrence":{"matched":true,"sources":["plans/2026-03-12-1436-plan-fact-periods.md","Docs/qa-implementation-log.md","Docs/change-ledger.md","CODEX_MEMORY.md"]},"evidence":{"reportFile":"План_периода_День_27.03.26_2026.03.13_17.58.md","projectId":"project-1771832570089-doqac","plannedBarsVisibleOnGantt":true,"reportPlannedHoursBeforeFix":0}}

## 2026-03-13 18:09:46 — TRIZ_APPLIED
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: автоотчет периода
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-принципы, чтобы выровнять report engine с каноническим планом задач без трогания snapshot/API/persistence.
- Details: {"contradiction":"нужно, чтобы будущий day-план совпадал с тем, что уже видно на Ганте, но нельзя переписывать persistence/API и нельзя подменять факт планом в plan-fact контуре","principles":["24: посредник (разделены planned vs actual collectors внутри report engine)","1: сегментация (плановый daily profile вынесен в `getPlannedTaskDailyHours`)","10: предварительное действие (регрессия закреплена unit-test и read-only проверкой на живом snapshot до финального QA)"],"resolved":"план теперь строится из `plannedDailyHours/segments/work`, а фактическая часть plan-fact по-прежнему использует assignment actuals; future day report перестал обнуляться"}

## 2026-03-13 18:14:00 — TRIZ_TRIGGER
- Task ID: 20260313-172514-e32d
- Branch: codex/20260313-172514-e32d-sohranenie-dannyh-proekta
- Title: полная DB-backed персистентность workspace
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Workspace-persistence fix затронул одновременно `ui`, `api` и `core/db`, а history scan показал прямой рецидив проблем вокруг teardown autosave, shared filters и critical-path toggle persistence.
- Details: {"crossModuleConflict":{"zones":["ui","api","core"],"zoneCount":3},"historicalRecurrence":{"matched":true,"sources":["plans/2026-03-11-1324-critical-path-visual-toggle.md","plans/2026-03-10-1827-shared-task-view-filters.md","Docs/qa-implementation-log.md","CODEX_MEMORY.md"]}}

## 2026-03-13 18:14:01 — TRIZ_APPLIED
- Task ID: 20260313-172514-e32d
- Branch: codex/20260313-172514-e32d-sohranenie-dannyh-proekta
- Title: полная DB-backed персистентность workspace
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы, чтобы сделать exact workspace restore без тяжелого переписывания монолитного `page.tsx` и без размножения ad-hoc persistence слоев.
- Details: {"contradiction":"нужно сохранять и восстанавливать полный workspace state во всех слоях, но нельзя разнести persistence по десяткам локальных состояний и ломать legacy save/load payload","principles":["1: сегментация (вынесен отдельный `projectViewState` helper вместо инлайнового persistence в `page.tsx`)","24: посредник (единый `workspace v2` документ и backend restore endpoint между DB и UI)","10: предварительное действие (full `saveProjectState` перед named save и fail-fast contract tests на `view_state`/workspace restore)"],"resolved":"reload/save/load теперь работают через один канонический workspace-документ, legacy payload остается совместимым и не очищает artifacts, а `viewState` сохраняется в БД отдельно от domain diff-очереди"}

## 2026-03-13 18:16:01 — TRIZ_TRIGGER
- Task ID: 20260313-172514-e32d
- Branch: codex/20260313-172514-e32d-sohranenie-dannyh-proekta
- Title: сохранение данных проекта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["сохранение","данных","проекта","codexmemory","qaimplementationlog","trizusagelog","routes","snapshots","state","contracts","dbjsonsafetytest","dbmigrationstest","apihttpmethodfallbacktest","202603131745workspacepersistence","projectviewstatetest","projectviewstate"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"данных"}]}}

## 2026-03-13 18:21:28 — TRIZ_TRIGGER
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: планы команды
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Формат shareable team plan затронул одновременно `ui`, `api/persistence` и `core markdown/range engine`, при этом рядом уже был свежий контекст по legacy/team planning flows.
- Details: {"crossModuleConflict":{"zones":["ui","api","core"],"zoneCount":3},"historicalRecurrence":{"matched":true,"sources":["plans/2026-03-12-1436-plan-fact-periods.md","Docs/qa-implementation-log.md","Docs/change-ledger.md","CODEX_MEMORY.md"]}}

## 2026-03-13 18:21:29 — TRIZ_APPLIED
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: планы команды
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы, чтобы перевести team plan в employee-facing формат без отдельного employee-directory и без второй параллельной модели периодов.
- Details: {"contradiction":"нужно дать сотрудникам shareable daily/weekly план с telegram identity и без финансов, но нельзя заводить новый справочник людей и нельзя дублировать period-range engine еще одним особым потоком","principles":["1: сегментация (frontend/backend range helpers и employee-block rendering выделены отдельно от legacy auto-report)","24: посредник (`telegramTag` добавлен в существующую resource model и переиспользован сразу в каталоге, payload и markdown)","10: предварительное действие (новый формат закреплен frontend helper test + backend contract test до финального QA)"],"resolved":"weekly теперь строится от выбранной даты на 7 календарных дней, markdown и preview не показывают деньги, а каждый сотрудник получает отдельный блок с ФИО и Telegram"}

## 2026-03-13 18:40:38 — TRIZ_TRIGGER
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: legacy автоотчет периода shareable-format
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Пользователь подтвердил, что исправление попало не в тот контур: новый формат был в `Планы команды`, а legacy `Автоотчет периода` продолжал выдавать старый markdown.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"sources":["plans/2026-03-12-1436-plan-fact-periods.md","Docs/qa-implementation-log.md","CODEX_MEMORY.md"]},"evidence":{"legacyMarkdownHeader":"# План периода: День 13.03.26","legacyFinancialLines":true,"teamPlanAlreadyFormatted":true}}

## 2026-03-13 18:40:39 — TRIZ_APPLIED
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: legacy автоотчет периода shareable-format
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы, чтобы перевести legacy `План периода` в employee-facing формат без удаления аналитического `plan-fact` контура и без нового persistence/API слоя.
- Details: {"contradiction":"нужно привести legacy `План периода` к shareable employee-format и дать custom weekly start, но нельзя ломать аналитический `plan-fact` режим и нельзя заводить еще один движок отчетов","principles":["1: сегментация (отдельно переформатирован только `mode === plan`, `plan-fact` оставлен аналитическим)","24: посредник (legacy plan переиспользует уже добавленный `telegramTag` из resource model вместо нового справочника)","10: предварительное действие (регрессия закреплена unit-test и headless preview smoke до финального отчета)"],"resolved":"legacy markdown и preview теперь используют заголовки `Daily/Weekly План`, weekly якорится от выбранной даты, финансовые строки убраны, сотрудники сгруппированы по персональным блокам с Telegram"}

## 2026-03-15 13:34:43 — TRIZ_TRIGGER
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: daily
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["daily","coderules","codexmemory","qaimplementationlog","trizusagelog","nodemodules","bettersqlite3","build","makefile","release","ba23eeee118cd63e16015df367567cb043fed872intermediate","config","periodplans","contracts","periodplanstest","components","teamplanspanel","reports","periodreportstest","periodreports","types"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"build"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"build"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"build"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"build"}]}}

## 2026-03-15 13:35:41 — TRIZ_TRIGGER
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: daily
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["daily","coderules","codexmemory","qaimplementationlog","trizusagelog","nodemodules","bettersqlite3","build","makefile","release","ba23eeee118cd63e16015df367567cb043fed872intermediate","config","periodplans","contracts","periodplanstest","components","teamplanspanel","reports","periodreportstest","periodreports","types"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"build"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"build"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"build"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"build"}]}}

## 2026-03-15 13:49:58 — TRIZ_APPLIED
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: add-segment schedulePreview parity
- Status: applied
- Reasons: historical_recurrence
- Summary: Применен TRIZ-подход, чтобы устранить повторяющееся расхождение между raw `tasksData` и derived `schedulePreview.scheduledTasks` без переписывания всего scheduler pipeline.
- Details: {"contradiction":"нужно сохранить split-сегменты после scheduler shift, но нельзя ломать существующий CPM/resource-leveling pipeline и нельзя переносить Гант на raw `tasksData` вместо расчетного preview","principles":["24: посредник (добавлен узкий helper-сдвиг explicit segments внутри scheduler, а не переписан весь recalc graph)","10: предварительное действие (debug-runner и focused unit test зафиксировали расхождение до финального smoke)","1: сегментация (исправлен только path с explicit `task.segments`, без вмешательства в задачи без сегментов)"],"resolved":"после add-segment flow `Гант` и `Таймлайн` больше не схлопывают split-сегменты в один бар при переходе через `recalculateProject()`"}

## 2026-03-15 14:15:00 — TRIZ_APPLIED
- Task ID: 20260313-174240-5bf5
- Branch: codex/20260313-174240-5bf5-daily
- Title: dependency semantics + isolated smoke runtime
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы, чтобы одновременно вернуть корректную dependency-semantics и убрать ложный smoke-fail от занятых preview-портов без ослабления isolated QA.
- Details: {"contradiction":"нужно сохранить прежнюю семантику FS/FF зависимостей после фикса сегментов и параллельно дать `qa:smoke:pr` работать рядом с уже поднятым preview, но нельзя откатывать segment-parity fix и нельзя переиспользовать чужой runtime из-за isolated DB","principles":["1: сегментация (scheduler fix ограничен no-segments веткой, QA fix вынесен в отдельный isolated runtime path)","24: посредник (`NEXT_PUBLIC_API_URL` использован как промежуточный канал между isolated backend port и dev frontend)","10: предварительное действие (smoke сначала переводится на dedicated ports, только потом повторно запускается полный `task:qa:agent`)"],"resolved":"dependency tests снова PASS, `qa:smoke:pr` проходит поверх занятого `3000/4000`, а `task:qa:agent -- --preview-mode restart` снова сохраняет preview checkpoint"}

## 2026-03-15 14:21:43 — TRIZ_TRIGGER
- Task ID: 20260315-131902-cbf1
- Branch: codex/20260315-131902-cbf1-sistemnost-ustraneniya-bagov
- Title: системное закрытие классов багов и эталонный import-core
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: History scan по import-flow подтвердил рецидивный класс дефекта `локальный CSV patch / raw column index`, а пилотный fix-path затронул одновременно `ui` и `core`.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"sources":["Docs/change-ledger.md (2026-02-23 service amount import)","Docs/qa-implementation-log.md (2026-02-25 Budget + Time Doctor start/work import fix; 2026-03-02 Time Doctor decision flow)","CODEX_MEMORY.md (service amount, schedule anchoring, Time Doctor decision contradictions)"]}}

## 2026-03-15 14:21:44 — TRIZ_APPLIED
- Task ID: 20260315-131902-cbf1
- Branch: codex/20260315-131902-cbf1-sistemnost-ustraneniya-bagov
- Title: системное закрытие классов багов и эталонный import-core
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы для вынесения semantic schema resolution из UI, для fail-fast ambiguity diagnostics и для controlled fallback вместо точечных `row[n]` фиксов.
- Details: {"contradiction":"нужно корректно принимать таблицы с переставленными или неполными колонками и одновременно сохранять быстрый happy-path по стандартным заголовкам без ручной настройки каждого нового кейса","principles":["1: сегментация (shared `columnResolver` и planner-слой вместо inline mapping в `page.tsx`)","10: предварительное действие (confidence/ambiguity diagnostics до apply)","24: посредник (resolved-column map между raw CSV и feature logic)","3: локальное качество (exact header / synonym / sample / canonical fallback как разные режимы resolution)"],"resolved":"Budget import и Time Doctor используют единый resolver, ambiguous/duplicate/low-confidence mapping блокирует confirm, manual override оформлен явно, а governance/templates требуют закрывать класс причины вместо симптома","fallback":"browser smoke for import tabs оставлен в `fixme` до стабилизации существующего Playwright baseline по workspace/tab navigation"}

## 2026-03-15 14:37:00 — TRIZ_TRIGGER
- Task ID: 20260315-143700-qa-cleanup
- Branch: codex/20260315-131902-cbf1-sistemnost-ustraneniya-bagov
- Title: fail-fast local QA mutations + orphan QA cleanup
- Status: required
- Reasons: historical_recurrence
- Summary: История governance/QA-log уже содержала повторяющийся класс дефекта `QA cleanup required, but local/manual path still leaks temp projects into working DB`.
- Details: {"historicalRecurrence":{"matched":true,"sources":["AGENTS.md / .memory-bank rules about mandatory QA cleanup","CODEX_MEMORY.md cleanup lessons","Docs/qa-implementation-log.md entries for isolated DB + cleanup"]}}

## 2026-03-15 14:37:01 — TRIZ_APPLIED
- Task ID: 20260315-143700-qa-cleanup
- Branch: codex/20260315-131902-cbf1-sistemnost-ustraneniya-bagov
- Title: fail-fast local QA mutations + orphan QA cleanup
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-принципы для отделения policy-check от e2e flow и для sweep-cleanup осиротевших QA-проектов вместо надежды на один happy-path cleanup call.
- Details: {"contradiction":"нужно сохранять быстрый локальный debug QA, но нельзя допускать загрязнение рабочей SQLite временными проектами даже при аварийном/ручном прогоне","principles":["1: сегментация (отдельный `qa-project-policy` и отдельный `qa-cleanup-projects` sweep)","10: предварительное действие (fail-fast guard до создания проекта на localhost)","24: посредник (cleanup utility между e2e flow и backend API)"],"resolved":"локальный Playwright-мутатор без `QA_E2E_DB_PATH` блокируется заранее, QA-проекты получили уникальный prefix `Codex QA`, prod runner делает pre/post sweep, а legacy мусор в локальной БД удаляется отдельной командой с проверяемым результатом","fallback":"остается риск ручных ad-hoc скриптов вне repo-helper, если они сознательно обходят policy-seam; для них оставлен явный recovery path `npm run qa:cleanup`"}

## 2026-03-15 15:05:52 — TRIZ_TRIGGER
- Task ID: 20260315-131902-cbf1
- Branch: codex/20260315-131902-cbf1-sistemnost-ustraneniya-bagov
- Title: системность устранения багов
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["системность","устранения","багов","coderules","projectcontext","qaplaybook","agents","codexmemory","qaimplementationlog","trizusagelog","nodemodules","bettersqlite3","build","makefile","release","ba23eeee118cd63e16015df367567cb043fed872intermediate","config","package","bugfixtemplate","template","qae2eisolated","components","projectslist","import","timedoctorimportplannertest","timedoctorimportplanner","helpers","prsmokespec","202603151331systemicbugfiximportcore","qacleanupprojects"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"}]}}

## 2026-03-15 15:06:00 — TRIZ_TRIGGER
- Task ID: n/a (default chat bugfix)
- Branch: `codex/20260315-131902-cbf1-systemic-qa-cleanup-followup`
- Title: stale projects list after external QA cleanup
- Status: required
- Reasons: historical_recurrence
- Summary: History scan по `CODEX_MEMORY.md` и `Docs/qa-implementation-log.md` подтвердил повторяющийся класс дефекта в QA cleanup flow: данные уже очищены, но UI still shows stale entities.
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"QA cleanup"},{"source":"CODEX_MEMORY.md","token":"QA project cleanup"}]}}

## 2026-03-15 15:06:01 — TRIZ_APPLIED
- Task ID: n/a (default chat bugfix)
- Branch: `codex/20260315-131902-cbf1-systemic-qa-cleanup-followup`
- Title: stale projects list after external QA cleanup
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-подходы для отделения backend cleanup от UI revalidation и закрытия дефекта на общем lifecycle seam.
- Details: {"contradiction":"нужно сохранять быстрый внешний cleanup QA-данных, но при этом пользовательский список должен сам показывать актуальное состояние без ручного поиска скрытого stale state","principles":["24: посредник (общий helper `projectListAutoRefresh` между window/document lifecycle и list fetch)","10: предварительное действие (QA rule: после cleanup обязателен UI revalidation-check)","1: сегментация (разделены backend cleanup и frontend revalidation seam)"],"resolved":"ProjectsList автоматически перечитывает данные на focus/pageshow/visibilitychange, а QA считает cleanup незавершенным, пока список не подтвердил исчезновение удаленных QA-сущностей"}

## 2026-03-15 15:10:27 — TRIZ_TRIGGER
- Task ID: 20260315-131902-cbf1
- Branch: codex/20260315-131902-cbf1-sistemnost-ustraneniya-bagov
- Title: системность устранения багов
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["системность","устранения","багов","coderules","projectcontext","qaplaybook","agents","codexmemory","qaimplementationlog","trizusagelog","nodemodules","bettersqlite3","build","makefile","release","ba23eeee118cd63e16015df367567cb043fed872intermediate","config","package","bugfixtemplate","template","qae2eisolated","components","projectslist","import","timedoctorimportplannertest","timedoctorimportplanner","helpers","prsmokespec","202603151331systemicbugfiximportcore","qacleanupprojects"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"}]}}

## 2026-03-15 16:15:19 — TRIZ_TRIGGER
- Task ID: 20260315-160904-d03f
- Branch: codex/20260315-160904-d03f-melkanie-proekta
- Title: мелькание проекта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["мелькание","проекта","nodemodules","bettersqlite3","build","makefile","release","ba23eeee118cd63e16015df367567cb043fed872intermediate","config","projectworkspaceloadkeytest","projectworkspaceloadkey"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"build"}]}}

## 2026-03-15 16:16:00 — TRIZ_TRIGGER
- Task ID: n/a (default chat bugfix)
- Branch: `codex/20260315-160947-5004`
- Title: restore segment-aware move shadow on gantt/timeline
- Status: required
- Reasons: historical_recurrence
- Summary: History scan по `plans/*`, `Docs/qa-implementation-log.md` и `Docs/change-ledger.md` подтвердил повторяемый класс дефекта в gantt drag/segment parity: окно задачи двигается, а сегментная геометрия выпадает из shared seam.
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"plans/smooth-segment-drag_5b05f682.plan.md","token":"ganttPreview / segments"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"precise segment drag"},{"source":"Docs/qa-implementation-log.md","token":"schedulePreview сохраняет split-сегменты"},{"source":"Docs/change-ledger.md","token":"d2883e1c precise segment drag"}]}}

## 2026-03-15 16:16:01 — TRIZ_APPLIED
- Task ID: n/a (default chat bugfix)
- Branch: `codex/20260315-160947-5004`
- Title: restore segment-aware move shadow on gantt/timeline
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-подходы для устранения противоречия между простым window-only preview и точной сегментной формой задачи без нового heavy UI-слоя.
- Details: {"contradiction":"нужно сохранить простой и быстрый drag-preview, но при этом показывать точную будущую форму split/gapped задачи и не терять её при drop","principles":["3: локальное качество (preview для gapped tasks строится по segment geometry, а не по общей рамке)","24: посредник (общий seam `src/lib/gantt/dragPreview.ts` между pointer math, schedule и JSX)","10: предварительное действие (preview заранее несет moved segments, чтобы drop использовал тот же shape)"],"resolved":"пунктирный shadow теперь рисуется сегментами с gap-ами, а explicit segments повторно применяются после успешного move-gate"}

## 2026-03-15 16:17:42 — TRIZ_APPLIED
- Task ID: 20260315-160904-d03f
- Branch: codex/20260315-160904-d03f-melkanie-proekta
- Title: мелькание проекта
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-подходы для отделения route identity от mutable workspace state в bootstrap-загрузке проекта.
- Details: {"contradiction":"нужно мгновенно перезагружать workspace при реальной смене проекта/route, но нельзя допускать повторный bootstrap при обычных изменениях state внутри уже открытого проекта","principles":["24: посредник (стабильный `buildProjectWorkspaceLoadKey` между route params и load-effect)","1: сегментация (разделение route identity и mutable workspace applier)","15: динамичность (state applier вынесен в ref и обновляется без перезапуска initial load-effect)"],"resolved":"ProjectApp больше не сбрасывает `isStateReady` и не зацикливает `/api/state` на живых изменениях внутри проекта; bootstrap выполняется только на смену route-target","fallback":"Полный вынос bootstrap/persistence logic из `src/app/page.tsx` в отдельный hook оставлен как follow-up, но текущий reload loop устранен без изменения контрактов"}

## 2026-03-15 16:18:43 — TRIZ_TRIGGER
- Task ID: 20260315-160947-5004
- Branch: codex/20260315-160947-5004-ten-zadachi
- Title: тень задачи
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["coderules","codexmemory","qaimplementationlog","trizusagelog","gantt","dragpreviewtest","dragpreview"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"gantt"}]}}

## 2026-03-15 16:36:12 — TRIZ_APPLIED
- Task ID: 20260315-131902-cbf1
- Branch: codex/20260315-131902-cbf1-sistemnost-ustraneniya-bagov
- Title: системность устранения багов
- Status: applied
- Reasons: qa_repeat_stage, cross_module_conflict, historical_recurrence
- Summary: Применен route/state seam для project tabs и seed-state skips вместо повторных локальных patch-ов на отдельные Playwright clicks.
- Details: {"contradiction":"нужно сохранить smoke-покрытие project flows на isolated dev runtime, но header controls страницы проекта в этом рантайме постоянно пересоздают DOM-узлы и делают click-based QA недетерминированным","principles":["24: посредник (переключение tabs через URL query `?tab=...` вместо прямого клика по нестабильному DOM-узлу)","10: предварительное действие (явная проверка seed prerequisites до сценария и skip при их отсутствии)","1: сегментация (разделение product navigation seam и setup-seam, чтобы smoke не зависел от header controls при подготовке данных)"],"resolved":"project page получила routable tab state, e2e helpers перестали кликать remount-heavy tabs, а fresh QA projects больше не пытаются создавать группы/overflow через нестабильный header ради несвязанного smoke сценария","fallback":"для обязательного покрытия gantt/segment smoke на fresh-project по-прежнему нужен отдельный стабильный bootstrap seam через API/state seed, если продукт захочет убрать skips"}

## 2026-03-15 16:49:07 — TRIZ_TRIGGER
- Task ID: 20260315-161942-2ebc
- Branch: codex/20260315-161942-2ebc-data-starta
- Title: дата старта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["старта","codexmemory","qaimplementationlog","202603151630projectstartmanualedit","projectstartdatesynctest","projectstartdatesync"],"matches":[{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"старта"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"старта"},{"source":"plans/2026-03-13-1745-workspace-persistence.md","token":"старта"},{"source":"plans/2026-03-15-1630-project-start-manual-edit.md","token":"старта"},{"source":"plans/smooth-segment-drag_5b05f682.plan.md","token":"старта"}]}}

## 2026-03-15 16:52:12 — TRIZ_APPLIED
- Task ID: 20260315-161942-2ebc
- Branch: codex/20260315-161942-2ebc-data-starta
- Title: дата старта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделены пользовательский старт проекта, расчетный rollup-старт и default-like sync зависимых диапазонов.
- Details: {"contradiction":"нужно позволить вручную менять старт существующего проекта и пересчитывать schedule от новой даты, но нельзя затирать выбранный `project.startDate` расчетным earliest start и нельзя переписывать заведомо кастомные kickoff/team/analytics диапазоны","principles":["1: сегментация (persisted `projectStartDate` отделен от расчетного `projectRollup.startDate`)","24: посредник (условия сдвига default-like зависимостей вынесены в helper `projectStartDateSync`)","10: предварительное действие (любая фактическая смена даты проходит через confirm-popup до запуска пересчета)"],"resolved":"ручной старт проекта снова меняется из шапки и переживает пересчет, а зависимые поля сдвигаются только пока остаются в default-like состоянии","fallback":"нужен отдельный browser smoke на сценарий cancel/confirm и проверку, что кастомные интервалы не затираются"}

## 2026-03-15 16:57:15 — TRIZ_TRIGGER
- Task ID: 20260315-161625-bc3e
- Branch: codex/20260315-161625-bc3e-kalendar-vizual
- Title: календарь визуал
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["календарь","визуал","coderules","codexmemory","qaimplementationlog","components","teamplanspanel","weeklyreportpanel","calendarpopover","inlinedatepicker","calendardatepickertest","calendardatepicker"],"matches":[{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"визуал"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"визуал"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"визуал"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"визуал"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"визуал"}]}}

## 2026-03-15 16:58:31 — TRIZ_TRIGGER
- Task ID: 20260315-161625-bc3e
- Branch: codex/20260315-161625-bc3e-kalendar-vizual
- Title: календарь визуал
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["календарь","визуал","coderules","codexmemory","qaimplementationlog","trizusagelog","components","teamplanspanel","weeklyreportpanel","calendarpopover","inlinedatepicker","calendardatepickertest","calendardatepicker"],"matches":[{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"визуал"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"визуал"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"визуал"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"визуал"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"визуал"}]}}

## 2026-03-15 17:05:24 — TRIZ_TRIGGER
- Task ID: 20260315-161124-0b23
- Branch: codex/20260315-161124-0b23-import-td
- Title: импорт ТД
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорт","codexmemory","qaimplementationlog","import","timedoctorimportplannertest","timedoctorimportplanner","202603151620tdimportmanualoverridesearch"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорт"},{"source":"Docs/qa-implementation-log.md","token":"импорт"}]}}

## 2026-03-15 17:38:00 — TRIZ_TRIGGER
- Task ID: 20260315-173117-00b3
- Branch: codex/20260315-173117-00b3-perenos-na-vyh
- Title: перенос на выходной
- Status: required
- Reasons: historical_recurrence
- Summary: Manual history scan found recurrence in the prior auto-duration fix for explicit segment load profiles.
- Details: {"historicalRecurrence":{"matched":true,"sources":["Docs/qa-implementation-log.md:5668","CODEX_MEMORY.md",".memory-bank/code-rules.md"],"signal":"previous bugfix explicitly introduced `hasExplicitSegmentLoadProfile`, but current `recalculateProject` only guarded `plannedDailyHours` and reopened the same defect class"}}

## 2026-03-15 17:39:00 — TRIZ_APPLIED
- Task ID: 20260315-173117-00b3
- Branch: codex/20260315-173117-00b3-perenos-na-vyh
- Title: перенос на выходной
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-duration and leveling were segmented into `fixed daily profile` vs flexible tasks through a shared helper.
- Details: {"contradiction":"планировщик должен уметь растягивать обычные задачи по capacity/spillover, но не должен переписывать пользовательский day-by-day segment profile после переноса задачи на выходной","principles":["1: сегментация (выделен отдельный класс fixed-profile задач)","3: локальное качество (особое поведение только для задач с explicit `segments.loadHours`)","24: посредник (общий helper `hasFixedDailyProfile` между auto-duration и leveling)"],"resolved":"задачи с explicit `segments.loadHours` больше не получают preview-only будние сегменты после weekend move; и auto-duration, и spillover-leveling используют один и тот же guard","fallback":"задачи с explicit segments без `loadHours` пока остаются в старой семантике и могут потребовать отдельного решения, если продукт подтвердит, что их геометрия тоже должна считаться фиксированной"}

## 2026-03-15 17:43:46 — TRIZ_TRIGGER
- Task ID: 20260315-173611-47b0
- Branch: codex/20260315-173611-47b0-import-skleyka
- Title: импорт склейка
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["импорт","склейка","import","timedoctorimportplannertest","timedoctorimportplanner"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"склейка"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорт"}]}}

## 2026-03-15 17:44:13 — TRIZ_TRIGGER
- Task ID: 20260315-173611-47b0
- Branch: codex/20260315-173611-47b0-import-skleyka
- Title: импорт склейка
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["импорт","склейка","trizusagelog","import","timedoctorimportplannertest","timedoctorimportplanner"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"склейка"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорт"}]}}

## 2026-03-15 17:45:12 — TRIZ_APPLIED
- Task ID: 20260315-173611-47b0
- Branch: codex/20260315-173611-47b0-import-skleyka
- Title: импорт склейка
- Status: applied
- Reasons: historical_recurrence
- Summary: Канонизирован task-title matching для Time Doctor: auto-pick и search используют один и тот же canonical seam, а project-wide fallback включается только после resource-scoped match.
- Details: {"contradiction":"нужно автоматически склеивать эквивалентные TD-задачи даже когда импортный title содержит шумовой suffix с ФИО, но нельзя расширить fuzzy-match так, чтобы разные project tasks начали склеиваться между собой","principles":["10: предварительное действие (канонизация task-title до сравнения и поиска)","1: сегментация (resource-scoped auto-pick оставлен первым, project-wide используется только как fallback)","24: посредник (общие helper-ы canonical match/search вместо разрозненной raw substring логики)"],"resolved":"planner теперь считает `BB6 - просмотр готового контента — Константин Ившин` и `BB6 - просмотр готового контента` одним canonical target для auto-pick и manual search","fallback":"browser smoke на Time Doctor modal с suffix-case пока не добавлен; регресс закрыт planner tests + deterministic QA checkpoint"}

## 2026-03-16 11:12:34 — TRIZ_TRIGGER
- Task ID: 20260315-173117-00b3
- Branch: codex/20260315-173117-00b3-perenos-na-vyh
- Title: перенос на вых
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["перенос","coderules","codexmemory","qaimplementationlog","trizusagelog","schedule","recalculateprojecttest","recalculateproject","segmentprofilestest","segmentprofiles"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перенос"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"schedule"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"schedule"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"schedule"}]}}

## 2026-03-16 12:02:00 — TRIZ_APPLIED
- Task ID: 20260316-114448-00b6
- Branch: codex/20260316-114448-00b6-qa-nightly
- Title: qa nightly
- Status: applied
- Reasons: historical_recurrence
- Summary: CI browser QA and workflow security checks were segmented away from local-only artifacts and unavailable GitHub features.
- Details: {"contradiction":"nightly/PR CI must use isolated SQLite and security checks, but GitHub runners do not have the ignored local `backend/data/gantt-bb.sqlite`, and private-repo code scanning is disabled, so the workflow was red even when product code was healthy","principles":["1: segmentation (split `copy local db` from `bootstrap fresh db` paths in the shared isolated-runner seam)","24: intermediary (reuse backend `db-cli migrate` as the schema-bootstrap intermediary instead of committing a seed DB)","35: parameter change (scope `zizmor` input down to `.github/workflows` and temporarily remove `codeql` from active CI until the repository feature is enabled)"],"resolved":"isolated Playwright QA now bootstraps a fresh schema when the source SQLite is absent, workflow security checks scan only repository workflows, and CI no longer includes a permanently failing `codeql` job without code scanning support","fallback":"tracked `backend/node_modules` still exist in the repository and should be removed in a follow-up so security/CI checks no longer depend on path scoping"}

## 2026-03-16 12:05:53 — TRIZ_TRIGGER
- Task ID: 20260316-114448-00b6
- Branch: codex/20260316-114448-00b6-qa-nightly
- Title: QA Nightly
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["nightly","workflows","qanightly","qaplaybook","codexmemory","qaimplementationlog","trizusagelog","qae2eisolated","qae2eisolatedtest"],"matches":[{"source":"Docs/qa-implementation-log.md","token":"nightly"}]}}

## 2026-03-16 12:13:01 — TRIZ_APPLIED
- Task ID: 20260316-120654-d9b2
- Branch: codex/20260316-120654-d9b2-vyhi-vremya
- Title: загрузка на выходном
- Status: applied
- Reasons: historical_recurrence
- Summary: Противоречие локализовано в shared planned-allocation seam: особое правило добавлено только для канонических `manualWorkingDates`, без расширения поведения на все случаи календарной недоступности.
- Details: {"contradiction":"нужно сохранить ресурсный календарь как источник spillover для обычных недоступных дней, но нельзя обнулять вручную разрешенный weekend day, который уже входит в каноническое окно задачи","principles":["3: локальное качество (особое правило только для `manualWorkingDates`)","24: посредник (фикс в общем helper `calculatePlannedResourceAllocation`, а не в UI heatmap rows)","1: сегментация (разделено поведение manual override и обычной недоступности ресурса)"],"resolved":"manual weekend dates теперь попадают в `resourceLoadMap/taskResourceLoadMap`, поэтому нижний блок загрузки совпадает с Гантом; non-manual unavailable dates сохраняют прежний spillover path","fallback":"если продукт захочет показывать в heatmap и план на non-manual calendar exceptions, нужно разделить `intent load` и `leveling spillover` в разные outputs вместо дальнейшего усложнения текущего helper-а"}

## 2026-03-16 12:13:01 — TRIZ_TRIGGER
- Task ID: 20260316-120654-d9b2
- Branch: codex/20260316-120654-d9b2-vyhi-vremya
- Title: загрузка на выходном
- Status: required
- Reasons: historical_recurrence
- Summary: History scan показал повтор того же класса дефекта: канонический manual weekend day уже сохранялся в задаче, но shared load accounting снова занулял его в нижнем блоке загрузки.
- Details: {"historicalRecurrence":{"matched":true,"sources":["Docs/qa-implementation-log.md:1943","Docs/qa-implementation-log.md:7623",".memory-bank/code-rules.md","CODEX_MEMORY.md"],"signal":"previous fixes aligned weekend task geometry and fixed-profile scheduling, but `calculatePlannedResourceAllocation` still treated manual weekend dates as unavailable and reopened Gantt-vs-load drift"}}

## 2026-03-16 12:14:50 — TRIZ_APPLIED
- Task ID: 20260316-120902-9b77
- Branch: codex/20260316-120902-9b77-skleyka-importa
- Title: поиск задачи Time Doctor
- Status: applied
- Reasons: historical_recurrence
- Summary: Search seam теперь расширяет meaningful query-фрагменты canonical source-task key-ами до фильтрации кандидатов.
- Details: {"contradiction":"поиск должен оставаться узким и не превращаться в неуправляемый fuzzy dropdown, но пользователь должен находить короткую target-задачу даже когда вводит только префикс импортного source-task","principles":["10: предварительное действие (canonical source-task keys готовятся заранее)","24: посредник (shared helper `buildTimeDoctorSearchKeys` между input query и candidate matcher)","3: локальное качество (semantic expansion включается только если query действительно совпадает с imported source task и имеет meaningful length)"],"resolved":"поиск `ДРП` для строки `ДРП - админ` теперь возвращает short target `Админ` и не подтягивает несвязанный `Коорд`; full planner suite и `qa:agent` остаются зелёными","fallback":"живой browser walkthrough модалки Time Doctor в этой сессии не выполнялся; остаточный риск ограничен UI-input/select слоем при зелёном planner seam"}

## 2026-03-16 12:14:50 — TRIZ_TRIGGER
- Task ID: 20260316-120902-9b77
- Branch: codex/20260316-120902-9b77-skleyka-importa
- Title: поиск задачи Time Doctor
- Status: required
- Reasons: historical_recurrence
- Summary: Ручной history scan подтвердил повторяемость дефекта в Time Doctor merge/search seam после прошлых фиксов suffix/project-wide search.
- Details: {"historicalRecurrence":{"matched":true,"sources":["plans/2026-03-02-1234-td-import-merge-override.md","plans/2026-03-15-1620-td-import-manual-override-search.md","Docs/qa-implementation-log.md:7291","Docs/qa-implementation-log.md:7737","Docs/triz-usage-log.md:1028","CODEX_MEMORY.md"],"signal":"manual search все еще literalized query input и терял semantic source-task context для коротких импортных префиксов вроде `ДРП`"}}

## 2026-03-16 12:28:23 — TRIZ_APPLIED
- Task ID: 20260316-120902-9b77
- Branch: codex/20260316-120902-9b77-skleyka-importa
- Title: видимый feedback поиска Time Doctor
- Status: applied
- Reasons: historical_recurrence
- Summary: Search feedback вынесен за пределы closed native select через visible count, empty-state и quick-pick chips.
- Details: {"contradiction":"нужно сохранить простой native select для merge target, но пользователь должен сразу видеть эффект ввода в search без открытия dropdown","principles":["23: обратная связь (показываем `Найдено: N` или `Ничего не найдено`)","24: посредник (quick-pick buttons между search input и native select)","3: локальное качество (дополнительная feedback-loop появляется только в локальном контуре карточки решения импорта)"],"resolved":"ввод в `Поиск задачи` теперь дает наблюдаемый отклик даже при закрытом select, а пользователь может выбрать совпадение прямо из quick-pick списка","fallback":"автоматизированный browser smoke в репозитории пока не добавлен; guard пока держится на headless verification в QA-логе и полном `qa:agent`"}

## 2026-03-16 12:28:23 — TRIZ_TRIGGER
- Task ID: 20260316-120902-9b77
- Branch: codex/20260316-120902-9b77-skleyka-importa
- Title: видимый feedback поиска Time Doctor
- Status: required
- Reasons: historical_recurrence
- Summary: Пользовательская коррекция показала, что functional search без наблюдаемого UI-feedback повторно выглядит как сломанный flow.
- Details: {"historicalRecurrence":{"matched":true,"sources":["Docs/qa-implementation-log.md:7494","Docs/triz-usage-log.md:1037","CODEX_MEMORY.md",".memory-bank/code-rules.md"],"signal":"после починки planner seam пользователь всё ещё видел 'ничего не происходит', потому что regress оказался в observable UI feedback, а не в match logic"}}

## 2026-03-16 12:33:00 — TRIZ_TRIGGER
- Task ID: 20260316-122156-c99f
- Branch: codex/20260316-122156-c99f-zagruzka-proekta
- Title: загрузка проекта
- Status: required
- Reasons: historical_recurrence
- Summary: History scan found a new user-visible regression in the same workspace persistence/load seam introduced on 2026-03-13.
- Details: {"historicalRecurrence":{"matched":true,"sources":["plans/2026-03-13-1745-workspace-persistence.md","Docs/qa-implementation-log.md:6230","CODEX_MEMORY.md:674"],"signal":"Save/Load moved to full workspace v2 recently, and the current regression reappeared in the same frontend restore path where transport/backend failures were hidden from the user"}}

## 2026-03-16 12:34:00 — TRIZ_APPLIED
- Task ID: 20260316-122156-c99f
- Branch: codex/20260316-122156-c99f-zagruzka-proekta
- Title: загрузка проекта
- Status: applied
- Reasons: historical_recurrence
- Summary: Workspace restore flow was segmented into explicit transport result + UI feedback, so confirm no longer looks dead on backend/network failure.
- Details: {"contradiction":"load confirm should stay simple and reusable, but it also must expose backend/transport failures instead of behaving like a dead button","principles":["23: feedback (explicit error block + busy indicator in pending-load modal)","24: intermediary (shared `{ ok, error }` restore result between backend response and UI)","1: segmentation (success/error transport state separated from modal presentation)"],"resolved":"`restoreProjectWorkspace` no longer collapses restore failures into silent booleans, and the same pending-load modal now shows spinner/disable/error feedback while keeping the destructive action context","fallback":"live browser mutation on working SQLite was not rerun because local Playwright mutations require isolated DB; residual risk is limited to visual modal wiring around the already covered shared seam"}

## 2026-03-16 12:34:02 — TRIZ_TRIGGER
- Task ID: 20260316-120902-9b77
- Branch: codex/20260316-120902-9b77-skleyka-importa
- Title: склейка импорта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["склейка","импорта","coderules","codexmemory","qaimplementationlog","trizusagelog","import","timedoctorimportplannertest","timedoctorimportplanner"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"склейка"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"склейка"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"склейка"},{"source":"plans/smooth-segment-drag_5b05f682.plan.md","token":"склейка"}]}}

## 2026-03-16 14:27:00 — TRIZ_TRIGGER
- Task ID: 20260316-122156-c99f
- Branch: codex/20260316-122156-c99f-zagruzka-proekta
- Title: загрузка проекта
- Status: required
- Reasons: historical_recurrence
- Summary: Error text exposed a second same-class issue: legacy DB drift for a column added after the bootstrap migration had already shipped.
- Details: {"historicalRecurrence":{"matched":true,"sources":["CODEX_MEMORY.md:572","backend/tests/contracts/db-migrations.test.mjs","Docs/qa-implementation-log.md"],"signal":"the exact repair pattern already existed for `tasks.planned_daily_hours`: applied migration marker + missing physical column on old SQLite"}}

## 2026-03-16 14:28:00 — TRIZ_APPLIED
- Task ID: 20260316-122156-c99f
- Branch: codex/20260316-122156-c99f-zagruzka-proekta
- Title: загрузка проекта
- Status: applied
- Reasons: historical_recurrence
- Summary: Added a dedicated repair migration for `resources.telegram_tag` and extended the migration contract seam to guard the whole defect class.
- Details: {"contradiction":"schema compatibility code should stay centralized in the legacy bootstrap, but released databases with an already applied marker still need newly added columns without destructive rebuilds","principles":["1: segmentation (separate repair migration instead of mutating the old applied migration)","24: intermediary (migration registry becomes the shared seam that repairs drift before runtime writes happen)","10: preliminary action (contract test reproduces `applied marker + missing column` before restore/load reaches runtime SQL insert)"],"resolved":"legacy SQLite now receives `resources.telegram_tag` via `20260316_resources_telegram_tag_repair`, so workspace restore no longer fails on resource inserts","fallback":"production/manual environments still need their normal restart/migration flow; this task validated local dev/runtime and contract coverage"}

## 2026-03-16 14:29:31 — TRIZ_TRIGGER
- Task ID: 20260316-120654-d9b2
- Branch: codex/20260316-120654-d9b2-vyhi-vremya
- Title: выхи время
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["время","coderules","codexmemory","qaimplementationlog","trizusagelog","schedule","resourceallocationtest","resourceallocation"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"время"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"время"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"schedule"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"schedule"}]}}

## 2026-03-16 14:57:07 — TRIZ_TRIGGER
- Task ID: 20260316-121234-c257
- Branch: codex/20260316-121234-c257-edinitsy-zadachi-segment
- Title: Единицы задачи (сегмент)
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["единицы","сегмент"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"сегмент"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"сегмент"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"сегмент"},{"source":"plans/2026-03-10-1840-task-segments-shared-base.md","token":"единицы"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"сегмент"}]}}

## 2026-03-16 15:01:37 — TRIZ_TRIGGER
- Task ID: 20260316-122156-c99f
- Branch: codex/20260316-122156-c99f-zagruzka-proekta
- Title: загрузка проекта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["загрузка","проекта","coderules","codexmemory","qaimplementationlog","trizusagelog","contracts","dbmigrationstest","apihttpmethodfallbacktest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"проекта"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"загрузка"}]}}

## 2026-03-16 15:04:20 — TRIZ_APPLIED
- Task ID: 20260316-122156-c99f
- Branch: codex/20260316-122156-c99f-zagruzka-proekta
- Title: загрузка проекта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: feedback/intermediary/segmentation: restore возвращает structured {ok,error}, confirm modal показывает busy/error state, legacy SQLite получает resources.telegram_tag через отдельную repair migration вместо изменения applied bootstrap
- Details: {"applied_at":"2026-03-16 15:04:20"}

## 2026-03-16 15:33:19 — TRIZ_TRIGGER
- Task ID: 20260316-152846-15cf
- Branch: codex/20260316-152846-15cf-ui-components
- Title: UI components
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["components","coderules","codexmemory"],"matches":[{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"components"},{"source":"Docs/qa-implementation-log.md","token":"components"}]}}

## 2026-03-16 15:34:00 — TRIZ_TRIGGER
- Task ID: 20260316-152358-3d65
- Branch: codex/20260316-152358-3d65-ruchnye-nastryoik-zadachi
- Title: ручной ввод часов в задаче
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Editing `task.work` in the left Gantt column collided with canonical `segments.loadHours`, so every recalculation restored stale segment totals and the visible input looked like a no-op.
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"sources":["plans/2026-02-20-1550-precise-segments-inline.md","plans/2026-02-23-1044-segment-load-popup.md","Docs/qa-implementation-log.md","CODEX_MEMORY.md"],"signal":"previous fixes made explicit segment metrics canonical for schedule/allocation, but manual task-total edit path still left stale segment totals intact"}}

## 2026-03-16 15:35:00 — TRIZ_APPLIED
- Task ID: 20260316-152358-3d65
- Branch: codex/20260316-152358-3d65-ruchnye-nastryoik-zadachi
- Title: ручной ввод часов в задаче
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: intermediary + dynamization + preliminary action: task-level work/workUnits edits now rebalance explicit segment metrics on the shared seam, so scheduler keeps the edited total instead of restoring stale segment sums.
- Details: {"contradiction":"explicit segment load profile must stay canonical for scheduling/allocation, but the user must still be able to edit task total hours or units from the left Gantt column without the value snapping back","principles":["24: intermediary (shared `rebalanceSegmentMetricTotal` seam between task-level edits and segment profile)","15: dynamization (explicit segment metrics rescale from the edited total instead of staying rigid stale values)","10: preliminary action (focused regressions plus isolated browser smoke on temporary SQLite before final preview)"],"resolved":"manual task-total edits now synchronize `segments.loadHours/unitCount` with the new total, so `recalculateProject` no longer overwrites the input and persistence survives reload","fallback":"repository smoke suite was not expanded in this task; the defect class is guarded by focused unit tests, isolated UI smoke, typecheck, and `qa:agent`"}

## 2026-03-16 15:36:13 — TRIZ_TRIGGER
- Task ID: 20260316-152157-d579
- Branch: codex/20260316-152157-d579-pereschet-gant
- Title: пересчет гант
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["пересчет","coderules","codexmemory","qaimplementationlog","schedule","projectrollupstalenesstest","projectrollupstaleness"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"schedule"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"schedule"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"schedule"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"schedule"}]}}

## 2026-03-16 15:37:03 — TRIZ_TRIGGER
- Task ID: 20260316-152157-d579
- Branch: codex/20260316-152157-d579-pereschet-gant
- Title: пересчет гант
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["пересчет","coderules","codexmemory","qaimplementationlog","trizusagelog","schedule","projectrollupstalenesstest","projectrollupstaleness"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"schedule"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"schedule"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"schedule"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"schedule"}]}}

## 2026-03-16 15:43:04 — TRIZ_TRIGGER
- Task ID: 20260316-152358-3d65
- Branch: codex/20260316-152358-3d65-ruchnye-nastryoik-zadachi
- Title: ручные настрйоик задачи
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["ручные","настрйоик","coderules","codexmemory","qaimplementationlog","trizusagelog","gantt","segmentstest","segments"],"matches":[{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"ручные"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"ручные"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"ручные"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"ручные"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"ручные"}]}}

## 2026-03-20 12:05:16 — TRIZ_APPLIED
- Task ID: 20260320-114948-ca28
- Branch: codex/20260320-114948-ca28-qa-nochnye
- Title: nightly qa invalid ELF
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-принципы для разделения root/backend dependency seam и добавления runtime-feedback для native addon вместо слепой проверки наличия файлов.
- Details: {"contradiction":"нужно запускать reproducible QA на чистом runner и одновременно не зависеть от vendored native build-артефактов из другой ОС","principles":["1: сегментация (разделены root/backend dependency preflight и workflow install stage)","10: предварительное действие (backend ci до nightly/PR smoke и preview)","23: обратная связь (валидация require('better-sqlite3'), а не только file presence)"],"resolved":"qa-e2e и preview теперь переустанавливают backend deps при invalid native addon; GitHub PR/nightly workflows ставят backend deps по backend/package-lock.json; backend/node_modules добавлен в gitignore"}

## 2026-03-20 12:05:16 — TRIZ_TRIGGER
- Task ID: 20260320-114948-ca28
- Branch: codex/20260320-114948-ca28-qa-nochnye
- Title: nightly qa invalid ELF
- Status: required
- Reasons: historical_recurrence
- Summary: History scan подтвердил, что текущий nightly crash является прямым продолжением уже зафиксированного follow-up про tracked `backend/node_modules`.
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"tracked backend/node_modules"},{"source":"CODEX_MEMORY.md","token":"Remove tracked backend/node_modules from git"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"backend/node_modules"}]}}

## 2026-03-20 12:24:02 — TRIZ_TRIGGER
- Task ID: 20260320-114948-ca28
- Branch: codex/20260320-114948-ca28-qa-nochnye
- Title: qa ночные
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["ночные","workflows","qanightly","qaplaybook","codexmemory","qaimplementationlog","trizusagelog","dependencypreflight","dependencypreflighttest","qae2eisolated","worktreefinishcore"],"matches":[{"source":"Docs/qa-implementation-log.md","token":"workflows"}]}}

## 2026-03-20 12:28:37 — TRIZ_TRIGGER
- Task ID: 20260316-153119-9532
- Branch: codex/20260316-153119-9532-determinirovannyy-feedback-loop
- Title: Детерминированный Feedback Loop
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["детерминированный","feedback","coderules","qaplaybook","agents","codexmemory","qaimplementationlog"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"детерминированный"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"детерминированный"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-03-23 16:09:09 — TRIZ_TRIGGER
- Task ID: 20260323-155813-bd93
- Branch: codex/20260323-155813-bd93-stsenarii-nomera
- Title: сценарии номера
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сценарии","номера","scenarios","scenarioepictransfertest","scenarioepictransfer"],"matches":[{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"номера"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"}]}}

## 2026-03-23 16:10:04 — TRIZ_TRIGGER
- Task ID: 20260323-155813-bd93
- Branch: codex/20260323-155813-bd93-stsenarii-nomera
- Title: сценарии номера
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сценарии","номера","trizusagelog","scenarios","scenarioepictransfertest","scenarioepictransfer"],"matches":[{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"номера"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"}]}}

## 2026-03-23 16:12:00 — TRIZ_TRIGGER
- Task ID: 20260323-155813-bd93
- Branch: codex/20260323-155813-bd93-stsenarii-nomera
- Title: сценарии номера
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Manual group numbering in scenario transfer regressed because numbering was split between group order and local child-task suffixing.
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"sources":["plans/2026-03-02-1213-scenario-epic-groups-transfer.md","Docs/qa-implementation-log.md","CODEX_MEMORY.md"],"signal":"previous scenario transfer work established group/epic structure, but manual group number still did not remain authoritative during project conversion"}}

## 2026-03-23 16:12:30 — TRIZ_APPLIED
- Task ID: 20260323-155813-bd93
- Branch: codex/20260323-155813-bd93-stsenarii-nomera
- Title: сценарии номера
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: segmentation + intermediary + dynamization: explicit numeric suffix in scenario group name now becomes a shared transfer ordinal reused by epic and child task names, with order-based fallback for legacy groups.
- Details: {"contradiction":"пользователь должен задавать номер группы прямо в её имени и получать тот же номер после переноса, но legacy/unnumbered groups должны продолжать работать без нового отдельного поля и без потери deterministic fallback","principles":["1: сегментация (выделен отдельный transferNumber/ordinal вместо неявного использования group order и локальных suffix-ов)","24: посредник (единый helper seam между scenario metadata и convertScenarioToProject)","15: динамичность (источник номера переключается: explicit suffix -> order fallback)"],"resolved":"перенос больше не расходится между parent epic и child tasks; группа `Курс № 18` создаёт `Урок № 18.1` и child titles `18.1 <task>`","fallback":"полный browser smoke сценарного переноса пока не добавлен; regression закрыт helper/unit tests, isolated smoke общего UI gate и live preview на `3000/4000`"}

## 2026-03-23 17:00:00 — TRIZ_APPLIED
- Task ID: 20260323-155134-bd7d
- Branch: codex/20260323-155134-bd7d-pravila-importa-zadach-iz-tai-mdoktora-v-pms
- Title: правила импорта задач из таймдоктора
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены segmentation + intermediary + preliminary action: naming rules вынесены в shared helper, planner и UI переведены на единый `source/effective` seam, а legacy compatibility зафиксирована regression-тестами.
- Details: {"contradiction":"нужно импортировать новые TD-задачи по каноническим именам пользователя, но нельзя потерять склейку и поиск по уже существующим legacy task titles проекта, включая структурные unknown title вне исходных 9 семейств","principles":["1: сегментация (отдельный helper `timeDoctorTitleRules` вместо разрастания static map и inline UI logic)","24: посредник (planner decision model хранит `sourceTaskName/effectiveTaskName/taskRuleMatch` между raw CSV и finalize/UI)","10: предварительное действие (focused parser/planner regressions, isolated browser smoke и deterministic QA до финального preview)"],"resolved":"Time Doctor import now derives canonical task names and legacy alias keys once, reuses them in preview/search/finalize, creates new tasks by canonical title, generically normalizes structured unknown `course.lesson + tail` titles, and still auto-picks/searches legacy tasks","fallback":"raw fallback сохранён только для полностью неструктурных title без `course.lesson`; isolated browser smoke на temp SQLite подтвердил preview `TD -> Импорт` и finalize для структурного unknown кейса"}

## 2026-03-23 17:00:00 — TRIZ_TRIGGER
- Task ID: 20260323-155134-bd7d
- Branch: codex/20260323-155134-bd7d-pravila-importa-zadach-iz-tai-mdoktora-v-pms
- Title: правила импорта задач из таймдоктора
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Новый слой title-normalization затрагивает shared import-core и UI consumer, а история репозитория уже фиксировала повторяющиеся регрессии именно в Time Doctor merge/search/import seams.
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"Time Doctor import decisions"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"shared import-core"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"manual override and search"},{"source":"Docs/qa-implementation-log.md","token":"Time Doctor import"},{"source":"CODEX_MEMORY.md","token":"Time Doctor merge/search"}]}}

## 2026-03-23 17:19:38 — TRIZ_APPLIED
- Task ID: 20260323-155434-f8cd
- Branch: codex/20260323-155434-f8cd-zagruzka-slotrudnikov
- Title: карта загрузки сотрудников после импорта из сценариев
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены `24 посредник`, `1 сегментация`, `15 динамичность`, `10 предварительное действие`: planned-load вычисление вынесено в snapshot+worker seam, UI держит last-good карту и versioned async recompute вместо zero-fallback.
- Details: {"contradiction":"карта загрузки должна всегда показывать истинные planned hours после любых изменений задач, но тяжелый пересчет не должен снова фризить открытие и редактирование больших проектов на main thread","principles":["24: посредник (shared worker/request-response seam между UI и planned-allocation core)","1: сегментация (lifecycle карты загрузки отделен от sync schedule/rollup path)","15: динамичность (fresh/stale/computing/error + retry/force-refresh вместо бинарного bypass)","10: предварительное действие (shared snapshot serializer, parity tests worker vs direct, large-project regression before final switch)"],"resolved":"load map больше не зануляется при превышении complexity threshold; пересчет идет off-main-thread, поздние ответы отбрасываются, а UI сохраняет последнюю валидную карту с явным статусом","fallback":"`src/app/page.tsx` все еще остается hotspot; при следующей декомпозиции стоит вынести orchestration planned-load worker/state в отдельный hook/controller seam"}

## 2026-03-23 17:19:38 — TRIZ_TRIGGER
- Task ID: 20260323-155434-f8cd
- Branch: codex/20260323-155434-f8cd-zagruzka-slotrudnikov
- Title: карта загрузки сотрудников после импорта из сценариев
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: История по `project-open-freeze` и повторным багам heatmap/planned-allocation подтвердила, что fix затрагивает общий `core + ui` seam и требует TRIZ-прохода до финального решения.
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"project-open-freeze"},{"source":"Docs/qa-implementation-log.md","token":"heatmap/load-map regressions"},{"source":"CODEX_MEMORY.md","token":"planned allocation / heatmap invariants"}]}}

## 2026-03-23 17:25:16 — TRIZ_TRIGGER
- Task ID: 20260323-155134-bd7d
- Branch: codex/20260323-155134-bd7d-pravila-importa-zadach-iz-tai-mdoktora-v-pms
- Title: Правила импорта задач из таймдоктора в PMS
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорта","задач","мдоктора","coderules","qaplaybook","codexmemory","qaimplementationlog","trizusagelog","import","timedoctorimportplannertest","timedoctorimportplanner","prsmokespec","202603231632tdimporttitlerules","timedoctortitlerulestest","timedoctortitlerules"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"задач"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"задач"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"задач"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"задач"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"задач"}]}}

## 2026-03-23 17:26:14 — TRIZ_TRIGGER
- Task ID: 20260323-155134-bd7d
- Branch: codex/20260323-155134-bd7d-pravila-importa-zadach-iz-tai-mdoktora-v-pms
- Title: Правила импорта задач из таймдоктора в PMS
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорта","задач","мдоктора","coderules","qaplaybook","codexmemory","qaimplementationlog","trizusagelog","import","timedoctorimportplannertest","timedoctorimportplanner","prsmokespec","202603231632tdimporttitlerules","timedoctortitlerulestest","timedoctortitlerules"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"задач"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"задач"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"задач"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"задач"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"задач"}]}}

## 2026-03-23 17:55:05 — TRIZ_TRIGGER
- Task ID: 20260323-155434-f8cd
- Branch: codex/20260323-155434-f8cd-zagruzka-slotrudnikov
- Title: загрузка слотрудников
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["загрузка","слотрудников","coderules","codexmemory","qaimplementationlog","trizusagelog","schedule","plannedresourceloadsnapshot","plannedresourceloadworkertest","plannedresourceloadworker","taskworkhourstest","taskworkhours","workers"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"schedule"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"schedule"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"загрузка"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"schedule"}]}}

## 2026-03-24 10:05:00 — TRIZ_APPLIED
- Task ID: 20260324-095400-9c72
- Branch: codex/20260324-095400-9c72-load-proekta
- Title: загрузка проекта из сохраненного файла
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены `1 сегментация`, `10 предварительное действие`, `11 заранее подстраховаться`: schema repair отделен в shared helper + отдельную migration, а seam защищен legacy-migration и cross-project restore regression tests.
- Details: {"contradiction":"saved workspace должен восстанавливаться в другой проект с теми же baseline/period-plan id, но existing legacy SQLite не должна падать из-за исторического глобального PRIMARY KEY на plan_baselines.id","principles":["1: сегментация (выделен отдельный `ensurePlanBaselinesTableSchema` вместо локального workaround в restore loop)","10: предварительное действие (repair migration применяет корректный `(project_id, id)` schema до пользовательского restore)","11: заранее подстраховаться (добавлены regression tests на legacy schema repair и cross-project restore с сохранением `baselineId`)"],"resolved":"backend restart теперь ремонтирует legacy `plan_baselines`, restore не конфликтует с baseline ids из сохраненного файла, а `period_plan_versions.baseline_id` сохраняет связь на импортированный baseline","fallback":"для окружений с manual-only DB migrations нужен стандартный rollout новой migration до пользовательского restore; UI smoke `load file -> confirm -> success` пока остается вне автоматического browser coverage"}

## 2026-03-24 10:05:00 — TRIZ_TRIGGER
- Task ID: 20260324-095400-9c72
- Branch: codex/20260324-095400-9c72-load-proekta
- Title: загрузка проекта из сохраненного файла
- Status: required
- Reasons: historical_recurrence
- Summary: История уже фиксировала regression в `workspace restore` seam и отдельный legacy-schema repair для `resources`; новый crash на `plan_baselines.id` потребовал TRIZ-прохода до выбора final fix-path.
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"Bugfix: load confirm no-op in workspace restore"},{"source":"Docs/qa-implementation-log.md","token":"Repair legacy SQLite drift for resources.telegram_tag"},{"source":"CODEX_MEMORY.md","token":"restoreProjectWorkspace"},{"source":"Docs/change-ledger.md","token":"workspace persistence"}]}}

## 2026-03-24 10:17:10 — TRIZ_TRIGGER
- Task ID: 20260324-095400-9c72
- Branch: codex/20260324-095400-9c72-load-proekta
- Title: load проекта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["проекта","coderules","codexmemory","qaimplementationlog","trizusagelog","contracts","dbjsonsafetytest","dbmigrationstest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"проекта"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"проекта"}]}}

## 2026-03-31 17:33:43 — TRIZ_TRIGGER
- Task ID: 20260331-172523-18c0
- Branch: codex/20260331-172523-18c0-bagkalendar
- Title: багкалендарь
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["багкалендарь","nodemodules","bettersqlite3","build","makefile","release","ba23eeee118cd63e16015df367567cb043fed872intermediate","config","components","calendarpopover","calendarpopovertest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"build"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"build"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"build"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"build"}]}}

## 2026-03-31 17:34:22 — TRIZ_APPLIED
- Task ID: manual-20260331-timeline-flat-order
- Branch: codex/dragtaskbug
- Title: порядок таймлайна как в ганте
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены `24 посредник`, `1 сегментация`, `15 динамичность`: порядок таймлайна вынесен в shared flat-Gantt seam, а legacy sort-state мягко мигрирован на него.
- Details: {"contradiction":"таймлайн должен оставаться плоским и удобным для чтения без строк групп/эпиков, но при этом не может жить на отдельной сортировке и расходиться с порядком тех же задач на Ганте","principles":["24: посредник (единый `ganttOrderIndex` между Gantt-sequence и timeline rows)","1: сегментация (отделён shared flat-order helper от view-specific рендера/фильтров)","15: динамичность (legacy `date_*` persisted mode автоматически переводится в `gantt`, а assignee-sort использует общий порядок как tie-break)"],"resolved":"Timeline default order now follows the flat Gantt sequence with dependency/title fallback for ambiguous siblings, and saved workspace view-state immediately receives the new order without manual reset","fallback":"полный `npm run qa:agent` остаётся заблокирован внешним lint/env debt (`QAB-001` + `.claude/worktrees/*` noise -> `spawnSync npm ENOBUFS`); targeted tests, typecheck и local preview status зафиксированы отдельно"}

## 2026-03-31 17:34:22 — TRIZ_TRIGGER
- Task ID: manual-20260331-timeline-flat-order
- Branch: codex/dragtaskbug
- Title: порядок таймлайна как в ганте
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Порядок задач в `Таймлайне` разошёлся с `Гантом`, потому что flat-view использовал отдельную date-sort логику, хотя продуктово это та же плоская проекция того же task-list.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"Feature: новый вид \"Таймлайн\" (task-level parity с Гант)"},{"source":"plans/2026-03-10-1827-shared-task-view-filters.md","token":"Изменение логики сортировки таймлайна"},{"source":"CODEX_MEMORY.md","token":"flat leaf ordering (`date_*`/`assignee_*`)"}]}}

## 2026-03-31 17:35:13 — TRIZ_APPLIED
- Task ID: 20260331-172523-18c0
- Branch: codex/20260331-172523-18c0-bagkalendar
- Title: багкалендарь
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены `1 сегментация`, `3 локальное качество`, `10 предварительное действие`: overlay invariant закреплен на одном shared seam `CalendarPopover`, слой поднят выше host popup/dialog, а regression зафиксирован unit-тестом.
- Details: {"contradiction":"calendar popover должен рендериться через portal вне scroll/overflow контейнеров, но при этом обязан оставаться визуально выше popup/dialog, который его открыл, без рассыпания локальных z-index патчей по потребителям","principles":["1: сегментация (shared z-layer вынесен в экспортируемый helper/constant вместо неявной inline class)","3: локальное качество (фикс внесен в общий seam `CalendarPopover`, а не в отдельные consumer screens вроде `page.tsx`)","10: предварительное действие (добавлен regression-test на shared overlay-layer до следующего UI restyle/refactor)"],"resolved":"portaled date pickers теперь остаются выше task popup `z-[1100]` и modal dialogs `z-[2000]`, потому что общий seam использует `z-[2100]`","fallback":"overlay taxonomy в приложении все еще живет числовыми классами в нескольких местах; если подобных popup/dialog слоев станет больше, следующий шаг — единый shared layer map/constants seam"}

## 2026-03-31 17:44:00 — TRIZ_TRIGGER
- Task ID: N/A
- Branch: main
- Title: перенос цепочки после предупреждения о перегрузке
- Status: required
- Reasons: historical_recurrence
- Summary: История по `backward drag / overload warning / chain modal` уже встречалась в QA-логе, поэтому новый регресс потребовал TRIZ-прохода до выбора финального fix-path.
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"Regression-nearby (task with successors, backward drag)"},{"source":"Docs/qa-implementation-log.md","token":"Bugfix P1: перегруз при переносе задач и расхождение heatmap/Gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"мягкое предупреждение о перегрузке при ручном переносе"},{"source":"CODEX_MEMORY.md","token":"task scheduling / overload invariants"}]}}

## 2026-03-31 17:45:00 — TRIZ_APPLIED
- Task ID: N/A
- Branch: main
- Title: перенос цепочки после предупреждения о перегрузке
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены `24 посредник`, `1 сегментация`, `10 предварительное действие`: confirmation-order вынесен в shared helper с явным follow-up, а регресс закрыт тестом до повторного включения в UI.
- Details: {"contradiction":"мягкое предупреждение о перегрузке должно разрешать ручной перенос, но не должно съедать следующий обязательный выбор пользователя про перенос всей цепочки зависимых задач","principles":["24: посредник (новый shared helper `resolveTaskTimingChangeFlow` между UI-gesture и state mutation)","1: сегментация (confirmation-flow разделён на решения `blocked / warn-overload / confirm-chain / apply-now` вместо inline веток)","10: предварительное действие (regression test на overload->chain добавлен до runtime wiring)"],"resolved":"после `Всё равно переместить` UI теперь либо показывает modal переноса цепочки, либо применяет перенос только когда follow-up действительно отсутствует","fallback":"browser-level drag smoke на сценарий `overload warning -> whole-chain modal` пока не добавлен; guard закрыт shared helper test + full qa:agent + локальный preview"}

## 2026-03-31 18:27:57 — TRIZ_TRIGGER
- Task ID: 20260331-173553-258f
- Branch: codex/20260331-173553-258f-peregruzka-i-narusheniya
- Title: перегрузка и нарушения
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["перегрузка","нарушения"],"matches":[{"source":"plans/2026-03-10-1825-actionable-overload-highlight.md","token":"нарушения"},{"source":"plans/2026-03-11-1324-critical-path-visual-toggle.md","token":"нарушения"},{"source":"Docs/qa-implementation-log.md","token":"перегрузка"}]}}

## 2026-03-31 18:49:00 — TRIZ_TRIGGER
- Task ID: manual-20260331-timeline-chronology
- Branch: codex/20260331-184002-92e0-taymlayn
- Title: хронология таймлайна с tie-break из ганта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Недавний фикс выровнял `Таймлайн` с `Гантом` слишком широко и сломал базовую хронологию, поэтому перед выбором нового fix-path потребовался TRIZ-pass.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"Bugfix P1: порядок задач в Таймлайне как в плоском Ганте"},{"source":".memory-bank/code-rules.md","token":"For Timeline task ordering"},{"source":"CODEX_MEMORY.md","token":"flat Gantt sequence"}]}}

## 2026-03-31 18:49:30 — TRIZ_APPLIED
- Task ID: manual-20260331-timeline-chronology
- Branch: codex/20260331-184002-92e0-taymlayn
- Title: хронология таймлайна с tie-break из ганта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены `3 локальное качество`, `24 посредник`, `15 динамичность`: comparator разделён на chronology-first и Gantt tie-break, UI label синхронизирован с правилом, а регрессии закреплены тестами.
- Details: {"contradiction":"таймлайн должен визуально согласовываться с Гантом для полностью одинаковых задач, но не должен терять собственную хронологическую читаемость и подчиняться глобальному порядку Ганта для всех строк","principles":["3: локальное качество (разные критерии применяются к разным ситуациям: chronology для всех rows, Gantt order только для exact same-day ties)","24: посредник (единый shared helper `compareByTimelineChronology` используется и в default mode, и как fallback в assignee-sort)","15: динамичность (UI label и rule sources синхронизированы с новой логикой без смены persisted mode `gantt`)"],"resolved":"default Timeline mode снова сортирует по `effectiveStartDate -> effectiveFinishDate`, а exact same-day ties и ambiguous same-slot cases остаются deterministic через shared Gantt order/dependency/title fallback","fallback":"persisted/internal mode name `gantt` сохранён для совместимости view-state; если позже потребуется большая ясность, можно отдельно переименовать enum с миграцией"}

## 2026-03-31 18:58:00 — TRIZ_TRIGGER
- Task ID: 20260331-184650-527a
- Branch: codex/20260331-184650-527a-peregruzka-i-narushgeniya
- Title: ложное нарушение MSO на одной дате
- Status: required
- Reasons: cross_module_conflict
- Summary: Fix-path затрагивает одновременно `ui` (`src/app/page.tsx`) и `core` (`src/lib/gantt/taskConstraintViolation.ts`), поэтому финальное решение прошло через короткий TRIZ-pass перед закрытием.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2}}

## 2026-03-31 18:58:30 — TRIZ_APPLIED
- Task ID: 20260331-184650-527a
- Branch: codex/20260331-184650-527a-peregruzka-i-narushgeniya
- Title: ложное нарушение MSO на одной дате
- Status: applied
- Reasons: cross_module_conflict
- Summary: Применены `24 посредник`, `35 изменение параметров`, `10 предварительное действие`: date-only constraint comparison вынесен в shared helper и переведён с raw timestamp на local-day semantics, после чего закреплён regression-test.
- Details: {"contradiction":"ограничение `Начать точно` должно оставаться строгим по пользовательской дате, но не должно ломаться из-за внутренних часовых сдвигов одного и того же календарного дня после ISO/UTC hydrate","principles":["24: посредник (shared helper `getTaskConstraintViolation` между UI и raw dates)","35: изменение параметров (сравнение по local calendar day вместо raw timestamp)","10: предварительное действие (unit-test на `31.03 00:00` vs `31.03 03:00` добавлен до финального wiring в `page.tsx`)"],"resolved":"ложные constraint violations на одном локальном дне исчезли и в live popup, и в move-preview validation","fallback":"constraint comparison пока используется только текущими consumer-ами в `page.tsx`; если появятся новые surfaces, их нужно подключать к тому же helper, а не дублировать inline switch"}

## 2026-03-31 19:07:41 — TRIZ_TRIGGER
- Task ID: 20260331-184002-92e0
- Branch: codex/20260331-184002-92e0-taymlayn
- Title: таймлайн
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["таймлайн","coderules","codexmemory","qaimplementationlog","trizusagelog","gantt","timelineviewtest","timelineview"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"таймлайн"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"gantt"}]}}

## 2026-03-31 19:13:11 — TRIZ_APPLIED
- Task ID: 20260331-184650-527a
- Branch: codex/20260331-184650-527a-peregruzka-i-narushgeniya
- Title: row-level highlight и hidden violations for done
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены `3 локальное качество`, `24 посредник`, `2 вынесение`: policy показа нарушений вынесен в shared helper, весь row-level шум убран, а completed-task filtering закрыт в одном месте вместо разрозненных JSX-веток.
- Details: {"contradiction":"нужно сохранить заметность реальных нарушений на активных задачах, но нельзя заливать красным всю строку и нельзя показывать устаревшие нарушения на уже завершённых задачах","principles":["3: локальное качество (красный accent оставлен только на task bar и `?`, а не на всём row-container)","24: посредник (shared helper `getTaskViolationVisibility` между raw violations и UI consumer-ами)","2: вынесение (done-task hiding изъят из отдельных consumer-веток и закреплён в едином display-policy seam)"],"resolved":"active tasks сохранили локальные violation affordances без row tint, а `done` задачи больше не показывают `?`, bar highlight, popup или inline violation block","fallback":"живой click-through browser smoke по матрице `todo violation -> done -> reopen` в этой сессии не запускался; покрытие держится на helper tests + static JSX seam check + full qa:agent + preview availability"}

## 2026-03-31 19:13:11 — TRIZ_TRIGGER
- Task ID: 20260331-184650-527a
- Branch: codex/20260331-184650-527a-peregruzka-i-narushgeniya
- Title: row-level highlight и hidden violations for done
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Fix-path затронул одновременно `ui` (`src/app/page.tsx`) и `core` (`src/lib/gantt/taskViolationVisibility.ts`), а repo-RAG показал прямой follow-up к старому правилу про actionable overload highlight и скрытие `?` у completed tasks.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"CODEX_MEMORY.md","token":"Limit task-level overload highlighting to actionable future tasks only"},{"source":"CODEX_MEMORY.md","token":"toggle done -> пропадает ?/red highlight"},{"source":"Docs/qa-implementation-log.md","token":"ложное критическое нарушение `Начать точно`"},{"source":"plans/2026-03-10-1825-actionable-overload-highlight.md","token":"нарушения"}]}}

## 2026-03-31 19:18:48 — TRIZ_TRIGGER
- Task ID: 20260331-184650-527a
- Branch: codex/20260331-184650-527a-peregruzka-i-narushgeniya
- Title: перегрузка и нарушгения
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["перегрузка","нарушгения","coderules","codexmemory","qaimplementationlog","trizusagelog","gantt","taskconstraintviolationtest","taskconstraintviolation","taskviolationvisibilitytest","taskviolationvisibility"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"gantt"}]}}

## 2026-03-31 19:52:10 — TRIZ_TRIGGER
- Task ID: 20260331-194316-0003
- Branch: codex/20260331-194316-0003-oshibki-narusheniy
- Title: ошибки нарушений
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["ошибки","нарушений","nodemodules","bettersqlite3","build","makefile","release","ba23eeee118cd63e16015df367567cb043fed872intermediate","config","schedule","calculateschedule","recalculateprojecttest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"build"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"ошибки"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"build"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"build"}]}}

## 2026-03-31 19:52:46 — TRIZ_APPLIED
- Task ID: 20260331-194316-0003
- Branch: codex/20260331-194316-0003-oshibki-narusheniy
- Title: ошибки нарушений
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены `24 посредник`, `2 вынесение`, `3 локальное качество`: parent-rollup переведён на child working-date union вместо старых parent overrides.
- Details: {"contradiction":"эпик должен оставаться лёгким summary-баром над детьми, но не может жить по собственным устаревшим calendar overrides и показывать weekend work там, где у детей его уже нет","principles":["24: посредник (единый helper `buildParentWindowFromChildren` связывает child schedule и parent rollup)","2: вынесение (stale parent `manualWorkingDates`/`breakDates`/`segments` исключены из источника истины)","3: локальное качество (weekend/manual dates сохраняются только когда реально присутствуют в child working dates)"],"resolved":"parent epic теперь берет `startDate/duration/breakDates/manualWorkingDates` из объединения child working dates, поэтому false weekend violations и неверный summary-range исчезают; legitimate child weekend остаётся видимым","fallback":"прямой browser smoke на конкретном пользовательском проекте не добавлялся; guard закрыт test-first regression, full `task:qa:agent` PASS и live preview `http://localhost:3000/gant/` + `http://localhost:4000/api/health`"}

## 2026-03-31 20:19:12 — TRIZ_APPLIED
- Task ID: 20260331-200555-998d
- Branch: codex/20260331-200555-998d-narusheniya-epiu
- Title: нарушения эпика
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены `24 посредник`, `3 локальное качество`, `2 вынесение`: для эпика выделены отдельные summary-seam и display-policy, а popup нарушений больше не переживает scroll/pan контекст.
- Details: {"contradiction":"эпик должен оставаться компактным summary-слоем над дочерними задачами, но не может одновременно жить как leaf-task consumer с violation affordances и split bar geometry; popup нарушений должен быть контекстным, но не должен зависать после scroll/pan","principles":["24: посредник (новый shared helper `buildTaskRenderSegments` и parent-aware `getTaskViolationVisibility`)","3: локальное качество (для parent включён отдельный continuous-span и полностью отключены task-level violation affordances)","2: вынесение (scroll/pan close-guard выведен из поведения popup, чтобы portal не жил дольше своего контекста)"],"resolved":"эпик больше не показывает `?`/critical popup, summary-bar идёт одним непрерывным span от первой до последней дочерней даты, а violations popup закрывается при scroll/pan/resize вместо визуального зависания","fallback":"interactive browser click-through `open popup -> pan/scroll` в этой сессии не выполнялся; покрытие держится на shared helper tests, full `qa:agent` PASS и live preview availability"}

## 2026-03-31 20:19:12 — TRIZ_TRIGGER
- Task ID: 20260331-200555-998d
- Branch: codex/20260331-200555-998d-narusheniya-epiu
- Title: нарушения эпика
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Fix-path одновременно трогает `ui` (`src/app/page.tsx`) и `core` (`src/lib/gantt/renderSegments.ts`, `src/lib/gantt/taskViolationVisibility.ts`), а repo-RAG показывает прямой follow-up к мартовским фиксам по parent-rollup и violation display-policy.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"эпик больше не показывает ложную работу в выходной и неверный диапазон"},{"source":"Docs/qa-implementation-log.md","token":"убрать красную подсветку всей строки и скрыть нарушения у done задач"},{"source":"CODEX_MEMORY.md","token":"Parent-rollup updated summary window only partially"},{"source":"CODEX_MEMORY.md","token":"shared display-policy seam"}]}}

## 2026-03-31 20:24:31 — TRIZ_TRIGGER
- Task ID: 20260331-200555-998d
- Branch: codex/20260331-200555-998d-narusheniya-epiu
- Title: нарушения эпиу
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["нарушения","coderules","codexmemory","qaimplementationlog","trizusagelog","gantt","taskviolationvisibilitytest","taskviolationvisibility","rendersegmentstest","rendersegments"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"gantt"}]}}

## 2026-04-01 11:16:00 — TRIZ_APPLIED
- Task ID: adhoc-nightly-20260401
- Branch: main
- Title: stabilize nightly coverage and perf gates
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены `1 сегментация`, `3 локальное качество`, `10 предварительное действие`: coverage/perf gate logic разделена по target/env и перестала полагаться на один скрытый набор предположений.
- Details: {"contradiction":"nightly guard должен оставаться узким и быстрым, но не может пропускать новые critical-path ветки и не должен краснеть из-за того, что GitHub Linux runner медленнее локальной машины","principles":["1: сегментация (critical coverage разбит на явные target manifests вместо одного общего списка seed tests)","3: локальное качество (perf baseline настраивается по среде исполнения, а не одним значением для всех машин)","10: предварительное действие (shared seam changes теперь должны явно тянуть dedicated coverage/perf gate до merge, а не ждать nightly)"],"resolved":"schedule coverage gate теперь включает `recalculateProject.test.ts`, perf guard выбирает baseline по `platform/arch` и `-gha`, поэтому ложные nightly failures по stale seed list и single-machine perf threshold сняты системно","fallback":"локальный `npm run qa:nightly` в этой сессии всё ещё упирается в отдельный Turbopack panic (`Failed to write app endpoint /page`); этот infra blocker не смешивался с coverage/perf fix и требует отдельного разбора"}

## 2026-04-01 12:25:00 — TRIZ_TRIGGER
- Task ID: manual-qa-toolbar-smoke-20260401
- Branch: worktree UI/QA hardening
- Title: project-page toolbar smoke + QA rule hardening
- Status: required
- Reasons: historical_recurrence
- Summary: History scan подтвердил повторяемость класса проблем `preview/smoke lock + environment-leaking browser QA` в `CODEX_MEMORY.md`, `Docs/qa-implementation-log.md`, `plans/*`.
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"CODEX_MEMORY.md","token":".next/dev/lock"},{"source":"Docs/qa-implementation-log.md","token":"browser manual smoke"},{"source":"plans/2026-03-13-1745-workspace-persistence.md","token":"qa:smoke:pr"}]}}

## 2026-04-01 12:25:01 — TRIZ_APPLIED
- Task ID: manual-qa-toolbar-smoke-20260401
- Branch: worktree UI/QA hardening
- Title: project-page toolbar smoke + QA rule hardening
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-подходы для разделения QA-runtime от обычного preview и для замены reachability-only верификации на живой browser guard.
- Details: {"contradiction":"нужно держать browser smoke изолированным от локального preview и одновременно не мутировать tracked workspace/tsconfig","principles":["1: сегментация (отдельный stable distDir и API-created QA workspace для smoke)","3: локальное качество (специальный PR smoke только для project-page toolbar/collapse)","24: посредник (shared helper seeding/open route instead of UI bootstrap setup)"],"resolved":"isolated smoke перестал зависеть от общего `.next/dev/lock`, seeded toolbar/collapse scenario стал детерминированным, а QA rules закрепили обязательность live browser evidence"}

## 2026-04-01 13:52:37 — TRIZ_TRIGGER
- Task ID: 20260331-173007-3e3e
- Branch: codex/20260331-173007-3e3e-gant-taymlayn
- Title: гант-таймлайн
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["таймлайн","qaplaybook","agents","codexmemory","qaimplementationlog","trizusagelog","eslintconfig","nextconfig","qadevserver","qadevservertest","qae2eisolated","qae2eisolatedtest","gantt","dependencyrendertest","dependencyrender","projectviewstatetest","projectviewstate","helpers","prsmokespec","tsconfig","202603311827gantttimelineflathelicopter","helicopterviewtest","helicopterview"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-04-01 14:01:00 — TRIZ_TRIGGER
- Task ID: manual-20260401-asana-dependency-arrows
- Branch: 20260401-134003-202e (worktree)
- Title: Возврат dependency-стрелок в Ганте в стиле Asana
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Перед финализацией history scan подтвердил прошлую попытку вернуть стрелки и последующее скрытие overlay; текущий diff затрагивает `ui + core` seam.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"dependency arrows by segments"},{"source":"Docs/qa-implementation-log.md","token":"Hide dependency arrows in Gantt timeline"},{"source":"Docs/change-ledger.md","token":"fs-same-day-dependency"}]}}

## 2026-04-01 14:01:01 — TRIZ_APPLIED
- Task ID: manual-20260401-asana-dependency-arrows
- Branch: 20260401-134003-202e (worktree)
- Title: Возврат dependency-стрелок в Ганте в стиле Asana
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы для возврата выразительных стрелок без возврата старой хрупкой overlay-логики.
- Details: {"contradiction":"нужно вернуть более информативные и красивые dependency-стрелки, но не reintroduce старую хрупкость geometry/sticky overlay и не окрасить лишние связи","principles":["1: сегментация (отдельные seams: anchor resolution, path geometry, overlay integration; scope ограничен только Gantt intra-group)","3: локальное качество (цвет зависит от точной нарушенной связи, а не от общего статуса строки/цепочки)","15: динамичность (маршрут выбирается по геометрии: forward lane vs right-side detour для overlap/backward)"],"resolved":"overlay возвращён только для видимых intra-group зависимостей, geometry построена на explicit anchors и rounded elbows, а нарушение привязано к конкретному dependency key"}

## 2026-04-01 14:06:00 — TRIZ_APPLIED
- Task ID: 20260331-173007-3e3e
- Branch: codex/20260331-173007-3e3e-gant-taymlayn
- Title: gantt/timeline toolbar + publish rescue
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-принципы для разделения “диагностики merge-конфликта” и “реального publish merge”, чтобы conveyor больше не портил local `main` ради обнаружения blocking files.
- Details: {"contradiction":"нужно автоматически публиковать task-ветку в local/origin main и одновременно не переводить local main в конфликтное состояние, если merge всё равно потребует ручного вмешательства","principles":["10: предварительное действие (non-mutating merge-tree preflight до реального git merge)","1: сегментация (отделение docs-only auto-resolve conflicts от blocking code/CODEX_MEMORY conflicts)","24: посредник (shared forecast helper между publish orchestration и regression tests)"],"resolved":"publish pipeline теперь сначала прогнозирует конфликтные файлы и останавливается до merge при blocking set, сохраняя чистый local main"}

## 2026-04-01 14:28:40 — TRIZ_TRIGGER
- Task ID: 20260401-134003-202e
- Branch: codex/20260401-134003-202e-zavisimosti
- Title: ЗАвисимости
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["зависимости","codexmemory","qaimplementationlog","trizusagelog","gantt","dependencyrendertest","dependencyrender","202604011350asanadependencyarrows"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"зависимости"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"зависимости"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"зависимости"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"зависимости"}]}}

## 2026-04-01 14:29:45 — TRIZ_APPLIED
- Task ID: 20260401-134003-202e
- Branch: codex/20260401-134003-202e-zavisimosti
- Title: ЗАвисимости
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Geometry dependency-стрелок вынесена в explicit anchor/path seam, overlay ограничен вкладкой Гант и intra-group связями, цвет зависит от точного dependency key.
- Details: {"applied_at":"2026-04-01 14:29:45"}

## 2026-04-01 15:17:18 — TRIZ_TRIGGER
- Task ID: 20260401-134259-2538
- Branch: codex/20260401-134259-2538-daily
- Title: daily
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["daily","coderules","codexmemory","qaimplementationlog","periodplans","contracts","periodplanstest","reports","periodreportstest","periodreports","weeklyreportstest","weeklyreports","schedule","segmentprofilestest","segmentprofiles"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"schedule"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"schedule"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"schedule"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"schedule"}]}}

## 2026-04-01 16:20:00 — TRIZ_TRIGGER
- Task ID: manual-20260401-operational-docs-publish
- Branch: main
- Title: Системная развязка publish-конфликтов для operational docs и idempotent resume
- Status: required
- Reasons: historical_recurrence
- Summary: History scan подтвердил регулярный повтор merge-конфликтов вокруг shared operational docs и ручного rescue уже начатого merge локального `main`.
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"Docs/qa-implementation-log.md","token":"publish preflight stops blocking merge conflicts before local-main merge"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"finish publish stabilization"},{"source":"CODEX_MEMORY.md","token":"task:finish:core entered real merge before detecting blocking conflict"}]}}

## 2026-04-01 16:20:01 — TRIZ_APPLIED
- Task ID: manual-20260401-operational-docs-publish
- Branch: main
- Title: Системная развязка publish-конфликтов для operational docs и idempotent resume
- Status: applied
- Reasons: historical_recurrence
- Summary: Применён структурный разрыв между task-local дельтами и shared snapshots плюс reentrant resume для уже начатого merge.
- Details: {"contradiction":"нужно сохранять общие operational docs и память как часть процесса, но нельзя продолжать платить merge-конфликтами и ручным rescue при каждом publish","principles":["1: сегментация (отделить task-local append-only deltas от shared snapshots)","10: предварительное действие (capture shared deltas до task commit/push)","24: посредник (runtime artifact store между task worktree и local main snapshots)","15: динамичность (publish/merge сначала распознаёт существующий same-task MERGE_HEAD и выбирает resume вместо нового merge)"],"resolved":"shared operational docs перестали входить в обычный task commit-path, их sync стал single-writer на local main, а publish/merge resume стал идемпотентным для уже начатого merge того же task branch"}

## 2026-04-03 18:46:15 — TRIZ_TRIGGER
- Task ID: 20260403-180754-509b
- Branch: codex/20260403-180754-509b-oshibki-perenosa-i-undo
- Title: ошибки переноса и Undo
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["ошибки","переноса","codexmemory","qaimplementationlog","modulehistorytest"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"ошибки"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"ошибки"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"ошибки"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"переноса"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"переноса"}]}}

## 2026-04-03 18:58:39 — TRIZ_TRIGGER
- Task ID: 20260403-184649-c008
- Branch: codex/20260403-184649-c008-ask-reuse-restart
- Title: ask|reuse|restart
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["reuse","restart","nodemodules","bettersqlite3","build","makefile","release","ba23eeee118cd63e16015df367567cb043fed872intermediate","config","worktreefinishcore","worktreefinishcoretest","worktreepreviewutils","worktreepreviewutilstest","worktreeqaagent","worktreeqaagenttest","worktreestart"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"build"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"build"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"build"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"build"}]}}

## 2026-04-03 18:58:49 — TRIZ_TRIGGER
- Task ID: 20260403-184649-c008
- Branch: codex/20260403-184649-c008-ask-reuse-restart
- Title: ask|reuse|restart
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"qaRepeatStage":{"stage":"typecheck","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["reuse","restart","trizusagelog","nodemodules","bettersqlite3","build","makefile","release","ba23eeee118cd63e16015df367567cb043fed872intermediate","config","worktreefinishcore","worktreefinishcoretest","worktreepreviewutils","worktreepreviewutilstest","worktreeqaagent","worktreeqaagenttest","worktreestart"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"build"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"release"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"build"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"build"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"build"}]}}

## 2026-04-03 19:00:40 — TRIZ_APPLIED
- Task ID: 20260403-184649-c008
- Branch: codex/20260403-184649-c008-ask-reuse-restart
- Title: ask|reuse|restart
- Status: applied
- Reasons: historical_recurrence, qa_repeat_stage
- Summary: Shared-port preview arbitration replaced with task-scoped runtime allocation, isolated Next artifacts, and task-owned restart/shutdown only.
- Details: {"contradiction":"нужно автоматически готовить preview для каждой задачи и убирать ручной ask/reuse/restart, но нельзя занимать общий .next/dev/lock и нельзя убивать чужие процессы на 3000/4000","principles":["1: сегментация (отдельный runtime на задачу вместо общего preview)","10: предварительное действие (порты и distDir выделяются заранее до запуска preview)","24: посредник (existing isolated dev runner reused as preview host instead of direct shared npm run dev:all)"],"resolved":"task conveyor preview получил dedicated frontend/backend ports, isolated distDir и state-tracked ownership; finish/qa flow больше не зависит от shared-port conflicts и не трогает foreign runtimes","fallback":"legacy manual npm run dev:all остаётся только вне task-managed preview flow"}

## 2026-04-03 19:19:00 — TRIZ_APPLIED
- Task ID: 20260403-184649-c008
- Branch: codex/20260403-184649-c008-ask-reuse-restart
- Title: ask|reuse|restart
- Status: applied
- Reasons: historical_recurrence
- Summary: Fresh-worktree dependency bootstrap moved from ad hoc manual recovery into shared `task:start`/`task:test` seams.
- Details: {"contradiction":"нужно, чтобы каждый новый task worktree был сразу готов к проверкам без ручного `npm ci`, но нельзя считать отсутствующие local `node_modules` кодовой регрессией и ждать, что первым всегда будет `qa:agent`","principles":["10: предварительное действие (dependency bootstrap на `task:start` до первого ручного запуска)","24: посредник (shared `ensureTaskWorktreeDependencies()` reused by `task:start`, `qa:agent` and `task:test`)","1: сегментация (разделение environment bootstrap-fail и code-fail через state/history/test wrapper)"],"resolved":"`task:start` теперь поднимает root/backend deps и пишет bootstrap status в state/history; `task:test` переиспользует тот же preflight для targeted vitest runs","fallback":"следующий полезный guard — end-to-end integration test для реального `git worktree` start/fail path; raw `npm test` в fresh task worktree остаётся возможным вручную, но больше не считается каноническим entrypoint"}

## 2026-04-03 20:02:00 — TRIZ_TRIGGER
- Task ID: 20260403-181536-182f
- Branch: codex/20260403-181536-182f-segmenty
- Title: Drawer segment fixes
- Event: `TRIZ_TRIGGER`
- Status: `required`
- Reasons: `cross_module_conflict`, `historical_recurrence`
- Summary: User-visible segment bugs crossed `ui` and shared segment/core seams, and repo history already contained repeated fixes around segmented task metrics.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["segment","drawer","norm","segments"],"sources":["CODEX_MEMORY.md","Docs/qa-implementation-log.md","plans/2026-02-23-1044-segment-load-popup.md","plans/2026-03-10-1840-task-segments-shared-base.md"]}}

## 2026-04-03 20:03:00 — TRIZ_APPLIED
- Task ID: 20260403-181536-182f
- Branch: codex/20260403-181536-182f-segmenty
- Title: Drawer segment fixes
- Event: `TRIZ_APPLIED`
- Status: `applied`
- Reasons: `cross_module_conflict`, `historical_recurrence`
- Summary: Вместо трёх локальных патчей применён один shared metric seam: topology changes now redistribute totals, norm tasks synchronize units and hours, and drawer delete reuses shared segment helpers.
- Details: {"contradiction":"нужно дать PM несколько способов редактировать сегменты и нормативные задачи, но при этом не допустить stale metric states между topology changes, norm conversion и drawer actions","principles":["1: сегментация (разделение topology-change и direct-edit режимов метрик)","10: предварительное действие (автоперераспределение totals при add/remove/duration до сохранения schedule)","24: посредник (shared helpers в src/lib/gantt/segments.ts вместо локальной логики drawer)"],"resolved":"удаление сегмента, norm sync и перераздача totals теперь проходят через единый seam и не оставляют частично stale segment metrics"}

## 2026-04-03 20:05:32 — TRIZ_TRIGGER
- Task ID: 20260403-181536-182f
- Branch: codex/20260403-181536-182f-segmenty
- Title: сегменты
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сегменты","architecturemap","coderules","codexmemory","qaimplementationlog","trizusagelog","gantt","segmentstest","segments","projectviewstatetest","projectviewstate","helpers","prsmokespec","projectcrudstatusspec","workspacestore"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"сегменты"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"сегменты"}]}}

## 2026-04-03 21:29:08 — TRIZ_TRIGGER
- Task ID: manual-20260403-deploy-task-load-boundary
- Branch: main
- Title: deployable backend task load model boundary
- Event: `TRIZ_TRIGGER`
- Status: `required`
- Reasons: `cross_module_conflict`
- Summary: Deploy blocker затронул `api` runtime и shared `core` helper: backend container падал на импорте repo-root модуля, хотя локальный full-repo path оставался зелёным.
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2}}

## 2026-04-03 21:29:09 — TRIZ_APPLIED
- Task ID: manual-20260403-deploy-task-load-boundary
- Branch: main
- Title: deployable backend task load model boundary
- Event: `TRIZ_APPLIED`
- Status: `applied`
- Reasons: `cross_module_conflict`
- Summary: Вместо docker-only workaround применён boundary-first fix: canonical helper moved inside backend runtime, frontend kept a shim, and a guard test now blocks future repo-root imports from `backend/src`.
- Details: {"contradiction":"нужно переиспользовать один task-load helper в frontend и backend, но production backend должен оставаться self-contained и не зависеть от repo-root файлов, которых нет в runtime artifact","principles":["2: вынесение (backend runtime больше не тянет repo-root helper напрямую)","24: посредник (frontend shim сохраняет старый import path поверх backend-owned canonical module)","10: предварительное действие (guard test заранее ловит новые backend -> repo-root imports)"],"resolved":"`taskLoadModel` теперь канонически живёт в `backend/src/lib`, frontend использует совместимый shim, а regression guard удерживает runtime-boundary invariant","fallback":"если появятся новые shared runtime helpers между frontend/backend, следующий безопасный шаг — вынести их в такой же backend-owned seam или в отдельный package boundary, а не возвращать imports из `backend/src` в repo-root `src`"}

## 2026-04-03 23:09:49 — TRIZ_TRIGGER
- Task ID: 20260403-224024-6348
- Branch: codex/20260403-224024-6348-vizual
- Title: визуал
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["визуал","helpers","prsmokespec","202604032255gantthierarchydrawerui"],"matches":[{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"визуал"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"визуал"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"визуал"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"визуал"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"визуал"}]}}

## 2026-04-08 13:17:10 — TRIZ_TRIGGER
- Task ID: 20260408-125609-25c0
- Branch: codex/20260408-125609-25c0-bag-importa-dedlayn
- Title: баг импорта дедлайн
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорта","дедлайн","import","timedoctoractualwindowtest","timedoctoractualwindow"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорта"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорта"},{"source":"Docs/qa-implementation-log.md","token":"импорта"}]}}

## 2026-04-08 13:34:00 — TRIZ_TRIGGER
- Task ID: 20260408-132504-10b3
- Branch: codex/20260408-132504-10b3-bagi-zavershi-zadachu
- Title: stabilize finish conveyor legacy preview tsconfig merge path
- Status: required
- Reasons: historical_recurrence
- Summary: History scan confirmed a repeated finish/publish seam around preview artifacts and publish blockers; the new report is another instance of the same conveyor defect family.
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"CODEX_MEMORY.md","token":"publish-stage merge conflicts from dirtying local `main`"},{"source":"CODEX_MEMORY.md","token":"tsconfig.json не получает одноразовых port-specific include"},{"source":"Docs/qa-implementation-log.md","token":"publish preflight stops blocking merge conflicts before local-main merge"}]}}

## 2026-04-08 13:34:01 — TRIZ_APPLIED
- Task ID: 20260408-132504-10b3
- Branch: codex/20260408-132504-10b3-bagi-zavershi-zadachu
- Title: stabilize finish conveyor legacy preview tsconfig merge path
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-принципы для превращения одноразовых preview-path конфликтов в общий канонический merge seam вместо ручного rescue локального `main`.
- Details: {"contradiction":"конвейер должен строго блокировать реальные кодовые merge-конфликты, но не должен останавливать publish на безопасном legacy-шуме от task-specific preview include paths в tsconfig","principles":["1: сегментация (выделить отдельный класс auto-resolvable legacy preview tsconfig conflicts вместо смешивания их с обычным code conflict set)","10: предварительное действие (нормализовать task-specific preview paths в canonical `preview-*` wildcard до решения merge/block)","24: посредник (общий resolver/seam для preflight, merge-state resume и actual merge resolution)"],"resolved":"finish/merge conveyor теперь одинаково распознает и авторазрешает legacy `tsconfig.json` preview-path conflicts в preflight, MERGE_HEAD resume и real merge flow; ручное редактирование `tsconfig.json` для publish rescue больше не должно требоваться","fallback":"любое отличие `tsconfig.json` сверх preview include normalization по-прежнему считается blocking code conflict и требует явного ручного решения"}

## 2026-04-08 13:40:06 — TRIZ_TRIGGER
- Task ID: 20260408-130102-69f6
- Branch: codex/20260408-130102-69f6-ploskyi-rezhim-bag-knopki
- Title: плоскйи режим баг кнопки
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["плоскйи","режим","кнопки","gantt","dependencyrendertest","dependencyrender","tsconfig","dependencyoverlaylayouttest","dependencyoverlaylayout"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"режим"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"режим"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"режим"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"режим"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"}]}}

## 2026-04-08 13:49:53 — TRIZ_APPLIED
- Task ID: 20260408-130102-69f6
- Branch: codex/20260408-130102-69f6-ploskyi-rezhim-bag-knopki
- Title: плоскйи режим баг кнопки
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Dependency overlay переведен на локально-адаптивную геометрию: leaf-row layout считает реальные Y-позиции, near-zero forward gap рендерится compact cubic hook, а плотные x-overlap stack-связи идут вертикальной цепочкой.
- Details: {"contradiction":"Нужно показать короткие и плотные зависимости аккуратно в текущем стиле, не возвращая правый detour/bus и не ломая уже рабочие forward/backward маршруты.","principles":["3 Local quality","15 Dynamization"],"applied_at":"2026-04-08 13:49:53 MSK"}

## 2026-04-08 14:05:00 — TRIZ_TRIGGER
- Task ID: 20260408-132504-10b3
- Branch: codex/20260408-132504-10b3-bagi-zavershi-zadachu
- Title: move preview review before finish conveyor
- Status: required
- Reasons: historical_recurrence
- Summary: History scan confirmed repeated preview/finish friction around preview ownership and user-facing completion flow.
- Details: {"historicalRecurrence":{"matched":true,"matches":[{"source":"CODEX_MEMORY.md","token":"task:finish:core preview gate"},{"source":"CODEX_MEMORY.md","token":"preview review must happen before `Заверши задачу`"},{"source":"README.md","token":"Preview готов:"}]}}

## 2026-04-08 14:05:01 — TRIZ_APPLIED
- Task ID: 20260408-132504-10b3
- Branch: codex/20260408-132504-10b3-bagi-zavershi-zadachu
- Title: move preview review before finish conveyor
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-принципы для отделения preview-review от finish conveyor и переноса его в стабильный pre-finish completion seam.
- Details: {"contradiction":"пользователь должен стабильно видеть preview перед publish, но сам finish conveyor не должен иногда останавливаться на отдельном interactive gate и ломать ожидаемый ритм завершения","principles":["1: сегментация (вынести preview-review из finish conveyor в completion step до команды `Заверши задачу`)","10: предварительное действие (preview готовится заранее через `task:qa:agent` и показывается сразу после основной работы)","24: посредник (repo governance + finish-state normalization удерживают новый flow без старого preview gate)"],"resolved":"preview-review теперь закреплен как pre-finish completion step с точным форматом ответа, а `task:finish:core` больше не требует `--preview ok|skip` и не зависает на exit 35","fallback":"если preview checkpoint не был подготовлен заранее, finish все равно продолжает publish без интерактивного gate; ответственность за показ preview перенесена на completion reply до finish"}

## 2026-04-08 14:08:54 — TRIZ_TRIGGER
- Task ID: 20260408-132504-10b3
- Branch: codex/20260408-132504-10b3-bagi-zavershi-zadachu
- Title: баги заверши задачу
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["заверши","задачу","coderules","projectcontext","qaplaybook","agents","codexmemory","qaimplementationlog","trizusagelog","readme","worktreedocconflicts","worktreedocconflictstest","worktreefinishcore","worktreefinishcoretest","worktreemainmergestate","worktreemainmergestatetest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"заверши"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-04-10 11:17:33 — TRIZ_TRIGGER
- Task ID: 20260410-105815-19b7
- Branch: codex/20260410-105815-19b7-perenos-zadachi
- Title: перенос задачи
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["перенос","helpers","prsmokespec","gantt","taskhierarchytest","taskhierarchy"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перенос"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"перенос"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"}]}}

## 2026-04-15 11:36:38 — TRIZ_TRIGGER
- Task ID: 20260415-111518-f0c7
- Branch: codex/20260415-111518-f0c7-perenos-daty-zadachi-iz-drawer
- Title: перенос даты задачи из drawer
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["перенос","drawer","coderules","components","calendarpopovertest","calendarpopover","crossprojectworkload","calendardatepickertest","gantt","segmentstest","segments","helpers","prsmokespec"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перенос"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"перенос"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"}]}}

## 2026-04-15 11:37:26 — TRIZ_TRIGGER
- Task ID: 20260415-111518-f0c7
- Branch: codex/20260415-111518-f0c7-perenos-daty-zadachi-iz-drawer
- Title: перенос даты задачи из drawer
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: User-visible segment date regression touched shared `ui` + `core` seams, and history already contained repeated fixes around drawer segments and shared date-picker consistency.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"sources":["CODEX_MEMORY.md","Docs/qa-implementation-log.md","Docs/change-ledger.md","plans/2026-02-20-1550-precise-segments-inline.md","plans/2026-03-10-1840-task-segments-shared-base.md"]}}

## 2026-04-15 11:37:27 — TRIZ_APPLIED
- Task ID: 20260415-111518-f0c7
- Branch: codex/20260415-111518-f0c7-perenos-daty-zadachi-iz-drawer
- Title: перенос даты задачи из drawer
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Вместо локального UI workaround применён shared seam fix: user-facing date inputs переведены на общий picker, а segment-start edits теперь повышаются до `MSO`, чтобы derived schedule не откатывал их назад.
- Details: {"contradiction":"пользователь должен свободно выбирать дату сегмента в drawer, но scheduler не должен трактовать этот явный manual edit как обычный ASAP-task и возвращать задачу к project start","principles":["5: объединение (один shared CalendarPopover/InlineDatePicker вместо смеси custom popup и native date input)","10: предварительное действие (manual segment start сразу превращается в `MSO` до следующего schedulePreview pass)","24: посредник (shared helper в `src/lib/gantt/segments.ts` удерживает constraint promotion вместо локальных consumer-side патчей)"],"resolved":"выбор даты сегмента теперь проходит через единый picker seam и сохраняется в derived schedule/Gantt после preview/reopen","fallback":"монолитный `src/app/page.tsx` всё ещё остаётся hotspot; следующие date-edit сценарии безопаснее вытаскивать в тот же shared seam, а не добавлять локальные input-paths"}

## 2026-04-15 11:40:00 — TRIZ_TRIGGER
- Task ID: adhoc-nightly-20260415
- Branch: main
- Title: QA nightly latest week stabilization
- Status: required
- Reasons: historical_recurrence
- Summary: History scan confirmed that the latest nightly failure continues the recurring repo-level class “QA guard red after infra/framework drift”, previously seen in March and on 2026-04-01.
- Details: {"historicalRecurrence":{"matched":true,"sources":["Docs/qa-implementation-log.md","Docs/change-ledger.md","plans/*"],"matches":["2026-03-16 nightly CI infra/security drift","2026-03-20 better-sqlite3 install drift","2026-04-01 nightly coverage/perf drift"]}}

## 2026-04-15 11:44:00 — TRIZ_APPLIED
- Task ID: adhoc-nightly-20260415
- Branch: main
- Title: QA nightly latest week stabilization
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-подходы для разделения двух противоречий: security-advisory fix и dev-runtime compatibility после патч-апдейта.
- Details: {"contradiction":"нужно немедленно обновить framework до patched security release и сохранить nightly green, но сам патч-апдейт не должен ломать isolated browser QA и требовать ручных обходов","principles":["1: сегментация (разделены security-gate fix и dev-runtime compatibility fix вместо маскировки общей красноты)","10: предварительное действие (clean npm ci как CI-aligned prerequisite перед оценкой runtime после framework bump)","24: посредник (allowedDevOrigins как явный посредник между localhost dev server и 127.0.0.1 browser QA)","35: изменение параметров (обновление Next.js до patched 16.2.3 вместо ослабления security gate)"],"resolved":"nightly security gate теперь проходит на patched Next.js, isolated Next runtime допускает browser QA на 127.0.0.1, а полная nightly цепочка снова green без снижения требований QA"}

## 2026-04-15 11:46:14 — TRIZ_TRIGGER
- Task ID: 20260415-111633-049d
- Branch: codex/20260415-111633-049d-konveyer-zadach
- Title: конвейер задач
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["конвейер","задач","coderules","projectcontext","agents","codexmemory","qaimplementationlog","worktreefinishcore","worktreestart","worktreetaskutils","worktreetaskutilstest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"задач"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"задач"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"задач"}]}}

## 2026-04-15 11:48:41 — TRIZ_APPLIED
- Task ID: 20260415-111633-049d
- Branch: codex/20260415-111633-049d-konveyer-zadach
- Title: конвейер задач
- Status: applied
- Reasons: historical_recurrence
- Summary: Применён TRIZ-pass: distinct naming формируется заранее из project/task seam, а cleanup удаляет только безопасно распознанный пустой managed container.
- Details: {"contradiction":"Нужно визуально различать task worktrees и не копить мусор в ~/.codex/worktrees, но нельзя вводить ручные имена и нельзя удалять неуправляемые или непустые каталоги.","principles":["1: сегментация (разделить managed task container и внутренний project-task worktree folder)","10: предварительное действие (вшить различимое имя в path ещё на task:start)","24: посредник (один shared helper seam для path construction и safe cleanup)"],"resolved":"task:start теперь создаёт ~/.codex/worktrees/<taskId>/<project>-<task-slug>, а task:finish:core удаляет только пустой managed task container после git cleanup.","fallback":"Уже существующие legacy worktrees сохраняют старые имена до пересоздания; cleanup намеренно не трогает non-managed и non-empty parent directories."}

## 2026-04-17 12:00:23 — TRIZ_TRIGGER
- Task ID: 20260417-115106-a3cf
- Branch: codex/20260417-115106-a3cf-konveyer-zadach
- Title: конвейер задач
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["конвейер","задач","coderules","projectcontext","agents","codexmemory","readme","worktreestart","worktreestarttest","worktreetaskutils","worktreetaskutilstest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"задач"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"задач"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"задач"}]}}

## 2026-04-17 12:02:40 — TRIZ_APPLIED
- Task ID: 20260417-115106-a3cf
- Branch: codex/20260417-115106-a3cf-konveyer-zadach
- Title: конвейер задач
- Status: applied
- Reasons: historical_recurrence
- Summary: Dirty-start bypass removed by separating fast task creation from safe source-tree cleanup and by moving recovery help into the preflight diagnostics instead of letting `--allow-dirty` continue.
- Details: {"contradiction":"нужно быстро стартовать новый task worktree из чата, но нельзя открывать новую ветку поверх незакоммиченных локальных изменений и терять видимость того, что осталось в dirty tree","principles":["1: сегментация (разделить block на dirty start и блок recovery guidance вместо обхода preflight)","10: предварительное действие (печатать actionable cleanup commands и structured dirty summary до любого git worktree add)","24: посредник (shared porcelain parser seam для staged/unstaged/untracked diagnostics без потери leading markers)"],"resolved":"`task:start` теперь блокирует dirty tree даже при `--allow-dirty`, а чат-конвейерные правила возвращают пользователя к cleanup с фактическим списком грязных файлов и безопасными следующими шагами","fallback":"исторические записи о старом allow-dirty поведении сохранены как история; canonical rules и script help переведены на clean-tree-only"}

## 2026-04-17 12:13:26 — TRIZ_TRIGGER
- Task ID: 20260417-120626-6c6f
- Branch: codex/20260417-120626-6c6f-chistka-papok-vorktrii
- Title: чистка папок ворктрии
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["чистка","папок","ворктрии","coderules","projectcontext","agents","codexmemory","worktreefinishcore","worktreetaskutils","worktreetaskutilstest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-04-17 12:13:27 — TRIZ_APPLIED
- Task ID: 20260417-120626-6c6f
- Branch: codex/20260417-120626-6c6f-chistka-papok-vorktrii
- Title: чистка папок ворктрии
- Status: applied
- Reasons: historical_recurrence
- Summary: Вместо ещё одного точечного удаления только текущего `<taskId>` применён shared hygiene fix: cleanup теперь различает real content и metadata-only tails, а также sweep-ит старые пустые managed task-id каталоги на общем корне worktrees.
- Details: {"contradiction":"нужно автоматически убирать пустые task-id каталоги из ~/.codex/worktrees, но нельзя рисковать удалением живых worktree или пользовательских/неуправляемых папок","principles":["1: сегментация (разделить managed task-id container, активный worktree child и metadata-only tails)","10: предварительное действие (каждый finish cleanup дополнительно sweep-ит orphan empty task-id directories, а не ждёт ручной уборки)","24: посредник (shared helper определяет \"эффективно пустой\" контейнер и переиспользуется в finish seam)"],"resolved":"task cleanup теперь удаляет metadata-only managed container текущей задачи и заодно дочищает старые orphan empty task-id каталоги под ~/.codex/worktrees, не трогая non-managed/non-empty folders","fallback":"allowlist metadata intentionally узкий; если появятся новые harmless OS tails, их нужно добавлять в shared helper, а не расширять удаление на произвольные скрытые файлы"}

## 2026-04-17 13:39:25 — TRIZ_APPLIED
- Task ID: 20260417-132938-93bf
- Branch: codex/20260417-132938-93bf-klin-ap
- Title: finish cleanup resume hardening
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-принципы для разделения task-state resume, git-registration и filesystem-tail cleanup, чтобы finish стал идемпотентным без рискованного broad delete.
- Details: {"contradiction":"нужно автоматически дочищать успешно опубликованную task-ветку даже после частичного сбоя cleanup, но нельзя угадывать чужую задачу на main и нельзя удалять произвольные каталоги, если git/worktree state уже разошёлся с файловой системой","principles":["1: сегментация (разделить выбор pending task state, git registration и filesystem-tail cleanup на отдельные решения)","10: предварительное действие (до прямого удаления path сначала проверять через `git worktree list`, что регистрация уже отсутствует)","24: посредник (shared `resolveFinishTaskState()` для resume из общего registry вместо привязки к текущей ветке)"],"resolved":"`task:finish:core` умеет продолжить cleanup/publish retry из local main по уникальному pending state, а detached worktree tail удаляется только после подтверждения, что git уже не считает path активным worktree","fallback":"если на main одновременно несколько pending task states, auto-resume intentionally не угадывает и требует явный `--branch`"}

## 2026-04-17 13:39:25 — TRIZ_TRIGGER
- Task ID: 20260417-132938-93bf
- Branch: codex/20260417-132938-93bf-klin-ap
- Title: finish cleanup resume hardening
- Status: required
- Reasons: historical_recurrence
- Summary: History scan подтвердил повторяющийся cleanup/publish defect class: task conveyor уже несколько раз лечил хвосты worktree hygiene, но partial cleanup всё ещё уходил в ручное удаление branch/path.
- Details: {"historicalRecurrence":{"matched":true,"sources":["Docs/qa-implementation-log.md","Docs/change-ledger.md","plans/*","CODEX_MEMORY.md"],"matches":["2026-02-24 task conveyor preview/local-main plan","2026-04-01 publish preflight local-main merge entry","2026-04-17 cleanup managed-container/orphan dirs learned rule"]}}

## 2026-04-17 16:00:54 — TRIZ_TRIGGER
- Task ID: 20260417-154129-4300
- Branch: codex/20260417-154129-4300-bmad-method
- Title: BMAD-METHOD
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["method","projectcontext","agents","readme","package","skills","bmadsync","bmadsynctest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-04-17 16:01:14 — TRIZ_TRIGGER
- Task ID: 20260417-155420-45ed
- Branch: codex/20260417-155420-45ed-andrej-karpathy-skills
- Title: andrej-karpathy-skills
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["andrej","karpathy","skills","agents"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-04-17 16:08:21 — TRIZ_TRIGGER
- Task ID: 20260417-155704-b4f9
- Branch: codex/20260417-155704-b4f9-multi-agent
- Title: multi-agent
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["multi","agent"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agent"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agent"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agent"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agent"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agent"}]}}

## 2026-04-21 18:00:04 — TRIZ_TRIGGER
- Task ID: 20260421-175109-6784
- Branch: codex/20260421-175109-6784-jtbd
- Title: JTBD
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["coderules","agents","template"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-04-22 11:47:57 — TRIZ_TRIGGER
- Task ID: 20260422-113740-c39e
- Branch: codex/20260422-113740-c39e-kalenadr-vizual-i-palitra
- Title: каленадрь визуал и палитра
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["каленадрь","визуал","палитра","components","calendarpopovertest","calendarpopover","inlinedatepicker"],"matches":[{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"визуал"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"визуал"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"визуал"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"визуал"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"визуал"}]}}

## 2026-04-22 11:52:00 — TRIZ_APPLIED
- Task ID: 20260422-113740-c39e
- Branch: codex/20260422-113740-c39e-kalenadr-vizual-i-palitra
- Title: каленадрь визуал и палитра
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены `1 сегментация`, `3 локальное качество`, `10 предварительное действие`: календарный overlay получил общий fixed-position helper с viewport clamp, а палитра проверена как уже восстановленная в `origin/main`.
- Details: {"contradiction":"date picker должен оставаться визуально привязанным к trigger внутри drawer и одновременно не зависеть от clipping/scrolling контейнеров и не выходить за край экрана","principles":["1: сегментация (позиционирование вынесено в shared helper `getCalendarPopoverPosition*`, а не в отдельные drawer call sites)","3: локальное качество (особое качество fixed/clamped overlay задано на `CalendarPopover`, сохраняя consumers простыми)","10: предварительное действие (unit regression на right-edge viewport clamp + live drawer smoke до финального статуса)"],"resolved":"drawer calendar stays inside viewport, remains above modal/drawer layers, and date selection is clickable; palette commit `ba568d3c` is confirmed merged into `origin/main`","fallback":"overlay taxonomy still uses numeric z-index classes; broader layer-map refactor remains unnecessary for this narrow fix"}

## 2026-04-22 13:34:00 — TRIZ_TRIGGER
- Task ID: 20260422-125751-b2d1
- Branch: codex/20260422-125751-b2d1-stsyenariy-po-byudzhetu
- Title: Сценарий по бюджету и дедлайну
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Фича затрагивает `ui + api + core`, а history scan нашёл повторяющиеся сценарные риски вокруг transfer slots, `plannedDailyHours`, расчёта finish/start и assignment units.
- Details: {"crossModuleConflict":{"zones":["ui","api","core"],"zoneCount":3},"historicalRecurrence":{"matched":true,"sources":["plans/*","Docs/qa-implementation-log.md","Docs/change-ledger.md",".memory-bank/*","CODEX_MEMORY.md"],"matches":["scenario transfer slot.hoursPerDay -> plannedDailyHours","assignment units derived from scenario slot","scenario start/finish after transfer","scenario optimizer and metrics drift"]}}

## 2026-04-22 13:34:30 — TRIZ_APPLIED
- Task ID: 20260422-125751-b2d1
- Branch: codex/20260422-125751-b2d1-stsyenariy-po-byudzhetu
- Title: Сценарий по бюджету и дедлайну
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Расчёт ограничений вынесен в отдельный helper, persistence сделан optional, а transfer снова опирается на slot как источник истины.
- Details: {"contradiction":"нужно добавить практические ограничения бюджета/дедлайна в сценарии и одновременно не сломать существующие сценарии, API route parity и перенос slot-профиля в проект","principles":["1: сегментация (новый planningConstraints helper вместо разрастания page.tsx и scheduler core)","10: предварительное действие (deadline preview строится виртуальным patch до мутации каталога)","24: посредник (planningConstraint optional JSON между UI/API/backend/workspace без смены route paths)","3: локальное качество (transferResourceId helper фиксирует slot.resourceId как reusable invariant)"],"resolved":"budget/deadline logic отделена от базового resource scheduler, дедлайн-рекомендации не мутируют каталог до кнопки, scenario persistence остаётся backward compatible, transfer использует constrained slot resource/daily load"}

## 2026-04-22 13:36:22 — TRIZ_TRIGGER
- Task ID: 20260422-114727-27bf
- Branch: codex/20260422-114727-27bf-kvartalnyy-taymlayn
- Title: квартальный таймлайн
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["квартальный","таймлайн","periodplans","contracts","periodplanstest","components","teamplanspanel","initialstate","pastperiod","comparepastperiod","planfactcontrols","projectviewstatetest","projectviewstate","reports","periodreportstest","periodreports","types","workspacestore","model","reportingcalendar","202604221310reportingcalendartimelinescale","reportingcalendartest","reportingcalendarmodel"],"matches":[{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"таймлайн"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"types"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-04-22 13:37:20 — TRIZ_TRIGGER
- Task ID: 20260422-125751-b2d1
- Branch: codex/20260422-125751-b2d1-stsyenariy-po-byudzhetu
- Title: сцыенарий по бюджету
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["сцыенарий","бюджету","codexmemory","qaimplementationlog","trizusagelog","routes","scenarios","contracts","dbjsonsafetytest","calculateresourcebasedschedule","scenariopageseams","transferunitstest","transferunits","types","workspacestore","model","scenarioplanningconstrainttest","202604221313scenariobudgetdeadline","planningconstraintstest","planningconstraints"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-04-22 13:43:00 — TRIZ_APPLIED
- Task ID: 20260422-114727-27bf
- Branch: codex/20260422-114727-27bf-kvartalnyy-taymlayn
- Title: квартальный таймлайн
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применён shared reporting-calendar seam вместо локальных календарных расчетов в UI/backend/report paths.
- Details: {"contradiction":"нужно быстро добавить week/cycle/quarter zoom в Гант/Таймлайн и отчеты, но нельзя размножить разные трактовки отчетного года, недель и циклов между UI, core и backend","principles":["1: сегментация (calendar math вынесена в отдельный canonical helper, UI занимается только отображением scale columns)","24: посредник (frontend facade/shim связывает UI с backend-compatible CommonJS helper без backend import из src)","3: локальное качество (в non-day scale отключены только date-changing drag/resize/split, клики и чтение bars сохранены)","10: предварительное действие (range resolution сначала нормализует canonical period, затем fallback на legacy saved periods)"],"resolved":"единая нумерация `ОГ YYYY/YY · квартал.цикл.неделя` используется для initial reporting periods, analytics/report options, team/period plans, backend generation и visual period columns","fallback":"старые persisted reportingPeriods и saved period plan versions не мигрируются; они остаются историческими payload, новые ranges строятся canonical helper-ом"}

## 2026-04-22 15:23:35 — TRIZ_TRIGGER
- Task ID: 20260422-144918-2fa2
- Branch: codex/20260422-144918-2fa2-zatraty-byudzheta
- Title: затраты бюджета
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["затраты","бюджета","202604221511timelinebudget","gantt","timelinebudgettest","timelinebudget"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"gantt"}]}}

## 2026-04-22 15:32:00 — TRIZ_APPLIED
- Task ID: 20260422-144918-2fa2
- Branch: codex/20260422-144918-2fa2-zatraty-byudzheta
- Title: затраты бюджета
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-подходы, чтобы добавить финансовую картину в helicopter timeline без смешивания с Гантом и без новой бюджетной математики.
- Details: {"contradiction":"нужно показать бюджет прямо в таймлайне по выбранным периодам, но не протащить бюджетные подписи в общий Гант UI и не раздуть page.tsx расчетами","principles":["1: сегментация (расчет вынесен в timelineBudget helper, UI-показ ограничен activeTab=timeline)","24: посредник (buildPeriodPlanReport остается источником плановой стоимости людей и сервисов)","3: локальное качество (budget labels и service row появляются только на недневных масштабах timeline)"],"resolved":"period header показывает project total, group/epic rows показывают только labor leaf-задач, сервисы вынесены отдельной строкой, а вкладка Гант не получает новых бюджетных элементов","fallback":"если на реальных данных row-level badges будут тесными, можно оставить header total и service row, а row-level суммы перенести в tooltip отдельной доработкой"}

## 2026-04-22 15:33:25 — TRIZ_TRIGGER
- Task ID: 20260422-151215-e547
- Branch: codex/20260422-151215-e547-planirovanie
- Title: планирование
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["планирование","coderules","agents","template"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-04-22 15:43:06 — TRIZ_TRIGGER
- Task ID: 20260422-153026-ec4c
- Branch: codex/20260422-153026-ec4c-taymlayn-dlya-grupp
- Title: таймлайн для групп
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["таймлайн","групп","skills","bmadadvancedelicitation","skill","methods","bmadagentanalyst","bmadskillmanifest","bmadagentarchitect","bmadagentdev","bmadagentpm","bmadagenttechwriter","explainconcept","mermaidgen","validatedoc","writedocument","bmadagentuxdesigner","bmadbrainstorming","brainmethods","steps","step01sessionsetup","step01bcontinue","step02auserselected","step02bairecommended","step02crandomselection","step02dprogressiveflow","step03techniqueexecution","step04ideaorganization","template","workflow"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"steps"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"workflow"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"template"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"групп"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"таймлайн"}]}}

## 2026-04-22 15:44:00 — TRIZ_APPLIED
- Task ID: 20260422-153026-ec4c
- Branch: codex/20260422-153026-ec4c-taymlayn-dlya-grupp
- Title: Codex-only BMAD skills
- Status: applied
- Reasons: historical_recurrence
- Summary: Устранён конфликт между Codex-only рабочей средой и BMAD update flow, который может заново создавать Claude skill entrypoints.
- Details: {"contradiction":"нужно убрать `.claude/skills`, чтобы Codex Desktop не предлагал повторный импорт, но сохранить обновляемые BMAD skills для Codex после `npm run bmad:update`","principles":["1: сегментация (разделён Codex source `.agents/skills` и legacy generated `.claude/skills`)","24: посредник (`scripts/bmad-sync.mjs` переносит сгенерированные Claude skills в Codex skills после BMAD update)","10: предварительное действие (`.gitignore` заранее игнорирует повторно созданный `.claude/skills` и держит `.agents/skills` видимым для git)"],"resolved":"Codex получает коммитимый `.agents/skills`, активные правила и README больше не указывают на `.claude/skills`, а `bmad:sync` предотвращает возврат popup после обновления BMAD","fallback":"`.cursor/skills`, `CLAUDE.md` и `.claude/launch.json` оставлены нетронутыми; их удаление возможно только отдельным явным решением"}

## 2026-04-22 16:00:19 — TRIZ_TRIGGER
- Task ID: 20260422-153026-ec4c
- Branch: codex/20260422-153026-ec4c-taymlayn-dlya-grupp
- Title: таймлайн для групп
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["таймлайн","групп","skills","bmadadvancedelicitation","skill","methods","bmadagentanalyst","bmadskillmanifest","bmadagentarchitect","bmadagentdev","bmadagentpm","bmadagenttechwriter","explainconcept","mermaidgen","validatedoc","writedocument","bmadagentuxdesigner","bmadbrainstorming","brainmethods","steps","step01sessionsetup","step01bcontinue","step02auserselected","step02bairecommended","step02crandomselection","step02dprogressiveflow","step03techniqueexecution","step04ideaorganization","template","workflow"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"steps"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"workflow"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"template"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"групп"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"таймлайн"}]}}

## 2026-04-22 16:01:14 — TRIZ_APPLIED
- Task ID: 20260422-153026-ec4c
- Branch: codex/20260422-153026-ec4c-taymlayn-dlya-grupp
- Title: таймлайн для групп
- Status: applied
- Reasons: cross_module_conflict
- Summary: Групповой календарный span добавлен через общий расчёт date-window, чтобы Gantt и helicopter timeline не расходились по правилам длительности.
- Details: {"contradiction":"нужно показать длительность группы прямо в Ганте, но не создавать второй независимый расчёт дат рядом с уже существующим timeline summary","principles":["1: сегментация (расчёт task date window вынесен из timeline-модуля в общий helper)","24: посредник (общий taskDateWindow стал посредником между core summary logic и UI Gantt bars)","10: предварительное действие (PR smoke теперь заранее проверяет наличие group summary bar)"],"resolved":"Gantt-группы используют тот же effective date window, что и timeline summaries; пользователь видит календарную полосу группы с количеством дней, а регрессия закрыта unit + browser smoke guard","fallback":"Бар пока показывает календарный span и название группы; progress/actual-hours summary можно добавить позже поверх того же window helper без изменения расчёта дат."}

## 2026-04-22 17:12:28 — TRIZ_TRIGGER
- Task ID: 20260422-170350-0378
- Branch: codex/20260422-170350-0378-seyvy
- Title: сейвы
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2}}

## 2026-04-22 17:14:27 — TRIZ_APPLIED
- Task ID: 20260422-170350-0378
- Branch: codex/20260422-170350-0378-seyvy
- Title: сейвы
- Status: applied
- Reasons: cross_module_conflict
- Summary: Применён helper-посредник для единого имени ручного сохранения в UI preview и persistence path.
- Details: {"contradiction":"нужно добавить название проекта в ручное имя сейва и одновременно не разнести форматирование между UI preview и фактическим сохранением","principles":["1: сегментация (выделена отдельная функция построения имени ручного сейва)","24: посредник (buildSavedStateName связывает введённое имя, projectName и timestamp для обоих consumer-ов)","10: предварительное действие (регрессия закреплена unit-test на точном пользовательском примере)"],"resolved":"диалог и сохранённая запись теперь строят одинаковое имя вида '<имя> <проект> <timestamp>'","fallback":"существующие сохранения не переименовывались; при пустом projectName используется 'Проект без названия'."}

## 2026-04-23 11:10:44 — TRIZ_TRIGGER
- Task ID: 20260423-100513-3eef
- Branch: codex/20260423-100513-3eef-sverka-vyplat
- Title: сверка выплат
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сверка","выплат","import","columnresolver","prsmokespec","202604231032importvyplatcsv","budget","paymentimportplannertest","paymentimportplanner"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"сверка"},{"source":"plans/2026-02-20-2214-plan-mode-only-governance.md","token":"сверка"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"budget"},{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"сверка"}]}}

## 2026-04-23 11:13:00 — TRIZ_APPLIED
- Task ID: 20260423-100513-3eef
- Branch: codex/20260423-100513-3eef-sverka-vyplat
- Title: сверка выплат
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Отделён import реальных выплат от legacy Budget CSV flow; повторный импорт стал scoped и без дублей.
- Details: {"contradiction":"нужно дать пользователю новый import реальных выплат с проектным фильтром и повторным применением, но нельзя пересоздавать задачи/ресурсы и нельзя затрагивать ручные выплаты","principles":["1: сегментация (отдельный payment planner, отдельный preview wizard, отдельная employee-level сверка)","2: вынесение (legacy Budget CSV UI отключён от пользовательского flow, логика выплат вынесена в paymentImportPlanner)","24: посредник (structured note-метаданные на import payment для scoped replace/dedupe)","35: изменение параметров (Budget явно разделяет начислено и выплачено, импорт читает только Сумма оплаты)"],"resolved":"повторный импорт пишет выплаты в resourcePayments без дублей, replace-mode чистит только свой scope, Budget показывает начислено/выплачено/сальдо, а несопоставленные сотрудники блокируют применение","debt":"legacy budgetImportPlanner/test оставлены в кодовой базе до отдельной зачистки неиспользуемого кода"}

## 2026-04-23 12:12:00 — TRIZ_APPLIED
- Task ID: 20260423-100513-3eef
- Branch: codex/20260423-100513-3eef-sverka-vyplat
- Title: сверка выплат
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Удалён весь historical dataset contour; Budget переведён на собственные данные проекта без внешнего markdown-анализа.
- Details: {"contradiction":"нужно жёстко убрать legacy historical dataset из продукта, но нельзя случайно потерять живой пользовательский смысл Budget и скрытые зависимости в расчётах плана","principles":["2: вынесение (полностью убран внешний dataset contour из UI/API/backend вместо маскировки warning)","3: локальное качество (Budget оставлен только на проектных данных, legacy route/loader/compare seam удалены)","24: посредник (проверка зависимости через shared budgetSummary seam до удаления, а не через предположение по UI)","35: изменение параметров (метрики Budget теперь считают план только по данным проекта и services, без подмешивания analysis markdown)"],"resolved":"удалены warning и блок прошлых циклов, вырезаны backend/frontend routes past-period, удалён client loader и compare module, снята techWorksCsv зависимость из legacy budget planner, а верхние KPI Budget больше не зависят от локальной папки Dataset","debt":"исторические упоминания past-period остались только в старых планах/исторических логах как audit trail и не участвуют в runtime"}

## 2026-04-23 12:26:40 — TRIZ_APPLIED
- Task ID: 20260423-100513-3eef
- Branch: codex/20260423-100513-3eef-sverka-vyplat
- Title: сверка выплат
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Удалён hidden historical dataset contour из Budget; верхние KPI больше не смешивают текущие проектные данные с внешним markdown-анализом, а future return допустим только как явный opt-in comparison flow.
- Details: {"applied_at":"2026-04-23 12:26:40"}

## 2026-04-23 16:37:33 — TRIZ_TRIGGER
- Task ID: 20260423-161144-7003
- Branch: codex/20260423-161144-7003-byudzhet-stsenariya
- Title: бюджет сценария
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["бюджет","сценария","scenarios","calculateresourcebasedschedule","planningconstraintstest","planningconstraints","scenariopageseams","transferunitstest","transferunits","schedulesummarytest","schedulesummary"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-04-23 17:51:00 — TRIZ_APPLIED
- Task ID: 20260423-161144-7003
- Branch: codex/20260423-161144-7003-byudzhet-stsenariya
- Title: бюджет сценария
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Для перепроверки budget-cycle сценариев устранено противоречие между каноническим 28-дневным reporting calendar и сохранённым 14-дневным snapshot в scenario planning.
- Details: {"contradiction":"нужно считать дедлайн и перенос сценария по каноническим 28-дневным циклам проекта, но сохранённые reportingPeriods в demo-state уже содержали 14-дневный snapshot и делали старый расчёт внешне валидным","principles":["3: локальное качество (scenario planning теперь выбирает канонические periods именно в budget/deadline seam, не переписывая весь project state на каждый render)","24: посредник (добавлен helper resolveScenarioPlanningReportingPeriods между page state и calculate/transfer flows)","35: изменение параметров (переключение источника истины с saved snapshot на getReportingPeriodsForYear(startDate), когда canonical cycles доступны)"],"resolved":"после пересчёта сценарий больше не принимает stale 14-дневные циклы за актуальные: deadline/forecast/transfer используют один и тот же 28-дневный календарь, а demo DB приведена к тому же источнику истины"}

## 2026-04-24 11:17:55 — TRIZ_TRIGGER
- Task ID: 20260424-111332-1c73
- Branch: codex/20260424-111332-1c73-stsenarii-dorabotka
- Title: сценарии доработка
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["сценарии","доработка"],"matches":[{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"доработка"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"сценарии"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"сценарии"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"сценарии"},{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"доработка"}]}}

## 2026-04-24 11:20:09 — TRIZ_APPLIED
- Task ID: 20260424-111332-1c73
- Branch: codex/20260424-111332-1c73-stsenarii-dorabotka
- Title: сценарии доработка
- Status: applied
- Reasons: historical_recurrence
- Summary: Убрана автоматическая пустая строка задачи из нового сценария без изменения ручного добавления строк.
- Details: {"contradiction":"новый сценарий должен быть чистым, чтобы пользователь сам задавал состав работ, но сценарный редактор должен сохранить быстрый путь к добавлению первой строки","principles":["2: вынесение (убрано автоматическое создание пустой строки из инициализации сценария)","15: динамичность (первая строка создается только явным действием пользователя через существующую кнопку)"],"resolved":"новый сценарий открывается без пустой задачи, при этом кнопка добавления строки без эпика остается доступной","fallback":"дополнительный empty-state текст не добавлялся, чтобы не расширять UI сверх запроса"}

## 2026-04-24 11:59:29 — TRIZ_APPLIED
- Task ID: 20260424-111332-1c73
- Branch: codex/20260424-111332-1c73-stsenarii-dorabotka
- Title: сценарии доработка
- Status: applied
- Reasons: historical_recurrence
- Summary: Добавлено контролируемое массовое назначение сотрудника по роли внутри одного сценарного эпика.
- Details: {"contradiction":"нужно ускорить однотипное назначение исполнителя по роли в эпике, но не менять скрыто задачи вне намерения пользователя","principles":["3: локальное качество (массовое действие ограничено текущим эпиком и primary role типа задачи)","10: предварительное действие (до массового применения показывается подтверждение с количеством строк)","23: обратная связь (пользователь выбирает: только текущая задача или все подходящие задачи)"],"resolved":"смена исполнителя в строке эпика предлагает назначить того же сотрудника остальным задачам этой роли в этом эпике; строки вне эпика и другие роли не затрагиваются","fallback":"роль определяется по первой preferred role типа задачи; multi-role распределение можно расширить отдельной задачей при появлении требования"}

## 2026-04-24 13:32:04 — TRIZ_TRIGGER
- Task ID: 20260424-130648-e989
- Branch: codex/20260424-130648-e989-progress-proekta
- Title: прогресс проекта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["прогресс","проекта","gantt","helicopterviewtest","helicopterview","reports","weeklyreports","progress"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"проекта"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"}]}}

## 2026-04-24 13:35:42 — TRIZ_TRIGGER
- Task ID: 20260424-130648-e989
- Branch: codex/20260424-130648-e989-progress-proekta
- Title: прогресс проекта
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["прогресс","проекта","trizusagelog","gantt","helicopterviewtest","helicopterview","reports","weeklyreports","progress"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"проекта"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"}]}}

## 2026-04-24 13:36:55 — TRIZ_APPLIED
- Task ID: 20260424-130648-e989
- Branch: codex/20260424-130648-e989-progress-proekta
- Title: прогресс проекта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence, qa_repeat_stage
- Summary: Единый planned-hours progress вынесен в shared helper и подключён к верхней панели, timeline/Gantt, аналитике и weekly; после smoke-регрессии group summary сохранён старый days-сигнал вместе с новым процентом.
- Details: {"applied_at":"2026-04-24 13:36:55"}

## 2026-04-24 14:05:14 — TRIZ_APPLIED
- Task ID: 20260424-111332-1c73
- Branch: codex/20260424-111332-1c73-stsenarii-dorabotka
- Title: сценарии доработка
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-подходы локализации изменений сценарного UI: убраны дублирующие surfaces, массовое назначение ограничено эпиком и ролью, расчётные данные перенесены в единую верхнюю summary-зону.
- Details: {"applied_at":"2026-04-24 14:05:14"}

## 2026-04-29 11:50:47 — TRIZ_TRIGGER
- Task ID: 20260429-113015-f04d
- Branch: codex/20260429-113015-f04d-propazha-proekta
- Title: пропажа проекта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["пропажа","проекта","projectworkspacepersistencetest","projectworkspacepersistence"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"проекта"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"проекта"}]}}

## 2026-04-29 12:21:11 — TRIZ_TRIGGER
- Task ID: 20260429-112417-c716
- Branch: codex/20260429-112417-c716-optimizatsiya-stsenariya
- Title: оптимизация сценария
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["оптимизация","сценария","contracts","dbjsonsafetytest","scenarioplanningconstrainttest","scenarios","planningconstraintstest","planningconstraints","types","202604291159scenariobudgetdeadlineoptimization"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-04-29 12:23:00 — TRIZ_APPLIED
- Task ID: 20260429-112417-c716
- Branch: codex/20260429-112417-c716-optimizatsiya-stsenariya
- Title: оптимизация сценария
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применен shared ready-queue optimizer для бюджетного, дедлайн и комбинированного режима без тяжелого solver в v1.
- Details: {"contradiction":"нужно строго соблюдать бюджет/дедлайн и одновременно не тормозить планирование тяжелым solver в v1","principles":["1: сегментация (режимы budget/deadline/budget_deadline имеют разные hard/soft приоритеты)","10: предварительное действие (feasibility diagnostics и рекомендации формируются вместе с расчетом)","24: посредник (shared ready-queue helper соединяет UI/API/core без дублирования алгоритма)"],"resolved":"устранены default-first-resource fallback для пустых строк, line-order простой готовых задач и отсутствие diagnostics для locked/budget/deadline причин","fallback":"multi-assignee split и полноценный solver остаются вне scope v1"}

## 2026-04-29 12:54:22 — TRIZ_TRIGGER
- Task ID: 20260429-120308-9ef8
- Branch: codex/20260429-120308-9ef8-skoroast-raboty
- Title: скорость MBA RUS
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Фикс затронул `ui` и `api` зоны, а repo-RAG показал повторяемые классы project-open persistence guard и isolated browser QA.
- Details: {"crossModuleConflict":{"zones":["ui","api"],"zoneCount":2},"historicalRecurrence":{"matched":true,"sources":["Docs/qa-implementation-log.md","Docs/change-ledger.md",".memory-bank/*","CODEX_MEMORY.md"],"matches":["project open/persistence guard","isolated Playwright DB","project page live browser evidence"]}}

## 2026-04-29 12:54:23 — TRIZ_APPLIED
- Task ID: 20260429-120308-9ef8
- Branch: codex/20260429-120308-9ef8-skoroast-raboty
- Title: скорость MBA RUS
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применены TRIZ-подходы для разведения “быстро показать большой проект” и “не сохранять при просмотре”.
- Details: {"contradiction":"большой проект должен открываться быстрее и может требовать внутренних нормализаций вида, но простое открытие не должно менять данные или дату обновления","principles":["1: сегментация (разделены передача state, read-only open guard и Gantt render hot path)","10: предварительное действие (сервер сжимает большой ответ до передачи клиенту)","24: посредник (клиентский baseline/interaction guard и серверный no-op guard между внутренней нормализацией и записью в SQLite)","3: локальное качество (Gantt lookup maps и пропуск same-value state updates уменьшают лишнюю работу на большом проекте)"],"resolved":"просмотр готового проекта не отправляет state-write и не меняет updatedAt; пустые/legacy viewState больше не сохраняются от внутренних default-синков; 3.0 MB state сжимается до 125619 B gzip / 106262 B brotli","fallback":"dev-browser long task total на локальной машине всё ещё заметен для 3000+ задач; следующий отдельный шаг при необходимости — виртуализация/порционная отрисовка строк Ганта"}

## 2026-04-29 12:58:27 — TRIZ_TRIGGER
- Task ID: 20260429-120308-9ef8
- Branch: codex/20260429-120308-9ef8-skoroast-raboty
- Title: скороасть работы
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["скороасть","работы","codexmemory","qaimplementationlog","trizusagelog","projectcrudstatusspec","contracts","dbprojectchangesnooptest","responsecompressiontest"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"работы"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"работы"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"работы"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-04-29 13:21:58 — TRIZ_TRIGGER
- Task ID: 20260429-131410-2c1c
- Branch: codex/20260429-131410-2c1c-optimizatsiya-stsenariev-2
- Title: оптимизация сценариев 2
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["оптимизация","сценариев"],"matches":[{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"сценариев"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"сценариев"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"сценариев"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"сценариев"},{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"оптимизация"}]}}

## 2026-04-29 13:29:45 — TRIZ_APPLIED
- Task ID: 20260429-131410-2c1c
- Branch: codex/20260429-131410-2c1c-optimizatsiya-stsenariev-2
- Title: безопасность, доступность и понятность действий сценария
- Status: applied
- Reasons: historical_recurrence
- Summary: Destructive delete, часто используемые действия редактора и optimizer review-flow разделены/переставлены без изменения API или модели данных.
- Details: {"contradiction":"нужно защитить сохраненные сценарии от случайного удаления, сделать частые действия доступными без прокрутки вниз и объяснить optimizer-action перед применением, но не усложнять сценарный API, хранение и обычную работу со списком","principles":["1: сегментация (иконка корзины только открывает prompt, подтверждающая кнопка отдельно запускает DELETE; controls отделены от конца длинной таблицы; optimizer разделен на fixed header/footer, scrollable review body и отдельный scrollable action list)","10: предварительное действие (перед удалением фиксируются id и имя сценария для явного review пользователем; добавление строк/групп доступно перед таблицей; optimizer сначала показывает outcome/counts/actions и только потом применяет patch)","24: посредник (модальный confirmation layer стоит между UI-click и destructive API call; optimizer dialog стоит между расчетом рекомендаций и изменением сценария)"],"resolved":"прямой destructive path из карточки сценария устранен; сценарий остается в API при открытии prompt и после отмены; add/save controls больше не требуют прокрутки в конец таблицы; optimizer modal больше не выталкивает заголовок/кнопки длинным списком и показывает понятную сводку применения","fallback":"typed-name или checkbox подтверждение не добавлялись, потому что запрос был только про явное подтверждение; sticky action bar не вводился, чтобы не менять общий layout project page; алгоритм оптимизации не менялся, изменен только review/apply UI"}

## 2026-04-29 13:57:53 — TRIZ_TRIGGER
- Task ID: 20260429-133514-6282
- Branch: codex/20260429-133514-6282-uskorit-otkrytie-bolshogo-proekta
- Title: Ускорить открытие большого проекта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["ускорить","открытие","большого","проекта","routes","state","contracts","responsecompressiontest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"проекта"}]}}

## 2026-04-29 14:00:10 — TRIZ_APPLIED
- Task ID: 20260429-133514-6282
- Branch: codex/20260429-133514-6282-uskorit-otkrytie-bolshogo-proekta
- Title: Ускорить открытие большого проекта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: TRIZ-pass: вместо ускорения ценой свежести данных применены условная доставка и bounded cache по версии проекта.
- Details: {"contradiction":"Нужно ускорить повторное открытие большого проекта и снизить нагрузку на backend, но нельзя отдавать устаревшее состояние или менять формат данных проекта.","principles":["10: предварительное действие — заранее фиксировать версию состояния через updated_at перед тяжелой сборкой payload","24: посредник — ETag/If-None-Match как легкий посредник между браузером и полной загрузкой state","35: изменение параметров — короткий 304 вместо передачи 3MB JSON, когда версия не изменилась","1: сегментация — небольшой process-local cache ограничен только сериализованным state response и bounded по количеству записей"],"resolved":"Повторный unchanged open больше не обязан собирать и передавать весь project state; stale-data риск закрыт версией updated_at и тестом fresh 200 после save.","fallback":"Первое открытие после реального изменения проекта все еще требует полной загрузки; дальнейшее ускорение первого paint лучше делать отдельно во frontend render/lazy path."}

## 2026-04-29 15:04:03 — TRIZ_APPLIED
- Task ID: 20260429-133514-6282
- Branch: codex/20260429-133514-6282-uskorit-otkrytie-bolshogo-proekta
- Title: Ускорить первый экран большого проекта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: TRIZ-pass: первый экран отделен от невидимых расчетов вкладок, чтобы большой проект раньше показывал рабочий Гант без изменения данных.
- Details: {"contradiction":"Нужно быстрее показать первый Гант на большом проекте, но нельзя удалять расчеты Timeline, Scenarios, Analytics и нельзя блокировать корректность вкладок после перехода.","principles":["1: сегментация — расчеты невидимых вкладок отделены от первого открытия Ганта","10: предварительное действие — тяжелая загрузка сотрудников стартует после первого кадра, а не перед ним","24: посредник — предварительно сгруппированные Map-структуры заменяют повторные фильтры по всем задачам при рендере групп","35: изменение параметров — фоновый расчет сохраняет статус 'считается', но не блокирует видимый экран"],"resolved":"первичный Gantt path стал легче: Scenarios worker создается только на вкладке сценариев, Timeline/Analytics считают данные при открытии своих вкладок, загрузка сотрудников запускается отложенно, группы Ганта получают готовые списки задач.","fallback":"следующий резерв — production rollout и повторный замер; если `/api/state` снова станет заметным после frontend-ускорений, отдельно рассматривать серверную сегментацию state payload."}

## 2026-04-29 15:20:48 — TRIZ_TRIGGER
- Task ID: 20260429-131410-2c1c
- Branch: codex/20260429-131410-2c1c-optimizatsiya-stsenariev-2
- Title: оптимизация сценариев 2
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["оптимизация","сценариев","qaimplementationlog","trizusagelog","scenarios","optimizertest","optimizer"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-04-29 15:21:30 — TRIZ_APPLIED
- Task ID: 20260429-131410-2c1c
- Branch: codex/20260429-131410-2c1c-optimizatsiya-stsenariev-2
- Title: достоверность optimizer-кандидатов сценария
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Optimizer переведен на ту же resource-based duration модель, что и сравнение сценариев; no-op/duplicate candidates скрываются, а баланс больше не выбирает tradeoff хуже текущего сценария.
- Details: {"contradiction":"нужно давать пользователю полезные варианты оптимизации по сроку/бюджету/балансу и одновременно не показывать фиктивные сокращения срока или одинаковые кандидаты из другой расчетной модели","principles":["1: сегментация (разделены режимы выбора: срок требует улучшения срока, бюджет требует экономии, баланс требует лучшего combined score)","10: предварительное действие (перед показом candidate фильтруется no-op и дедуплицируется applyPatch/result signature)","24: посредник (resource-based schedule используется как общий посредник между comparison row и optimizer what-if расчетом)"],"resolved":"optimizer больше не считает варианты preview-моделью, которая давала 6 дней вместо сохраненного resource-based срока; одинаковые candidates схлопываются; варианты с 0 эффектом не применяются; balance не выбирает бюджетную экономию ценой резко худшего срока","fallback":"бюджетный режим все еще может показать явный tradeoff с ухудшением срока, потому что это соответствует выбранному режиму; отдельное подтверждение для резкого ухудшения срока не добавлялось"}

## 2026-04-29 15:46:30 — TRIZ_APPLIED
- Task ID: 20260429-131410-2c1c
- Branch: codex/20260429-131410-2c1c-optimizatsiya-stsenariev-2
- Title: единый смысл бюджета сценария
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: `Бюджет` в сравнении и optimizer переведен с team-capacity burn на actual planned labor/service cost, чтобы он совпадал с бюджетом внутри сценария.
- Details: {"contradiction":"нужно сохранить командную диагностику по мощности и одновременно не вводить пользователя в заблуждение одним словом 'Бюджет' для разных финансовых величин","principles":["1: сегментация (actual planned budget отделен от teamCapacityCost, который остается диагностикой команды)","24: посредник (comparison row стал общим контрактом бюджета между таблицей, графиками и optimizer)","32: изменение окраски/маркировки (графики 'стоимость труда' переведены на laborCost вместо capacityCost)"],"resolved":"сравнение и optimizer больше не показывают $95k/$111k как бюджет сценария, когда внутри сценария бюджет порядка $23k; бюджетная оптимизация считает экономию от той же planned-cost базы","fallback":"если расчет бюджета цикла выполнен локально в редакторе, но не сохранен, сравнение использует сохраненную версию сценария; автосохранение расчета не добавлялось, чтобы не сохранять несогласованные линии/ограничения без явного действия пользователя"}

## 2026-04-29 16:07:00 — TRIZ_APPLIED
- Task ID: 20260429-131410-2c1c
- Branch: codex/20260429-131410-2c1c-optimizatsiya-stsenariev-2
- Title: единый смысл дедлайна сценария
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Project rollup deadline aligned with scenario editor/comparison by converting internal exclusive finish boundaries to the visible inclusive deadline.
- Details: {"contradiction":"нужно сохранить CPM finish как техническую end-boundary для зависимостей и одновременно показывать пользователю дедлайн как последний рабочий день без +1 дня в шапке проекта","principles":["1: сегментация (внутренний finish boundary отделен от пользовательского deadlineDate в project rollup)","24: посредник (project rollup стал общим контрактом видимого дедлайна между header, progress/timeline и scenario comparison)","10: предварительное действие (добавлен regression test на one-day task, где exclusive finish 17.03 должен отображаться дедлайном 16.03)"],"resolved":"шапка проекта, строка сравнения и редактор сценария показывают один дедлайн 04.02.2027 при тех же 282 календарных и 202 рабочих днях","fallback":"сам CPM helper `getTaskFinishDateByDuration` оставлен end-exclusive, чтобы не менять dependency semantics; conversion выполняется только на границе rollup"}

## 2026-04-29 17:37:53 — TRIZ_TRIGGER
- Task ID: 20260429-172804-75f7
- Branch: codex/20260429-172804-75f7-starter-rule-share
- Title: starter-rule-share
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["starter","share","projectcontext","productcharter"],"matches":[{"source":"plans/2026-03-10-1827-shared-task-view-filters.md","token":"share"},{"source":"plans/2026-03-10-1840-task-segments-shared-base.md","token":"share"},{"source":"plans/2026-03-11-1324-critical-path-visual-toggle.md","token":"share"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"share"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"share"}]}}

## 2026-04-29 17:38:49 — TRIZ_APPLIED
- Task ID: 20260429-172804-75f7
- Branch: codex/20260429-172804-75f7-starter-rule-share
- Title: starter-rule-share
- Status: applied
- Reasons: historical_recurrence
- Summary: Применена сегментация governance baseline: reusable starter-правила отделены от продуктовой миссии и границ GanttBB через отдельный `.memory-bank/product-charter.md`.
- Details: {"contradiction":"нужно дать scanner безопасный starter-baseline признак и одновременно не выдать GanttBB за копию starter с чужой продуктовой миссией","principles":["1: сегментация (product charter отделён от reusable governance rules)","3: локальное качество (миссия, JTBD, границы и инварианты описаны именно для GanttBB)","10: предварительное действие (scanner-признак добавлен до запуска rule-share)"],"resolved":"copied-baseline минимум закрыт без подключения неподтверждённого vendor reference; будущий rule-share должен сравнивать governance rules, сохраняя локальный charter GanttBB","fallback":"versioned reference `vendor/new-project-starter` не добавлялся, потому что ссылка/источник starter не был предоставлен"}

## 2026-05-05 16:37:36 — TRIZ_TRIGGER
- Task ID: 20260505-123644-0586
- Branch: codex/20260505-123644-0586-proverka-koda
- Title: проверка кода
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["проверка"],"matches":[{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"проверка"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проверка"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проверка"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"проверка"},{"source":"plans/2026-02-20-1502-unignore-docs-gitignore.md","token":"проверка"}]}}

## 2026-05-06 12:58:21 — TRIZ_APPLIED
- Task ID: 20260506-123717-0709
- Branch: codex/20260506-123717-0709-perenos-dat
- Title: перенос дат
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Drawer, drawer segment-start, and Gantt date moves use the existing task timing flow, show the chain-choice prompt above drawer, and keep successors pinned when the user chooses only the edited task.
- Details: {"contradiction":"нужно сохранить обычное dependency auto-scheduling, но при явном выборе `только эту задачу` successors должны остаться на текущих видимых датах даже если связь временно становится нарушенной; при этом drawer, поле старта сегмента внутри drawer и Gantt должны задавать один и тот же вопрос в обе стороны переноса","principles":["24: посредник (общий applyTaskTimingChange/resolveTaskTimingChangeFlow как единая точка решения по цепочке, включая pending segment payload)","1: сегментация (UI-источник изменения даты отделён от решения переносить successors; popup-layer отделён от drawer-layer; nextSegments хранятся отдельно до выбора пользователя)","10: предварительное действие (successors pin to current schedule before applying a single-task move so scheduler cannot silently move them afterward)","3: локальное качество (regression guards cover manual-start vs move parity and successor pinning; live smoke covers drawer segment-start path)"],"resolved":"drawer top-date action no longer writes only constraint date; drawer segment-start date no longer writes segments directly before chain choice; move/manual-start with successors returns confirm-chain for forward/backward shifts; chain prompt z-index is above drawer; choosing only one task pins current successor dates instead of silently shifting the downstream chain","fallback":"successor pinning intentionally stores explicit MSO dates for the affected downstream tasks; if product later wants a softer temporary violation model, that should be designed as a separate scheduling state rather than hidden auto-rescheduling"}

## 2026-05-06 12:58:21 — TRIZ_TRIGGER
- Task ID: 20260506-123717-0709
- Branch: codex/20260506-123717-0709-perenos-dat
- Title: перенос дат
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["перенос","gantt","tasktimingchangeflowtest"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перенос"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"перенос"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"}]}}

## 2026-05-06 13:56:06 — TRIZ_APPLIED
- Task ID: 20260506-134918-4d67
- Branch: codex/20260506-134918-4d67-lokalnaya-zagruzka
- Title: local dev load performance
- Status: applied
- Reasons: historical_recurrence
- Summary: React Compiler execution is separated by environment: production build keeps compiler optimization, local `next dev` avoids the extra Babel pass over the 1.2MB client page.
- Details: {"contradiction":"нужно сохранить production-оптимизации React Compiler и одновременно ускорить локальный dev-loop, где один огромный client component делает Babel/Next-компиляцию дорогой","principles":["1: сегментация (разделение production build и dev runtime по условию NODE_ENV)","2: вынесение (убран лишний React Compiler/Babel проход из локального dev)","10: предварительное действие (замер холодной загрузки до/после на чистом `.next`)"],"resolved":"Babel deopt warning исчез из `next dev`, холодная локальная загрузка `/gant/` снизилась примерно с 6.5с до 4.7с; остаточный долг — дробление `src/app/page.tsx` на модули, начиная с Time Doctor import UI и renderTask"}

## 2026-05-06 13:56:06 — TRIZ_TRIGGER
- Task ID: 20260506-134918-4d67
- Branch: codex/20260506-134918-4d67-lokalnaya-zagruzka
- Title: local dev load performance
- Status: required
- Reasons: historical_recurrence
- Summary: History scan found recurring oversized `src/app/page.tsx` / local preview performance notes while diagnosing slow local browser loads.
- Details: {"historicalRecurrence":{"matched":true,"sources":["CODEX_MEMORY.md","Docs/qa-implementation-log.md"],"matches":["oversized `src/app/page.tsx` >500KB Babel deopt warning","local preview/Next runtime performance and `.next/dev/lock` history"]}}

## 2026-05-06 13:57:41 — TRIZ_APPLIED
- Task ID: 20260506-134918-4d67
- Branch: codex/20260506-134918-4d67-lokalnaya-zagruzka
- Title: локальная загрузка
- Status: applied
- Reasons: historical_recurrence
- Summary: Applied earlier in this task; task QA auto-trigger confirmed the same historical recurrence and the selected environment-segmentation fix.
- Details: {"applied_at":"2026-05-06 13:56:06","see":"2026-05-06 13:56:06 TRIZ_APPLIED","qa_checkpoint":"npm run task:qa:agent PASS"}

## 2026-05-06 13:57:41 — TRIZ_TRIGGER
- Task ID: 20260506-134918-4d67
- Branch: codex/20260506-134918-4d67-lokalnaya-zagruzka
- Title: локальная загрузка
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["локальная","загрузка","qaimplementationlog","trizusagelog","nextconfig"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"локальная"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"локальная"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"загрузка"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"загрузка"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"локальная"}]}}

## 2026-05-06 14:30:07 — TRIZ_APPLIED
- Task ID: 20260506-123717-0709
- Branch: codex/20260506-123717-0709-perenos-dat
- Title: перенос дат
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применен общий task timing flow для Gantt drag, top drawer date и drawer segment-start: выбор цепочки отделен от источника изменения даты, pending segments применяются только после решения пользователя, successors фиксируются при выборе только одной задачи.
- Details: {"applied_at":"2026-05-06 14:30:07"}

## 2026-05-06 15:08:35 — TRIZ_TRIGGER
- Task ID: 20260506-150112-b5ff
- Branch: codex/20260506-150112-b5ff-stsenarii
- Title: сценарии
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["сценарии"],"matches":[{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"сценарии"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"сценарии"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"сценарии"},{"source":"plans/2026-04-03-2255-gantt-hierarchy-drawer-ui.md","token":"сценарии"},{"source":"plans/2026-04-22-1313-scenario-budget-deadline.md","token":"сценарии"}]}}

## 2026-05-06 15:14:07 — TRIZ_APPLIED
- Task ID: 20260506-150112-b5ff
- Branch: codex/20260506-150112-b5ff-stsenarii
- Title: сценарии
- Status: applied
- Reasons: historical_recurrence
- Summary: Применён минимальный TRIZ-подход к конфликту приоритетов в узком хедере: имя проекта должно оставаться видимым, а вторичные элементы могут уступать место.
- Details: {"contradiction":"нужно показать название проекта в ограниченной ширине хедера и одновременно сохранить быстрые действия, но прежний flex-контейнер отдавал ширину вторичным элементам и сжимал имя до нуля","principles":["1: сегментация (разделены обязательные элементы: логотип, переход к проектам, имя, Save/Load/New/Scenarios и вторичные метрики)","3: локальное качество (адаптивное поведение применено только к верхнему хедеру, без изменения остальной навигации)","7: вложенность (метрики и вкладки модулей остаются доступными на более широких брейкпоинтах)"],"resolved":"имя проекта получило минимальную ширину, основные действия остались видимыми на ширине 1058px, а даты/KPI/модульные вкладки больше не вытесняют имя на узком экране","fallback_debt":"на ещё более узких ширинах может понадобиться отдельное мобильное меню хедера"}

## 2026-05-06 15:31:00 — TRIZ_TRIGGER
- Task ID: 20260506-150112-b5ff
- Branch: codex/20260506-150112-b5ff-stsenarii
- Title: порядок эпиков в сценарном распределении
- Status: required
- Reasons: historical_recurrence
- Summary: History scan нашёл повторяющийся класс дефектов вокруг scenario planning/transfer: рассчитанный slot и порядок переноса должны быть единым источником истины, иначе UI показывает корректную иерархию, но даты расходятся с порядком эпиков.
- Details: {"historicalRecurrence":{"matched":true,"sources":["CODEX_MEMORY.md","plans/2026-04-22-1313-scenario-budget-deadline.md","Docs/qa-implementation-log.md"],"matches":["scenario slots are source of truth for transfer","scenario transfer ordinal helper","scenario planning constrained slots"]}}

## 2026-05-06 15:31:01 — TRIZ_APPLIED
- Task ID: 20260506-150112-b5ff
- Branch: codex/20260506-150112-b5ff-stsenarii
- Title: порядок эпиков в сценарном распределении
- Status: applied
- Reasons: historical_recurrence
- Summary: Применён TRIZ-подход: структурный порядок эпиков вынесен в общий order-plan helper и подключён к обычному resource-based scheduler и optimized planning, чтобы более поздний номер эпика не обходил незавершённый ранний блок.
- Details: {"contradiction":"нужно сохранять плотную ресурсную загрузку и бюджетную оптимизацию сценария, но пользовательский порядок групп/эпиков должен быть сильнее локальной готовности отдельной строки","principles":["1: сегментация (отделён structural order-plan от расчёта часов/стоимости)","10: предварительное действие (порядок и барьерные зависимости вычисляются до топологической сортировки и оптимизированного выбора кандидата)","24: посредник (shared scenarioSchedulingOrder helper используется двумя планировщиками вместо разных локальных сортировок)"],"resolved":"строки сценария с epic metadata получают структурные dependency keys: следующий номер эпика/группы стартует только после завершения предыдущего блока; hash расчёта учитывает epic/group order metadata","fallback_debt":"для строк без epicId сохранена прежняя оптимизационная семантика; если появятся ручные orphan-группы с отдельным порядком, понадобится явное product-правило для них"}

## 2026-05-06 15:32:36 — TRIZ_TRIGGER
- Task ID: 20260506-150112-b5ff
- Branch: codex/20260506-150112-b5ff-stsenarii
- Title: сценарии
- Status: applied
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сценарии","trizusagelog","scenarios","calculateresourcebasedscheduletest","calculateresourcebasedschedule","planningconstraintstest","planningconstraints","tsconfig","scenarioschedulingorder"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-05-06 16:15:14 — TRIZ_TRIGGER
- Task ID: 20260506-150112-b5ff
- Branch: codex/20260506-150112-b5ff-stsenarii
- Title: closure-first parallel scenario scheduling
- Status: required
- Reasons: historical_recurrence, cross_module_conflict
- Summary: После уточнения продукта строгий serial-order fix стал противоположной крайностью: нужен порядок эпиков, но без запрета полезной параллельной работы в свободных окнах сотрудника.
- Details: {"historicalRecurrence":{"matched":true,"sources":["CODEX_MEMORY.md","Docs/qa-implementation-log.md","plans/2026-04-22-1313-scenario-budget-deadline.md"],"matches":["scenario slots as source of truth","budget/deadline optimized planning","strict scenario order superseded by closure-first WIP"]},"crossModuleConflict":{"zones":["core"],"files":["src/lib/scenarios/calculateResourceBasedSchedule.ts","src/lib/scenarios/planningConstraints.ts","src/lib/scenarios/scenarioSchedulingOrder.ts"]}}

## 2026-05-06 16:15:15 — TRIZ_APPLIED
- Task ID: 20260506-150112-b5ff
- Branch: codex/20260506-150112-b5ff-stsenarii
- Title: closure-first parallel scenario scheduling
- Status: applied
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Structural order отделён от hard dependency: планировщик теперь сначала закрывает активные блоки сотрудника, но может открыть другой урок при блокировке и не превышает default WIP 5 активных блоков.
- Details: {"contradiction":"нужно соблюдать порядок групп/эпиков и одновременно использовать свободные окна сотрудников, но без размытия внимания через массовое открытие будущих уроков","principles":["1: сегментация (separate structural order metadata from dependency readiness)","3: локальное качество (WIP state считается per resource, не глобально по сценарию)","24: посредник (shared scenarioSchedulingOrder helper feeds both base scheduler and optimized planning)","16: частичное действие (разрешено ограниченное параллельное открытие до 5 активных блоков вместо полного запрета или полного снятия барьера)"],"resolved":"base и optimized schedulers используют closure-first WIP priority: active-ready before new, new only when active work unavailable and active block count < 5; budget/deadline/dependency constraints remain mandatory","fallback_debt":"лимит 5 пока внутренний default без UI/API настройки; role-only optimized assignment keeps WIP exact for selected/explicit resources and may need deeper policy if dynamic auto-assignment becomes product-critical"}

## 2026-05-06 17:05:34 — TRIZ_APPLIED
- Task ID: 20260506-150112-b5ff
- Branch: codex/20260506-150112-b5ff-stsenarii
- Title: what-if сценарии MBA RUS
- Status: applied
- Reasons: user_requested_triz, historical_recurrence
- Summary: TRIZ/TOC анализ отделил допустимое ускорение сценария от недопустимого ускорения за счет замены смысловых владельцев задач.
- Details: {"contradiction":"нужно сократить срок проекта и использовать параллельность, но не открывать лишнюю незавершенку и не заменять методистов/экспертов, которые несут смысловой контекст","principles":["1: сегментация (разделены взаимозаменяемые роли: дизайнеры/монтажеры при наличии пула, и невзаимозаменяемые роли: методисты/эксперты)","3: локальное качество (WIP и reassignment оцениваются по конкретной роли/исполнителю, а не по всей команде одинаково)","16: частичное действие (ускорение через closure-first priority и точечную capacity, без полного снятия WIP)","24: посредник (what-if матрица как слой принятия решения между raw forecast и продуктовым выбором)"],"toc":"Ограничение после balanced-варианта удерживают хвостовые смысловые роли и бюджет цикла; простое увеличение WIP или бюджета не является главным рычагом.","resolved":"варианты с unlock experts/methodists помечены недопустимыми несмотря на лучший forecast; допустимые варианты сведены к closure-first balance, дизайнерской гибкости и capacity того же исполнителя.","fallback_debt":"для будущей реализации role-based auto-assignment нужен явный policy seam с матрицей взаимозаменяемости ролей и WIP-учетом для auto-assigned ресурсов"}

## 2026-05-06 18:43:54 — TRIZ_TRIGGER
- Task ID: 20260506-153407-20d8
- Branch: codex/20260506-153407-20d8-optimizatsiya-zagruzki
- Title: оптимизация загрузки
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["оптимизация","загрузки"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"загрузки"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"загрузки"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"загрузки"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"загрузки"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"загрузки"}]}}

## 2026-05-06 18:59:59 — TRIZ_TRIGGER
- Task ID: 20260506-185110-ee63
- Branch: codex/20260506-185110-ee63-zagruzka-medlennaya
- Title: загрузка медленная
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["загрузка","медленная"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"загрузка"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"загрузка"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"загрузка"},{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"загрузка"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"загрузка"}]}}

## 2026-05-06 19:04:04 — TRIZ_APPLIED
- Task ID: 20260506-185110-ee63
- Branch: codex/20260506-185110-ee63-zagruzka-medlennaya
- Title: загрузка медленная
- Status: applied
- Reasons: historical_recurrence
- Summary: Горячий UI-path Gantt ускорен без изменения расчетов: тяжелые переключения переведены в transition, day-to-column mapping мемоизирован, невидимые Gantt/team агрегаты не строятся вне своих вкладок.
- Details: {"contradiction":"нужно ускорить вход в Gantt и перелистывание календаря, но нельзя упрощать schedule/planned-load истину или менять данные проекта","principles":["1: сегментация (расчеты выполняются только для активного блока)","10: предварительное действие/кэширование (day-to-column mapping мемоизирован для scroll/render)","35: изменение режима (React transition для тяжелых view-переключений)"],"resolved":"уменьшена работа на render/scroll и при входе в другие блоки; full task QA и PR smoke прошли","fallback":"следующий более крупный шаг — вертикальная виртуализация строк Gantt/renderTask split; не включено в этот diff из-за большего риска регрессий"}

## 2026-05-06 19:04:25 — TRIZ_TRIGGER
- Task ID: 20260506-185239-a007
- Branch: codex/20260506-185239-a007-svernut-epik
- Title: свернуть эпик
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["свернуть","prsmokespec"],"matches":[{"source":"Docs/qa-implementation-log.md","token":"свернуть"}]}}

## 2026-05-06 19:05:00 — TRIZ_APPLIED
- Task ID: 20260506-185239-a007
- Branch: codex/20260506-185239-a007-svernut-epik
- Title: свернуть эпик
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Batch toolbar controls разделены по объектам управления: группы сворачиваются отдельно, эпики сворачиваются отдельно, а общий expand снимает оба состояния.
- Details: {"contradiction":"нужно дать пользователю быстрый общий expand и одновременно сохранить точное отдельное управление группами и эпиками без скрытого изменения другого уровня иерархии","principles":["1: сегментация (отдельное действие для top-level эпиков, отдельное действие для групп)","5: объединение (общая кнопка `Развернуть всё` снимает оба collapse-состояния одним действием)","24: посредник (существующий shared toolbar smoke расширен как guard для обоих уровней иерархии)"],"resolved":"`Свернуть эпики` меняет только top-level epic collapse, `Свернуть группы` оставляет прежнюю group-only семантику, `Развернуть всё` открывает группы и эпики в Ганте/Таймлайне","fallback":"дополнительной модели collapse-состояний не вводилось; если понадобится отдельная timeline-semantics для скрытия epic summary rows, это отдельная продуктовая правка"}

## 2026-05-07 19:28:36 — TRIZ_TRIGGER
- Task ID: 20260507-190538-199b
- Branch: codex/20260507-190538-199b-loop
- Title: loop
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["coderules","qaplaybook","agents","codexmemory","qaimplementationlog","template","evalspecs"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-05-07 19:33:00 — TRIZ_APPLIED
- Task ID: 20260507-190538-199b
- Branch: codex/20260507-190538-199b-loop
- Title: loop
- Status: applied
- Reasons: historical_recurrence
- Summary: Default Goal Loop и UI Browser Oracle разделены как process rule + QA oracle, чтобы ускорить автономную работу агента без потери safety/browser evidence.
- Details: {"contradiction":"нужно, чтобы агент быстрее и автономнее доводил любые задачи до результата, но при этом не закрывал UI-фичи по коду и не обходил safety/QA gates","principles":["1: сегментация (общий Goal Loop отделен от UI Browser Oracle и stop conditions)","10: предварительное действие (Definition of Done и browser oracle фиксируются до реализации)","24: посредник (task-scoped preview / isolated Playwright / in-app browser становятся обязательным evidence layer между кодом и утверждением, что UI работает)"],"resolved":"обычные executable prompts теперь включают итерационный цикл без специальной команды; user-visible UI changes требуют реального browser evidence с console/runtime status; safety stop conditions сохраняют контроль над main/prod/data/secrets","fallback":"runtime автоматизация самого браузерного oracle пока остается процедурной нормой, а не отдельным enforcing script; качество evidence проверяется через eval spec и следующий UI-task review"}

## 2026-05-07 20:53:08 — TRIZ_TRIGGER
- Task ID: 20260506-185701-634a
- Branch: codex/20260506-185701-634a-optimizatsiya-stsenariya
- Title: оптимизация сценария
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["оптимизация","сценария"],"matches":[{"source":"plans/2026-02-23-1601-deploy-conveyor.md","token":"сценария"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"сценария"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"сценария"},{"source":"plans/2026-03-10-1840-task-segments-shared-base.md","token":"сценария"},{"source":"plans/2026-03-11-1324-critical-path-visual-toggle.md","token":"сценария"}]}}

## 2026-05-07 21:03:55 — TRIZ_TRIGGER
- Task ID: 20260507-204433-5f28
- Branch: codex/20260507-204433-5f28-shapka-proekta
- Title: шапка проекта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["шапка","проекта","prsmokespec"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"проекта"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"проекта"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"проекта"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"проекта"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"проекта"}]}}

## 2026-05-07 21:06:07 — TRIZ_APPLIED
- Task ID: 20260507-204433-5f28
- Branch: codex/20260507-204433-5f28-shapka-proekta
- Title: шапка проекта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применено разделение критичного KPI и второстепенных controls: progress summary всегда видим и переносится внутри header, deadline/recalculate отложены до очень широкого viewport, добавлен viewport smoke guard.
- Details: {"applied_at":"2026-05-07 21:06:07","principles":["1: segmentation","3: local quality","35: parameter change"],"resolved":"Project header KPI remains visible across resized desktop widths without overlapping sibling blocks."}

## 2026-05-07 21:11:06 — TRIZ_TRIGGER
- Task ID: 20260507-210014-adf7
- Branch: codex/20260507-210014-adf7-pr
- Title: PR
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["coderules","agents","codexmemory","evalspecs","prroutingpolicy"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-05-08 11:08:21 — TRIZ_TRIGGER
- Task ID: 20260508-104618-31f0
- Branch: codex/20260508-104618-31f0-stsenarii-roli
- Title: сценарии роли
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сценарии","scenarios","planningconstraintstest","planningconstraints"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-05-08 11:11:00 — TRIZ_APPLIED
- Task ID: 20260508-104618-31f0
- Branch: codex/20260508-104618-31f0-stsenarii-roli
- Title: сценарии роли
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделена гибкость сотрудников внутри роли и ownership внутри эпика.
- Details: {"contradiction":"нужно дать сценарному планировщику свободно выбирать сотрудника внутри отмеченной роли, но не дробить один эпик между несколькими сотрудниками одной роли и не создавать впечатление взаимозаменяемости разных ролей","principles":["1: сегментация (граница гибкости стала roleId+epic block, а не глобальная роль)","3: local quality (в UI уточнено, что роли не заменяют друг друга, а внутри эпика роль закрепляется за одним сотрудником)","24: intermediary (resourceIdByEpicRoleKey выступает посредником между candidate pool и WIP/score selection)"],"resolved":"оптимизированный расчёт переиспользует одного сотрудника для каждой пары эпик/роль, но может выбрать другого сотрудника той же роли в другом эпике; regression-тесты покрывают обе стороны ограничения"}

## 2026-05-08 11:17:59 — TRIZ_APPLIED
- Task ID: 20260508-104618-31f0
- Branch: codex/20260508-104618-31f0-stsenarii-roli
- Title: сценарии роли
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделена взаимозаменяемость сотрудников внутри одной роли и ownership роли внутри эпика: расчет фиксирует одного сотрудника на пару эпик/роль, но позволяет разным эпикам использовать разных сотрудников той же роли.
- Details: {"applied_at":"2026-05-08 11:17:59"}

## 2026-05-08 12:19:21 — TRIZ_TRIGGER
- Task ID: 20260508-121333-0d97
- Branch: codex/20260508-121333-0d97-tos-optimizatsiya
- Title: ТОС оптимизация
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["оптимизация"],"matches":[{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"оптимизация"},{"source":"plans/2026-04-29-1159-scenario-budget-deadline-optimization.md","token":"оптимизация"},{"source":"Docs/qa-implementation-log.md","token":"оптимизация"}]}}

## 2026-05-08 13:05:43 — TRIZ_TRIGGER
- Task ID: 20260508-123723-820b
- Branch: codex/20260508-123723-820b-tos-stsenarii
- Title: ТОС сценарии
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["сценарии","scenarios","scenariopageseamstest","scenariopageseams","types"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-05-08 13:13:00 — TRIZ_APPLIED
- Task ID: 20260508-123723-820b
- Branch: codex/20260508-123723-820b-tos-stsenarii
- Title: ТОС сценарии
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Итерационный расчёт сценария отделён от базового валидатора: кнопка запускает bounded-подтягивание слотов раньше внутри уже заданных пользователем ограничений.
- Details: {"contradiction":"нужно дать пользователю несколько проходов оптимизации по сроку и бюджету, но нельзя менять вручную заданные бюджет цикла, WIP и взаимозаменяемые роли","principles":["1: сегментация (новый fixed-constraint optimizer поверх существующего валидатора вместо переписывания schedule engine)","10: предварительное действие (проверка обязательных budget/deadline inputs до запуска итераций)","15: динамичность (меняется только положение слотов расписания, а не параметры ограничений)","23: обратная связь (результат хранит iterationDiagnostics и UI показывает число проходов и тот же WIP)","24: посредник (страница сценариев вызывает отдельный helper, а старый calculateScenarioScheduleWithValidation остаётся доступным для конвертации и тестов)"],"resolved":"расчёт по кнопке стал многопроходным: после первичного расчёта он пробует двигать задачи раньше и принимает только те варианты, где зависимости, дневная ёмкость, бюджет циклов и WIP остаются соблюдены"}

## 2026-05-08 14:06:06 — TRIZ_APPLIED
- Task ID: 20260508-123723-820b
- Branch: codex/20260508-123723-820b-tos-stsenarii
- Title: ТОС сценарии
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: TRIZ applied: fixed user constraints stay immutable; iterative scenario optimization moves only schedule slots when dependencies, resource capacity, cycle budget and WIP remain valid.
- Details: {"applied_at":"2026-05-08 14:06:06"}

## 2026-05-08 14:18:35 — TRIZ_TRIGGER
- Task ID: 20260508-132539-0d10
- Branch: codex/20260508-132539-0d10-optimizatsiya-stsenariev
- Title: оптимизация сценариев
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["оптимизация","сценариев","scenarios","optimizertest","optimizer","helpers","prsmokespec","202605081325scenariowhatifoptimizer"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-05-08 14:30:08 — TRIZ_TRIGGER
- Task ID: 20260508-141039-903e
- Branch: codex/20260508-141039-903e-dizayn-kod
- Title: дизайн код
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["дизайн","components","crossprojectworkload","projectslist","teamplanspanel","weeklyreportpanel","globals","uidesigncode"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"дизайн"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"дизайн"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"дизайн"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"components"}]}}

## 2026-05-08 14:54:53 — TRIZ_APPLIED
- Task ID: 20260508-141039-903e
- Branch: codex/20260508-141039-903e-dizayn-kod
- Title: дизайн код
- Status: applied
- Reasons: historical_recurrence
- Summary: Сегментация и посредник: общий BB design-scope применен к разделам, дизайн-инвариант записан в memory, legacy-кнопки заменены на compact primary/destructive controls; QA и browser smoke прошли.
- Details: {"applied_at":"2026-05-08 14:54:53"}

## 2026-05-08 14:59:35 — TRIZ_TRIGGER
- Task ID: 20260508-144811-c0ed
- Branch: codex/20260508-144811-c0ed-share-starter-rules-with-gantt-bb
- Title: Share starter rules with gantt-bb
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["share","starter","rules","gantt","coderules","productcharter","projectcontext","qaplaybook","agents","claude","codexmemory","qaimplementationlog","readme","starterruleregistry"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"rules"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"rules"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"rules"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"rules"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"rules"}]}}

## 2026-05-08 15:29:36 — TRIZ_APPLIED
- Task ID: 20260508-132539-0d10
- Branch: codex/20260508-132539-0d10-optimizatsiya-stsenariev
- Title: оптимизация сценариев
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Scenario what-if optimizer now keeps catalog data immutable, produces copyable scenario-only alternatives, separates calculation iterations from selected variant steps, and reports schedule savings consistently in working days.
- Details: {"applied_at":"2026-05-08 15:29:36"}

## 2026-05-08T12:00:39.969Z 20260508-144811-c0ed — TRIZ_APPLIED

- Branch: `codex/20260508-144811-c0ed-share-starter-rules-with-gantt-bb`
- Reasons: historical_recurrence
- Противоречие: нужно быстро разнести reusable starter governance в несколько downstream-проектов, но нельзя превращать это в bulk-copy, затирать product charter wording или импортировать manual-review rules.
- ИКР: каждый проект получает только утверждённые missing rules в своём managed task worktree; product-specific документы и runtime state сохраняются, а manual-review/blocked rules остаются вне автоматического импорта.
- Подходы: segmentation / separation by project and rule status; preliminary action через owner-approved target list и dry-run task seed; standard interface через downstream `task:start`, registry dedupe и deterministic QA.
- Что устранено: риск повторить ошибку слепого выбора проектов и риск governance drift, где правило появляется только в одном mirror-файле или дублируется вместо registry-aware импорта.
- Guard: `npm run lint`, targeted rule import guard и `npm run task:qa:agent` прошли; excluded/dirty projects не изменялись.

## 2026-05-11 17:29:54 — TRIZ_TRIGGER
- Task ID: 20260511-171045-a6b7
- Branch: codex/20260511-171045-a6b7-td-import
- Title: TD import
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["import","timedoctorimportplannertest","timedoctorimportplanner","timedoctortitlerulestest","timedoctortitlerules","budget","actualhourstest","actualhours"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"budget"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"budget"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"import"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"import"}]}}

## 2026-05-11 17:35:00 — TRIZ_APPLIED
- Task ID: 20260511-171045-a6b7
- Branch: codex/20260511-171045-a6b7-td-import
- Title: TD import
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделены четыре противоречия TD-импорта: имя проекта, точная склейка курса, повторяющиеся Daily по датам и бюджетный факт из дневной карты.
- Details: {"contradiction":"нужно автосклеивать TimeDoctor-строки без ручной работы, но hardcoded project name, exact-name matching, stale actualHours и разные денежные округления не должны отбрасывать строки, сливать повторяющиеся Daily разных дней, терять короткие задачи внутри course.lesson групп или показывать разные начисления/сальдо","principles":["1: сегментация (отдельные правила для project-name scope, recurring Daily, course.lesson-tail matching, budget actualDaily и money rounding)","3: локальное качество (точность повышена в общем import/budget seam вместо ручной правки отдельных задач)","10: предварительное действие (date-based tie-break выбирает ближайшую exact-задачу до финального применения; денежные значения приводятся к центам до display rounding)","24: посредник (course.lesson группа стала контекстом между TD-title и коротким target task)"],"resolved":"TD project name берется из открытого проекта; Daily/дейли/дэйли за новый день создаются как отдельные задачи в Админке; структурные 2.1.1/2.1.2 titles попадают в короткие задачи внутри Курс №2.1; бюджет считает факт по actualDaily как authoritative source и ставкам на дату; деньги округляются до центов перед отображением; реальный UI-прогон на JSON/CSV 23.04+24.04 дал 17 actualDaily rows и 10.7703 ч"}

## 2026-05-11 18:42:16 — TRIZ_APPLIED
- Task ID: 20260511-173020-9680
- Branch: codex/20260511-173020-9680-vizual-bagi
- Title: визуал баги
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Визуальные баги и проверка CP закрыты через разделение UI-фиксов и строгой CPM-модели total float; driving path оставлен как отдельная потенциальная метрика.
- Details: {"applied_at":"2026-05-11 18:42:16"}

## 2026-05-13 11:20:37 — TRIZ_TRIGGER
- Task ID: 20260513-104003-0886
- Branch: codex/20260513-104003-0886-oshibki-githab
- Title: ошибки гитхаб
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["ошибки","гитхаб","packagelock","package"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"ошибки"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"ошибки"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"ошибки"}]}}

## 2026-05-13 11:38:38 — TRIZ_TRIGGER
- Task ID: 20260513-105205-4787
- Branch: codex/20260513-105205-4787-import-td
- Title: import TD
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["import","timedoctorimportplannertest","timedoctorimportplanner"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"import"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"import"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"import"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"import"}]}}

## 2026-05-13 14:15:25 — TRIZ_APPLIED
- Task ID: 20260513-131720-c8ef
- Branch: codex/20260513-131720-c8ef-zavisaniya-importa
- Title: зависания импорта
- Status: applied
- Reasons: -
- Summary: Restore keeps container project name while importing workspace content; restore endpoint returns compact success payload instead of full workspace; TD search uses preview-level task index and deferred candidate rendering to reduce input stalls.
- Details: {"applied_at":"2026-05-13 14:15:25"}

## 2026-05-13 14:15:50 — TRIZ_TRIGGER
- Task ID: 20260513-131720-c8ef
- Branch: codex/20260513-131720-c8ef-zavisaniya-importa
- Title: зависания импорта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["зависания","импорта","trizusagelog","routes","state","contracts","dbjsonsafetytest","import","timedoctorimportplannertest","timedoctorimportplanner","staterestoreroutetest"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"state"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"state"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-05-13 14:20:07 — TRIZ_TRIGGER
- Task ID: 20260513-130415-676e
- Branch: codex/20260513-130415-676e-import-td
- Title: import TD
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["import","budget","paymentreconciliationtest","paymentreconciliation","timedoctorimportplannertest","timedoctorimportplanner","202605131320paymentreconciliationtdsummary"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"budget"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"budget"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"import"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"import"}]}}

## 2026-05-13 18:23:13 — TRIZ_TRIGGER
- Task ID: 20260513-142041-01ed
- Branch: codex/20260513-142041-01ed-skorost-lokalnogo-servera
- Title: скорость локального сервера
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["скорость","локального","сервера","pageperformancetest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"локального"},{"source":"Docs/qa-implementation-log.md","token":"локального"}]}}

## 2026-05-13 18:26:57 — TRIZ_TRIGGER
- Task ID: 20260513-140614-776d
- Branch: codex/20260513-140614-776d-oshibki-importa-td
- Title: ошибки импорта ТД
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["ошибки","импорта","budget","paymentreconciliationtest","dateutilstest","dateutils","import","timedoctorimportplannertest","timedoctorimportplanner"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"ошибки"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"ошибки"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"ошибки"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"ошибки"}]}}

## 2026-05-14 19:23:23 — TRIZ_TRIGGER
- Task ID: 20260513-185119-9d6e
- Branch: codex/20260513-185119-9d6e-import-time-doctor
- Title: Импорт Time Doctor
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["импорт","doctor","import","timedoctorimportplannertest","timedoctorimportplanner"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорт"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорт"}]}}

## 2026-05-14 19:43:25 — TRIZ_TRIGGER
- Task ID: 20260513-190732-24a1
- Branch: codex/20260513-190732-24a1-skorost-proda
- Title: скорость прода
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["скорость","прода","pageperformancetest","tsconfig"],"matches":[{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"tsconfig"},{"source":"plans/2026-04-23-1032-import-vyplat-csv.md","token":"tsconfig"},{"source":"plans/2026-04-29-1159-scenario-budget-deadline-optimization.md","token":"tsconfig"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"tsconfig"},{"source":"Docs/qa-implementation-log.md","token":"tsconfig"}]}}

## 2026-05-14 20:02:31 — TRIZ_TRIGGER
- Task ID: 20260513-190704-9c42
- Branch: codex/20260513-190704-9c42-vizualnye-uluchsheniya-byudzhet
- Title: Визуальные улучшения бюджет
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["визуальные","улучшения","бюджет","import","timedoctorimportplannertest","timedoctorimportplanner"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"визуальные"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"улучшения"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-12-1436-plan-fact-periods.md","token":"бюджет"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"import"}]}}

## 2026-05-15 11:49:24 — TRIZ_TRIGGER
- Task ID: 20260515-103443-10f9
- Branch: codex/20260515-103443-10f9-bag-importa
- Title: баг импорта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорта","import","timedoctorimportplannertest","timedoctorimportplanner"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорта"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорта"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"import"}]}}

## 2026-05-15 12:06:57 — TRIZ_TRIGGER
- Task ID: 20260515-112056-cd9d
- Branch: codex/20260515-112056-cd9d-podtyagivanie-zadach-iz-kataloga-v-import
- Title: подтягивание задач из каталога в импорт
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["подтягивание","задач","каталога","импорт","import","timedoctorimportplannertest","timedoctorimportplanner","prsmokespec"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"задач"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"задач"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"задач"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"задач"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"задач"}]}}

## 2026-05-15 12:31:56 — TRIZ_TRIGGER
- Task ID: 20260515-111959-afbd
- Branch: codex/20260515-111959-afbd-import-td-uluchsheniya
- Title: импорт ТД улучшения
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорт","улучшения","import","timedoctoractualwindowtest","timedoctoractualwindow","prsmokespec"],"matches":[{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"улучшения"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорт"}]}}

## 2026-05-15 12:39:03 — TRIZ_TRIGGER
- Task ID: 20260515-112600-e31b
- Branch: codex/20260515-112600-e31b-ruchnoy-perenos-tselogo-epika
- Title: ручной перенос целого эпика
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["ручной","перенос","целого","эпика","superpowers","gantt","epicchainmovetest","epicchainmove"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перенос"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"ручной"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"}]}}

## 2026-05-15 12:43:51 — TRIZ_TRIGGER
- Task ID: 20260515-122451-5471
- Branch: codex/20260515-122451-5471-otobrazhenie-vremeni
- Title: отображение времени
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["отображение","времени","components","crossprojectworkload","teamplanspanel","timedoctoreffectsummarypaneltest","weeklyreportpanel","reports","periodreports","weeklyreportstest","weeklyreports","scenarios","comparisonanalysis","planningconstraints","validateschedule","workhoursformattest","workhoursformat"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"времени"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-05-15 12:55:13 — TRIZ_APPLIED
- Task ID: 20260515-153435-ffcb
- Branch: codex/20260515-153435-ffcb-header
- Title: header
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Сжатие Gantt/Timeline collapse controls через короткие видимые labels при сохранении полных aria-label/title и browser-guard ширины блока.
- Details: {"contradiction":"Сильно сократить панель сворачивания, но оставить частые команды видимыми, кликабельными и доступными.","principles":["сегментация","локальное качество","асимметрия видимого текста и доступного имени"],"resolved":"Видимый блок сокращен до коротких labels; полные названия сохранены в aria-label/title; smoke guard проверяет ширину и клики.","applied_at":"2026-05-15 12:55:13"}

## 2026-05-15 12:59:20 — TRIZ_APPLIED
- Task ID: 20260515-112600-e31b
- Branch: codex/20260515-112600-e31b-ruchnoy-perenos-tselogo-epika
- Title: ручной перенос целого эпика
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Перенос эпика разделен на leaf-shift внутри исходного эпика и downstream-chain propagation через существующий confirm popup; parent-эпики в цепочке разворачиваются до leaf-задач для фактического сдвига.
- Details: {"contradiction":"пользователь должен перетаскивать один parent-эпик как цельное плановое обещание, но фактическое расписание и нарушения живут на leaf-задачах и dependency graph может продолжаться через следующие эпики","principles":["1: сегментация (отделены leaf descendants исходного эпика, внешние downstream successors и parent-epic expansion)","24: посредник (переиспользован существующий popup dependent-chain вместо второго UI-контракта)","35: изменение параметров (only-epic path закрепляет leaf tasks и downstream successors через MSO, чтобы нарушения стали видимыми без скрытого автосдвига)","15: динамичность (chain path рекурсивно проходит successor graph, включая parent epic nodes и их leaf descendants)"],"resolved":"drag parent epic теперь дает выбор: сдвинуть только этот эпик с видимой подсветкой downstream-нарушений или сдвинуть всю рекурсивную цепочку leaf-задач без нарушения зависимостей"}

## 2026-05-15 15:46:21 — TRIZ_TRIGGER
- Task ID: 20260515-153435-ffcb
- Branch: codex/20260515-153435-ffcb-header
- Title: header
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["header","prsmokespec"],"matches":[{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"header"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"header"},{"source":"plans/2026-04-03-2255-gantt-hierarchy-drawer-ui.md","token":"header"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"header"},{"source":"plans/2026-04-22-1511-timeline-budget.md","token":"header"}]}}

## 2026-05-18 — starter-rule-share

- Project: gantt-bb.
- TRIZ status: applied after task QA reported historical recurrence.

## 2026-05-18 10:13:15 — TRIZ_APPLIED
- Task ID: 20260518-095329-1b63
- Branch: codex/20260518-095329-1b63-bagiimporta
- Title: баги импорта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделён статус задачи на "завершена до импорта" и "завершена внутри текущего применения", чтобы same-run факты не терялись.
- Details: {"contradiction":"Нужно разрешать пользователю завершить задачу прямо в Time Doctor import, но этот статус не должен превращаться в фильтр, который отбрасывает следующие строки того же CSV для этой же задачи.","principles":["1: сегментация — разделены initially-done задачи и задачи, ставшие done внутри same-run apply","10: предварительное действие — решение о completed-conflict остается привязанным к snapshot на старте импорта","24: посредник — общий helper shouldApplyTimeDoctorRegularTargetDecision стал правилом между planner assessment и UI finalizer"],"resolved":"finalizeTimeDoctorImport больше не использует мутирующий current status как единственный skip-condition; rows for the same target continue applying when the task became done earlier in the same import. Добавлены unit guard и isolated browser smoke."}

## 2026-05-18 10:13:15 — TRIZ_TRIGGER
- Task ID: 20260518-095329-1b63
- Branch: codex/20260518-095329-1b63-bagiimporta
- Title: баги импорта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Time Doctor import discrepancy repeats the known decision-flow/final-apply class: preview counted included rows, but final apply could drop rows after a previous decision marked the shared target task as done.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"sources":["plans/2026-03-15-1331-systemic-bugfix-import-core.md","Docs/qa-implementation-log.md#2026-03-02","CODEX_MEMORY.md Time Doctor decision-flow notes","Docs/triz-usage-log.md 2026-05-11 TimeDoctor import"]}}

## 2026-05-18 10:22:56 — TRIZ_TRIGGER
- Task ID: 20260518-095329-1b63
- Branch: codex/20260518-095329-1b63-bagiimporta
- Title: багиимпорта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["багиимпорта","codexmemory","qaimplementationlog","trizusagelog","import","timedoctorimportplannertest","timedoctorimportplanner","prsmokespec"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"import"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"import"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"import"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"import"}]}}

## 2026-05-18 11:31:59 — TRIZ_TRIGGER
- Task ID: 20260518-104707-477c
- Branch: codex/20260518-104707-477c-daily
- Title: daily
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["daily","import","timedoctorimportplannertest","timedoctorimportplanner","prsmokespec"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"import"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"import"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"import"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"import"}]}}

## 2026-05-18 11:36:00 — TRIZ_APPLIED
- Task ID: 20260518-104854-642d
- Branch: codex/20260518-104854-642d-bagi-importa
- Title: баги импорта
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Assignment hydration now deduplicates by `taskId + resourceId`, preserving legitimate multi-resource work on one task while still collapsing true duplicate records.
- Details: {"contradiction":"Нужно чистить дубликаты assignment records при гидратации, но нельзя превращать одну задачу в единственного исполнителя и терять факты Time Doctor после reload.","principles":["1: сегментация — assignment identity разделена на taskId и resourceId","3: локальное качество — cleanup применяется только к true duplicate same task/resource records","24: посредник — общий normalizeTaskAssignments стал единым правилом между persisted state и UI hydration"],"resolved":"normalizeTaskAssignments preserves same-task assignments for different resources; project reload keeps x28/x29 hours/accrual stable. Добавлены unit guard, related import/budget regression checks, browser reload oracle и full qa:agent."}

## 2026-05-18 11:36:00 — TRIZ_TRIGGER
- Task ID: 20260518-104854-642d
- Branch: codex/20260518-104854-642d-bagi-importa
- Title: баги импорта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Time Doctor reload discrepancy repeats the known import/persistence class: immediate totals were correct, but hydration collapsed same-task assignments for different resources after refresh.
- Details: {"crossModuleConflict":{"zones":["ui","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"sources":["Docs/qa-implementation-log.md Time Doctor entries","CODEX_MEMORY.md Time Doctor import notes",".memory-bank actualDaily/import rules"]}}

## 2026-05-18 11:38:39 — TRIZ_TRIGGER
- Task ID: 20260518-104854-642d
- Branch: codex/20260518-104854-642d-bagi-importa
- Title: баги импорта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорта","codexmemory","qaimplementationlog","trizusagelog","assignments"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"assignments"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"assignments"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорта"}]}}

## 2026-05-18 12:08:17 — TRIZ_TRIGGER
- Task ID: 20260518-105554-f744
- Branch: codex/20260518-105554-f744-gruppy-importa
- Title: группы импорта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["группы","импорта","import","timedoctorimportplannertest","timedoctorimportplanner"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"группы"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"группы"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"группы"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-10-1827-shared-task-view-filters.md","token":"группы"}]}}

## 2026-05-18 12:59:06 — TRIZ_TRIGGER
- Task ID: 20260513-190016-0229
- Branch: codex/20260513-190016-0229-planirovanie-po-byudzhetu
- Title: планирование по бюджету
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["планирование","бюджету","contracts","routeparitytest","scenarioplanningconstrainttest","modulehistory","projectviewstate","scenarios","calculateresourcebasedschedule","planningconstraintstest","planningconstraints","scenarioiterationoptimizer","types","routes","periodreplans","periodreplanstest","202605181206planirovanieperioda","components","periodplanningpanel","periodplanning"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"scenarios"}]}}

## 2026-05-18 14:28:28 — TRIZ_TRIGGER
- Task ID: 20260518-141742-0aa9
- Branch: codex/20260518-141742-0aa9-share-starter-rules-with-gantt-bb
- Title: Share starter rules with gantt-bb
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["share","starter","rules","gantt","coderules","productcharter","projectcontext","qaplaybook","starterruleregistry","agents","claude","codexmemory","qaimplementationlog","trizusagelog","readme","contexthygiene"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"rules"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"rules"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"rules"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"rules"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"rules"}]}}

## 2026-05-18 15:45:06 — TRIZ_APPLIED
- Task ID: 20260518-141742-0aa9
- Branch: codex/20260518-141742-0aa9-share-starter-rules-with-gantt-bb
- Title: Share starter rules with gantt-bb
- Status: applied
- Reasons: historical_recurrence
- Summary: Segmentation/local quality: shared starter governance was separated from gantt-bb product/runtime behavior, and CODEX_MEMORY evidence was kept inside the existing Project Notes structure so operational-doc capture remains valid while product charter identity stays unchanged.
- Details: {"applied_at":"2026-05-18 15:45:06"}

## 2026-05-18 16:31:57 — TRIZ_TRIGGER
- Task ID: 20260518-161726-9cb3
- Branch: codex/20260518-161726-9cb3-bagi-importa
- Title: баги импорта
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорта","import","timedoctoractualwindowtest","timedoctoractualwindow"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорта"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорта"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"import"}]}}

## 2026-05-18 16:41:42 — TRIZ_TRIGGER
- Task ID: 20260518-161109-ae3e
- Branch: codex/20260518-161109-ae3e-import-vizkal
- Title: импорт визкал
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорт","визкал","prsmokespec"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорт"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорт"}]}}

## 2026-05-18 17:40:42 — TRIZ_APPLIED
- Task ID: 20260513-190016-0229
- Branch: codex/20260513-190016-0229-planirovanie-po-byudzhetu
- Title: планирование по бюджету
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделил противоречие rolling replanning: общий scenario seam сохранен, но period planning получил adapter/preview/apply/rollback слой; бюджетный дефицит вынесен в диагностику, а invalid/unfixable schedule блокирует apply. Для UI ожидания применен единый busy-state перед тяжелым расчетом.
- Details: {"applied_at":"2026-05-18 17:40:42"}

## 2026-05-18 21:24:16 — TRIZ_TRIGGER
- Task ID: 20260518-185316-19da
- Branch: codex/20260518-185316-19da-triz-metodiki
- Title: ТРИЗ методики
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["методики","projectcontext","research","agentpromptv2","knowledgepack","evalspecs","triztoolkitlayering","unifiedpracticaltoolkit"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"research"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"методики"},{"source":"Docs/qa-implementation-log.md","token":"research"}]}}

## 2026-05-19 10:29:35 — TRIZ_TRIGGER
- Task ID: 20260519-100608-f26d
- Branch: codex/20260519-100608-f26d-qa-night
- Title: qa night
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["night","workflows","qanightly","qaplaybook","perfcriticaltest","perfmeasurementtest","perfmeasurement"],"matches":[{"source":"Docs/qa-implementation-log.md","token":"night"}]}}

## 2026-05-19 11:46:55 — TRIZ_TRIGGER
- Task ID: 20260518-213704-c8eb
- Branch: codex/20260518-213704-c8eb-perenos-linear-orkestratora
- Title: перенос linear оркестратора
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["перенос","linear","оркестратора","coderules","projectcontext","agents","package","linearorchestratorexample","workflow","202605051204linearorchestrator","linearorchestrator","linearorchestratortest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перенос"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-05-19 15:56:23 — TRIZ_TRIGGER
- Task ID: 20260519-104521-2a24
- Branch: codex/20260519-104521-2a24-tosstsenarii
- Title: ТОСсценарии
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["тоссценарии","readme","scenarios","optimizertest","optimizer","scenariomethodologymbarusreport","scenarioplanningguide","202605191217optimalnayametodikastsenariev","methodologyprotocoltest","methodologyprotocol"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"readme"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"readme"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"}]}}

## 2026-05-20 15:03:03 — TRIZ_TRIGGER
- Task ID: 20260520-143717-d7e1
- Branch: codex/20260520-143717-d7e1-codex-complexity-optimizer
- Title: codex-complexity-optimizer
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["codex","complexity","optimizer","coderules","superpowersrouting","agents","evalspecs","complexityoptimizerrouting"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"codex"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"codex"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"codex"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"codex"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"codex"}]}}

## 2026-05-20 15:54:04 — TRIZ_TRIGGER
- Task ID: 20260520-143952-d937
- Branch: codex/20260520-143952-d937-thariq
- Title: Thariq
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["thariq","skills","bmadquickdev","spectemplate","step03implement","step05present","projectcontext","superpowersrouting","agents","codexmemory","evalspecs","implementationnotes","bmadquickdevnotestest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-05-20 17:46:58 — TRIZ_TRIGGER
- Task ID: 20260520-161511-449e
- Branch: codex/20260520-161511-449e-byudzhet-vkladka
- Title: бюджет вкладка
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["бюджет","вкладка","components","inlinedatepicker","budget","actualhourstest","actualhours","paymentreconciliationtest","paymentreconciliation","pagebudgetuitest","tablefilterstest","tablefilters"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"вкладка"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"вкладка"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"вкладка"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"бюджет"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"budget"}]}}

## 2026-05-20 18:37:31 — TRIZ_TRIGGER
- Task ID: 20260520-175950-7aa3
- Branch: codex/20260520-175950-7aa3-import-vyplat
- Title: импорт выплат
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорт","выплат","pagebudgetuitest","import","paymentimportplannertest","paymentimportplanner"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорт"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорт"}]}}

## 2026-05-20 19:19:52 — TRIZ_TRIGGER
- Task ID: 20260519-164248-fe68
- Branch: codex/20260519-164248-fe68-planirovanie-perioda
- Title: планирование периода
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["планирование","периода","routes","periodplans","contracts","periodreplanstest","components","periodplanningpanel","teamplanspanel","analytics","bottlenecktest","bottleneck","periodplanning","applyperiodplan","budgetbreakdowntest","budgetbreakdown","calculateperiodplanpreviewtest","calculateperiodplanpreview","calculateperiodplanscenarioschedule","freezepolicytest","freezepolicy","projectsliceadaptertest","types","periodplanningpaneltest","periodplanningpreviewdialogtest","periodplanningpreviewdialog","apisnapshotserializationtest","gantt","visibletimelinerangetest","visibletimelinerange"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"types"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"}]}}

## 2026-05-22 11:20:41 — TRIZ_TRIGGER
- Task ID: 20260522-101029-44f3
- Branch: codex/20260522-101029-44f3-bag-importa
- Title: баг импорта
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["импорта"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорта"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорта"},{"source":"plans/2026-04-23-1032-import-vyplat-csv.md","token":"импорта"}]}}

## 2026-05-22 12:27:46 — TRIZ_TRIGGER
- Task ID: 20260522-115012-218d
- Branch: codex/20260522-115012-218d-guard-zavisimostey-pri-udalenii-i-perenose
- Title: guard зависимостей при удалении и переносе
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["guard","зависимостей","удалении","переносе","gantt","dependencytopologytest","dependencytopology"],"matches":[{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"guard"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"переносе"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"зависимостей"}]}}

## 2026-05-27 12:24:59 — TRIZ_TRIGGER
- Task ID: 20260527-114401-174d
- Branch: codex/20260527-114401-174d-kodeks
- Title: кодекс
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["кодекс","coderules","projectcontext","qaplaybook","superpowersrouting","agents","codexoperatingplaybook","evalspecs","202605271153openaicodexrulesaudit"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-05-27 16:30:07 — TRIZ_TRIGGER
- Task ID: 20260527-133955-4331
- Branch: codex/20260527-133955-4331-codex-pro
- Title: Codex Pro
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["codex","coderules","codexoperatingplaybook","package","evalspecs","projectskilloptimizer","projectskilloptimizertest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"codex"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"codex"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"codex"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"codex"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"codex"}]}}

## 2026-06-01 11:19:28 — TRIZ_APPLIED
- Task ID: 20260601-110423-0383
- Branch: codex/20260601-110423-0383-fix-npm-audit-vulnerabilities
- Title: Fix npm audit vulnerabilities
- Status: applied
- Reasons: -
- Summary: Применены принципы сегментации и обратной связи: audit fixes внесены только в package manifests/locks, generated backend/node_modules использован для runtime smoke и затем откатан из diff.
- Details: {"applied_at":"2026-06-01 11:19:28"}

## 2026-06-01 11:19:51 — TRIZ_TRIGGER
- Task ID: 20260601-110423-0383
- Branch: codex/20260601-110423-0383-fix-npm-audit-vulnerabilities
- Title: Fix npm audit vulnerabilities
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["audit","vulnerabilities","trizusagelog","packagelock","package"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"audit"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"audit"}]}}

## 2026-06-01 13:05:00 — TRIZ_TRIGGER
- Task ID: 20260601-124259-ca9d
- Branch: codex/20260601-124259-ca9d-share-starter-rules-with-gantt-bb
- Title: Share starter rules with gantt-bb
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["share","starter","rules","gantt","coderules","projectcontext","starterruleregistry","agents","claude","codexmemory","readme","worktreestart","worktreestarttest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"rules"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"rules"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"rules"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"rules"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"rules"}]}}

## 2026-06-01 14:02:18 — TRIZ_TRIGGER
- Task ID: 20260601-105725-0d48
- Branch: codex/20260601-105725-0d48-webright
- Title: Webright
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["webright","qae2eisolated","components","crossprojectworkload","scenarios","calculatescenariometrics","schedule","calculateschedule","resourceallocation","helpers","prsmokespec"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"scenarios"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"scenarios"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"schedule"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"scenarios"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"scenarios"}]}}

## 2026-06-01 15:33:23 — TRIZ_TRIGGER
- Task ID: 20260601-143114-87a5
- Branch: codex/20260601-143114-87a5-webright
- Title: Webright
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["webright","skills","initialskill","evalspecs","projectskilloptimizer","qaplaybook"],"matches":[{"source":"Docs/qa-implementation-log.md","token":"skills"}]}}

## 2026-06-01 15:49:47 — TRIZ_TRIGGER
- Task ID: 20260601-143235-c855
- Branch: codex/20260601-143235-c855-skill-cleaner
- Title: Skill Cleaner
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["skill","cleaner","coderules","evalspecs","goalseed","superpowersrouting","codexmemory","package","worktreestart","worktreestarttest","readme","skillcardtemplate","skillcards","skillcleanerrouting","skillcleaner","skillcleanertest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"package"}]}}

## 2026-06-01 15:53:02 — TRIZ_APPLIED
- Task ID: 20260601-143235-c855
- Branch: codex/20260601-143235-c855-skill-cleaner
- Title: Skill Cleaner
- Status: applied
- Reasons: historical_recurrence
- Summary: TRIZ-pass: противоречие между строгим persisted read-back автозапуска Codex и нестабильным parallel-test симптомом. Выбран принцип обратной связи и предварительного действия: не менять рабочую логику без устойчивой репродукции, подтвердить узкий и полный тестовый проход, затем продолжить штатный conveyor.
- Details: {"applied_at":"2026-06-01 15:53:02"}

## 2026-06-01 16:34:26 — TRIZ_APPLIED
- Task ID: 20260601-161013-c5a1
- Branch: codex/20260601-161013-c5a1-pochinit-avtootkrytie-codex-chata-dlya-worktree
- Title: починить автооткрытие codex чата для worktree
- Status: applied
- Reasons: historical_recurrence
- Summary: TRIZ-pass: противоречие между требованием открывать ровно созданный managed worktree в Codex Desktop и тем, что app-level fallback может создать второй worktree или оставить владельца в ручном выборе папки. Выбраны принципы сегментации и посредника: repo conveyor отвечает за branch/task state, `codex://new?path=<exact worktreePath>` регистрирует/выбирает точную папку в Desktop, а read-back остаётся единственным доказательством доставки seed.
- Details: {"contradiction":"нужно автоматическое открытие нового чата без ручного поиска папки, но нельзя подменять task-state вторым unmanaged worktree","principles":["1: сегментация (создание worktree остаётся в repo conveyor, открытие чата вынесено в Desktop handoff)","24: посредник (deep link регистрирует exact path перед thread fallback)","23: обратная связь (verified только после persisted read-back exact cwd/seed)"],"resolved":"fallback больше не ведёт к ручному поиску папки или второму worktree; проверка остаётся read-back based"}

## 2026-06-01 16:42:40 — TRIZ_TRIGGER
- Task ID: 20260601-163927-1ffe
- Branch: codex/20260601-163927-1ffe-testovyy-worktree-autoopen
- Title: тестовый worktree autoopen
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["тестовый","worktree","autoopen"],"matches":[{"source":"plans/2026-02-20-2214-plan-mode-only-governance.md","token":"worktree"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"тестовый"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"тестовый"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"worktree"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"worktree"}]}}

## 2026-06-01 16:44:44 — TRIZ_TRIGGER
- Task ID: 20260601-161013-c5a1
- Branch: codex/20260601-161013-c5a1-pochinit-avtootkrytie-codex-chata-dlya-worktree
- Title: починить автооткрытие codex чата для worktree
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["починить","автооткрытие","codex","worktree","coderules","evalspecs","goalseed","codexmemory","trizusagelog","worktreestart","worktreestarttest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"codex"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"codex"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"codex"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"codex"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"codex"}]}}

## 2026-06-03 12:03:33 — TRIZ_TRIGGER
- Task ID: 20260603-114422-72bd
- Branch: codex/20260603-114422-72bd-skill-governance-cards-and-description-compactio
- Title: skill governance cards and description compaction
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["skill","governance","cards","description","compaction","skillcards","codexcodebasereconad3e9ed8","codexghaddresscommentse39a93f1","codexghfixcif2eb9ea4","codexpluginbrowsercontrolinappbrowser62a33386","codexpluginchromecontrolchrome9d92ff7c","codexplugincoderabbitcodereviewa216ed48","codexplugincodexsecurityattackpathanalysisa4109c84","codexplugincodexsecuritydeepsecurityscanf40a82da","codexplugincodexsecurityfindingdiscoveryd8d01b1d","codexplugincodexsecurityfixfinding480e8e7a","codexplugincodexsecuritysecuritydiffscan4942193b","codexplugincodexsecuritysecurityscan7e667db7","codexplugincodexsecuritythreatmodelea150bf3","codexplugincodexsecurityvalidation48b3215e","codexplugindocumentsdocumentsb9cf69d7","codexpluginfigmafigmacodeconnect0336128e","codexpluginfigmafigmacreatenewfile082f2882","codexpluginfigmafigmageneratedesign658d3b26","codexpluginfigmafigmageneratediagram227f36b9","codexpluginfigmafigmageneratelibrary2f3c08cb","codexpluginfigmafigmauseef07adcf","codexpluginfigmafigmausefigjamfd4eba54","codexpluginfigmafigmauseslidese6ff80e0","codexpluginpresentationspresentations43d9498b"],"matches":[{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"governance"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"governance"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"governance"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"governance"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"governance"}]}}

## 2026-06-03 16:17:11 — TRIZ_TRIGGER
- Task ID: 20260603-140010-58da
- Branch: codex/20260603-140010-58da-weekly-plan
- Title: weekly план
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["weekly","components","weeklyreportpanel","initialstate","reports","weeklyreportstest","weeklyreports"],"matches":[{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"components"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"weekly"},{"source":"plans/2026-04-22-1511-timeline-budget.md","token":"reports"},{"source":"plans/2026-05-18-1206-planirovanie-perioda.md","token":"components"}]}}

## 2026-06-03 16:57:58 — TRIZ_TRIGGER
- Task ID: 20260603-153153-95e2
- Branch: codex/20260603-153153-95e2-import-td-bagi
- Title: импорт TD баги
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["импорт","pagebudgetuitest","budget","actualhourstest","actualhours","import","timedoctorimportplannertest","timedoctorimportplanner","202606031551tdliteralresourcematch","timedoctorparentactualrepairtest","timedoctorparentactualrepair"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорт"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"импорт"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"budget"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорт"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорт"}]}}

## 2026-06-05 14:18:59 — TRIZ_TRIGGER
- Task ID: 20260605-131443-efd0
- Branch: codex/20260605-131443-efd0-vizual-gant
- Title: визуал гант
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["визуал","projectviewstatetest","projectviewstate","workspacestore","model","pageganttuitest"],"matches":[{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"визуал"},{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"визуал"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"визуал"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"визуал"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"визуал"}]}}

## 2026-06-05 14:21:49 — TRIZ_TRIGGER
- Task ID: 20260605-123212-35fa
- Branch: codex/20260605-123212-35fa-bagi-importa
- Title: баги импорта
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["импорта","import","timedoctorimportplannertest","timedoctorimportplanner","timedoctortitlerulestest","timedoctortitlerules","202606051341tdslidesmatch"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"импорта"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"импорта"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"импорта"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"импорта"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"import"}]}}

## 2026-06-05 14:55:30 — TRIZ_APPLIED
- Task ID: 20260605-131443-efd0
- Branch: codex/20260605-131443-efd0-vizual-gant
- Title: визуал гант
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: TRIZ: исправлен общий seam Time Doctor import planner вместо локального UI-обхода; строки без кандидатов теперь явно создают новую задачу, recurring Daily остается ручным выбором, регрессии закрыты unit guards и browser smoke.
- Details: {"applied_at":"2026-06-05 14:55:30"}

## 2026-06-09 10:09:47 — TRIZ_APPLIED
- Task ID: 20260609-095421-9de2
- Branch: codex/20260609-095421-9de2-nightly-qa-recovery-system
- Title: Nightly QA recovery system
- Status: applied
- Reasons: historical_recurrence
- Summary: Split the recurring nightly failure into two separate recovery seams: CI CLI compatibility and local native backend dependency recovery.
- Details: {"principle":"separation_by_condition","contradiction":"Nightly QA must be strict enough to fail real regressions, but resilient enough to repair stale local/generated dependency state before deterministic checks.","resolution":["Replace stale Vitest --poolOptions flag with current Vitest 4 worker controls in qa:perf:critical.","Make backend dependency preflight instantiate better-sqlite3 with an in-memory database, because require-only checks miss native ABI drift.","Route qa:agent through the same backend-aware dependency preflight so full QA can recover before running backend contracts and SQLite-backed tests."],"verification":["npm run qa:perf:critical PASS","npm run qa:e2e:nightly PASS","npm run qa:nightly PASS","npm run qa:agent PASS"]}

## 2026-06-09 10:09:47 — TRIZ_TRIGGER
- Task ID: 20260609-095421-9de2
- Branch: codex/20260609-095421-9de2-nightly-qa-recovery-system
- Title: Nightly QA recovery system
- Status: required
- Reasons: historical_recurrence
- Summary: Daily `qa-nightly.yml` failures repeated from 2026-06-01 through 2026-06-09 after last green run on 2026-05-31.
- Details: {"historicalRecurrence":{"matched":true,"tokens":["qa-nightly","qa:perf:critical","qa:agent","dependency-preflight","better-sqlite3","vitest"],"matches":[{"source":"GitHub Actions qa-nightly.yml runs","token":"qa-nightly"},{"source":"package.json qa:perf:critical","token":"qa:perf:critical"},{"source":"scripts/dependency-preflight.mjs","token":"better-sqlite3"},{"source":"scripts/deterministic-feedback-loop.mjs","token":"qa:agent"}]}}

## 2026-06-09 13:44:32 — TRIZ_TRIGGER
- Task ID: 20260609-095421-9de2
- Branch: codex/20260609-095421-9de2-nightly-qa-recovery-system
- Title: Nightly QA recovery system
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["nightly","recovery","system"],"matches":[{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"recovery"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"system"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"system"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"system"},{"source":"plans/2026-03-15-1630-project-start-manual-edit.md","token":"system"}]}}

## 2026-06-19 12:26:32 — TRIZ_TRIGGER
- Task ID: 20260619-121010-47a8
- Branch: codex/20260619-121010-47a8-dorabotki-byudzhet
- Title: доработки бюджет
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["доработки","бюджет","gantt","timelinebudget","prsmokespec"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"gantt"}]}}

## 2026-06-23 12:00:26 — TRIZ_TRIGGER
- Task ID: 20260623-115456-0be2
- Branch: codex/20260623-115456-0be2-ispravit-perekrytie-dat-v-taymlayne
- Title: исправить перекрытие дат в таймлайне
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["исправить","перекрытие","таймлайне","prsmokespec"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"перекрытие"},{"source":"plans/2026-03-10-1827-shared-task-view-filters.md","token":"таймлайне"},{"source":"plans/2026-03-10-1840-task-segments-shared-base.md","token":"таймлайне"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"таймлайне"}]}}

## 2026-07-13 17:01:20 — TRIZ_TRIGGER
- Task ID: 20260713-164311-c770
- Branch: codex/20260713-164311-c770-job-story-plan-format
- Title: job story plan format
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["story","format"],"matches":[{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"story"},{"source":"plans/2026-03-13-1222-finish-publish-stabilization.md","token":"story"},{"source":"plans/2026-03-13-1424-system-hardening-audit.md","token":"story"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"format"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"story"}]}}

## 2026-07-14 10:43:36 — TRIZ_TRIGGER
- Task ID: 20260713-175555-64bd
- Branch: codex/20260713-175555-64bd-ispravit-post-commit-qa-hvosty-konveyera
- Title: исправить post-commit QA хвосты конвейера
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","commit","хвосты","конвейера","coderules","qaplaybook","agents","worktreedocconflicts","worktreedocconflictstest","worktreefinishcoreintegrationtest","worktreefinishcore","worktreemergemain","worktreemergemaintest","worktreeoperationaldocs","worktreeoperationaldocstest","worktreeqaagent","evalspecs","postcommitconveyorresidue"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"commit"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"commit"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"commit"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"commit"}]}}

## 2026-07-17 — Starter rule-share catch-up (gantt-bb)

- Trigger: не сработал на pre-finish deterministic QA.
- TRIZ-вклад: не применялось; импорт ограничен exact missing-list и не меняет downstream product identity.
- Повторная проверка обязательна после canonical task QA/finish; при `TRIZ_TRIGGER` нужно добавить `TRIZ_APPLIED` до закрытия task.

## 2026-07-17 13:29:47 — TRIZ_TRIGGER
- Task ID: 20260717-124336-80b2
- Branch: codex/20260717-124336-80b2-share-starter-rules-with-gantt-bb
- Title: Share starter rules with gantt-bb
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["share","starter","rules","gantt","coderules","qaplaybook","starterruleregistry","agents","claude","codexmemory","qaimplementationlog","trizusagelog","readme","202607171255sharestarterrules"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"rules"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"rules"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"rules"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"rules"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"rules"}]}}

## 2026-07-17 13:30:57 — TRIZ_APPLIED
- Task ID: 20260717-124336-80b2
- Branch: codex/20260717-124336-80b2-share-starter-rules-with-gantt-bb
- Title: Share starter rules with gantt-bb
- Status: applied
- Reasons: historical_recurrence
- Summary: Разделили переносимый baseline и уникальную identity проекта; stable rule id и exact missing-list ограничили import; registry и full QA служат guard; preview tsconfig residue исключён из task commit.
- Details: {"applied_at":"2026-07-17 13:30:57"}

## 2026-07-17T10:30:05.161Z 20260717-124336-80b2 — TRIZ_APPLIED

- **Триггеры:** `historical_recurrence`.
- **Противоречие:** reusable baseline должен одинаково действовать во всех canonical/mirror surfaces, но downstream product identity, adapters, profiles и local/private state должны остаться уникальными и неизменными.
- **Принципы:** разделение по объекту, посредник, копирование и предварительное ограничение.
- **Решение:** exact missing-list отделён от present/partial rules; stable registry id служит посредником; переносимые формулировки копируются только в заявленные существующие surfaces; product charter получает только отдельный identity guard, когда он есть в target contract.
- **Что устранено:** исключены bulk-copy чужой product identity, повторный импорт present rules и скрытое смешивание operational/local state с governance.
- **Guard/evidence:** registry/required-fragment check, downstream full QA, canonical task finish и повторный outbound scan.
- **Fallback/долг:** отсутствующие downstream skill/template surfaces не создаются автоматически; code seam обновлён только там, где exact missing rule не был реализован поведением.

## 2026-07-20 12:45:30 — TRIZ_TRIGGER
- Task ID: 20260720-123357-76ed
- Branch: codex/20260720-123357-76ed-ekvivalentnost-main-pered-cleanup
- Title: Эквивалентность main перед cleanup
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["эквивалентность","перед","cleanup","coderules","projectcontext","qaplaybook","agents","claude","package","finishprofile","finishruntimeverify"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"перед"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"перед"}]}}

## 2026-07-20 12:47:00 — TRIZ_APPLIED
- Task ID: 20260720-123357-76ed
- Branch: codex/20260720-123357-76ed-ekvivalentnost-main-pered-cleanup
- Status: applied
- Reasons: historical_recurrence, cross-module finish/runtime boundary
- Summary: разделить reusable cleanup invariant и project-owned runtime verification.
- Details: `finish-profile` объявляет SQLite как local-only state; pre/post hook проверяет canonical-main source, наличие DB и API contracts, не выполняя production migration/restart.

## 2026-07-20 16:41:30 — TRIZ_TRIGGER
- Task ID: 20260720-132003-b1b9
- Branch: codex/20260720-132003-b1b9-structured-access-rule-import
- Title: Structured access rule import
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["structured","access","import","coderules","projectcontext","qaplaybook","starterruleregistry","agents","claude","codexmemory","qaimplementationlog","readme","connectionaccesspolicy","evalspecs","structuredaccesspolicy","202607201320structuredaccessruleimport","connectionaccesspolicytest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-07-20 16:59:11 — TRIZ_TRIGGER
- Task ID: 20260720-165246-f735
- Branch: codex/20260720-165246-f735-ustranenie-aktualnyh-dev-uyazvimostey
- Title: устранение актуальных dev-уязвимостей
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["устранение","актуальных","уязвимостей","qaplaybook","agents","codexmemory","packagelock","package","securitygate","securitygatetest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-07-20 17:00:49 — TRIZ_APPLIED
- Task ID: 20260720-165246-f735
- Branch: codex/20260720-165246-f735-ustranenie-aktualnyh-dev-uyazvimostey
- Title: устранение актуальных dev-уязвимостей
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-принципы 1 (сегментация), 10 (предварительное действие) и 23 (обратная связь): production-only evidence сохранён отдельно, весь исполняемый root dev/tooling graph обновлён совместимыми версиями после clean install, а полный high/critical audit и behavior-test теперь предотвращают повторение без major-upgrade и без ослабления QA.
- Details: {"applied_at":"2026-07-20 17:00:49"}

## 2026-07-20 17:05:35 — TRIZ_TRIGGER
- Task ID: 20260720-170346-74ba
- Branch: codex/20260720-170346-74ba-ispravit-pre-commit-preview-residue
- Title: исправить pre-commit preview residue
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","commit","preview","residue","worktreeoperationaldocs","worktreeoperationaldocstest","tsconfig"],"matches":[{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"commit"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"commit"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"commit"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"commit"},{"source":"plans/2026-02-20-1301-project-open-freeze.md","token":"commit"}]}}

## 2026-07-20 17:08:40 — TRIZ_APPLIED
- Task ID: 20260720-170346-74ba
- Branch: codex/20260720-170346-74ba-ispravit-pre-commit-preview-residue
- Title: исправить pre-commit preview residue
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены TRIZ-принципы 24 (посредник) и 2 (вынесение): semantic preview classifier перенесён на pre-commit boundary и отделяет только task-specific generated paths от реальных tsconfig-изменений; canonical wildcard сохраняет preview types без накопления residue, а любой non-preview drift остаётся видимым и не скрывается.
- Details: {"applied_at":"2026-07-20 17:08:40"}

## 2026-07-20 18:37:49 — TRIZ_TRIGGER
- Task ID: 20260720-181636-7788
- Branch: codex/20260720-181636-7788-goal-seed-staged-handoff-rules
- Title: Goal Seed staged handoff rules
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["staged","handoff","rules","coderules","evalspecs","goalseed","projectcontext","qaplaybook","starterruleregistry","agents","claude","codexmemory","readme","worktreestart","worktreestarttest","20260720goalseedstagedhandoffrules"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"rules"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"rules"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"rules"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"rules"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"rules"}]}}

## 2026-07-21 10:25:00 — TRIZ_TRIGGER
- Task ID: 20260721-101236-a57d
- Branch: codex/20260721-101236-a57d-ispravit-qa-nightly-brace-expansion-security-adv
- Title: Исправить QA Nightly brace-expansion security advisory
- Status: required
- Reasons: historical_recurrence
- Summary: Новый high advisory повторил класс nightly security drift через сутки после полного dev/tooling audit hardening.
- Details: {"historicalRecurrence":{"matched":true,"tokens":["qa-nightly","security","advisory","brace-expansion","dev-tooling"],"matches":[{"source":"Docs/qa-implementation-log.md 2026-07-20 dev vulnerabilities","token":"dev-tooling"},{"source":"CODEX_MEMORY.md 2026-04-15 Next advisory","token":"advisory"}]}}

## 2026-07-21 10:25:30 — TRIZ_APPLIED
- Task ID: 20260721-101236-a57d
- Branch: codex/20260721-101236-a57d-ispravit-qa-nightly-brace-expansion-security-adv
- Title: Исправить QA Nightly brace-expansion security advisory
- Status: applied
- Reasons: historical_recurrence
- Summary: Применён принцип 3 «локальное качество» / separation by condition: несовместимые major-линии `brace-expansion` исправлены независимыми nested overrides, а ключ `"."` сохранил прежние parent pins `minimatch`, поэтому строгий audit восстановлен без обновления основного tooling stack.
- Details: {"applied_at":"2026-07-21 10:25:30","verification":["npm ls brace-expansion --all","npm run qa:security","npm run qa:nightly"]}

## 2026-07-21 10:32:45 — TRIZ_TRIGGER
- Task ID: 20260721-101236-a57d
- Branch: codex/20260721-101236-a57d-ispravit-qa-nightly-brace-expansion-security-adv
- Title: Исправить QA Nightly brace-expansion security advisory
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","nightly","brace","expansion","security","advisory","codexmemory","qaimplementationlog","trizusagelog","packagelock","package"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"}]}}

## 2026-07-21 16:36:40 — TRIZ_TRIGGER
- Task ID: 20260721-160503-b476
- Branch: codex/20260721-160503-b476-ispravit-rashozhdenie-budget-posle-importa-time
- Title: Исправить расхождение Budget после импорта Time Doctor
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["исправить","расхождение","budget","после","импорта","doctor","pagebudgetuitest","projectviewstatetest","projectviewstate"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"после"},{"source":"plans/2026-02-19-1249-commit-rules-update.md","token":"после"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"после"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"после"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"после"}]}}

## 2026-07-21 18:10:50 — TRIZ_APPLIED
- Task ID: 20260721-160503-b476
- Branch: codex/20260721-160503-b476-ispravit-rashozhdenie-budget-posle-importa-time
- Title: Исправить расхождение Budget после импорта Time Doctor
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Budget включён в общий planned-load worker; silent fallback заменён явными pending/refreshing/error состояниями, а регрессия закрыта unit и browser guard.
- Details: {"applied_at":"2026-07-21 18:10:50"}

## 2026-07-22 11:25:39 — TRIZ_TRIGGER
- Task ID: 20260722-111746-0493
- Branch: codex/20260722-111746-0493-ispravit-qa-nightly-sharp-security-advisory
- Title: Исправить QA Nightly sharp security advisory
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","nightly","sharp","security","advisory","packagelock","package"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"}]}}

## 2026-07-22 11:36:53 — TRIZ_APPLIED
- Task ID: 20260722-111746-0493
- Branch: codex/20260722-111746-0493-ispravit-qa-nightly-sharp-security-advisory
- Title: Исправить QA Nightly sharp security advisory
- Status: applied
- Reasons: historical_recurrence
- Summary: Применён принцип separation by condition: override ограничен веткой next@16.2.6 -> sharp@0.35.3; downgrade Next и ослабление security gate исключены; совместимость подтверждена clean install, native transform, full nightly и qa:agent.
- Details: {"applied_at":"2026-07-22 11:36:53","verification":["clean install","sharp native transform","qa:security","qa:nightly","qa:agent"]}

## 2026-07-23 14:59:31 — TRIZ_TRIGGER
- Task ID: 20260723-143941-db1b
- Branch: codex/20260723-143941-db1b-qa-night
- Title: qa night
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["night","codexmemory","qaimplementationlog","packagelock","package"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"package"}]}}

## 2026-07-23 15:14:26 — TRIZ_TRIGGER
- Task ID: 20260722-174218-e8a5
- Branch: codex/20260722-174218-e8a5-melkie-pravki
- Title: мелкие правки
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["мелкие","правки","prsmokespec"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"правки"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"правки"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"правки"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"правки"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"правки"}]}}

## 2026-07-23 15:14:45 — TRIZ_APPLIED
- Task ID: 20260723-143941-db1b
- Branch: codex/20260723-143941-db1b-qa-night
- Title: qa night
- Status: applied
- Reasons: historical_recurrence
- Summary: Применён принцип разделения по условиям: exact parent selector обновлён вместе с Next 16.2.11, поэтому patched framework сохраняет sharp 0.35.3; audit suppression и blind Next-only bump исключены; clean install, full nightly browser QA и qa:agent PASS.
- Details: {"applied_at":"2026-07-23 15:14:45"}

## 2026-07-23 23:34:17 — TRIZ_TRIGGER
- Task ID: 20260723-160542-468a
- Branch: codex/20260723-160542-468a-td-api
- Title: TD Api
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["readme","package","202607231633connecttimedoctorapi","timedoctorcompanioninstall","timedoctorcompanionlib","timedoctorcompanion","timedoctorcompaniontest","components","timedoctorconnectdialog","import","timedoctorapisourcetest","timedoctorapisource"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"readme"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"readme"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"readme"}]}}

## 2026-07-23 23:53:23 — TRIZ_APPLIED
- Task ID: 20260723-160542-468a
- Branch: codex/20260723-160542-468a-td-api
- Title: TD Api
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Локальный companion-медиатор изолирует JWT, а виртуальный CSV сводит API и файл в единый planner/finalize-контур.
- Details: Применены принципы 24 Посредник и 5 Объединение; удалённый backend и существующий импорт не дублируются и не получают секрет.

## 2026-07-24 09:36:41 — TRIZ_APPLIED
- Task ID: 20260724-114348-d1c3
- Branch: codex/20260724-114348-d1c3-parole
- Title: parole
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделение лимитов по IP/principal, предварительная резервация до scrypt и изоляция backend за nginx устраняют обход brute-force/CPU DoS без усложнения auth.
- Details: {"contradiction":"Дорогая scrypt-проверка нужна для безопасности пароля, но должна оставаться недоступной для дешевого обхода limiter через параллелизм, смену логина или proxy IP.","principles":["1: сегментация — независимые IP и principal buckets","10: предварительное действие — попытка резервируется до scrypt","2: вынесение — backend-порт изолируется за nginx","24: посредник — QA выбирает опубликованный API mount"],"resolved":"Каждый IP получает общий предел дорогих проверок, burst учитывается до await, production QA использует /gant/api, transport fallback cleanup не обрывается на первом URL.","fallback":"In-memory limiter сбрасывается при рестарте и не координируется между репликами; для одного backend это допустимо, при горизонтальном масштабировании нужен общий store."}

## 2026-07-24 10:18:00 — TRIZ_APPLIED
- Task ID: 20260724-101020-ba6b
- Branch: codex/20260724-101020-ba6b-qa-night
- Title: qa night
- Status: applied
- Reasons: historical_recurrence
- Summary: Строгий blocking security gate оставлен неизменным, текущий PostCSS advisory закрыт минимальным безопасным override, а повторяющаяся ручная диагностика отделена во времени и по функции в ежедневный read-only post-check после QA Nightly.
- Details: {"runId":"30070002625","advisory":"GHSA-6g55-p6wh-862q","dependency":"postcss","from":"8.5.10","to":"8.5.12","automationId":"ganttbb-qa-nightly-post-check"}

## 2026-07-24 10:48:58 — TRIZ_TRIGGER
- Task ID: 20260724-101020-ba6b
- Branch: codex/20260724-101020-ba6b-qa-night
- Title: qa night
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["night","qaimplementationlog","trizusagelog","packagelock","package"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"package"}]}}

## 2026-07-24 11:23:10 — TRIZ_TRIGGER
- Task ID: 20260722-162908-443b
- Branch: codex/20260722-162908-443b-istochnik-dannyh
- Title: источник данных
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["источник","данных","routes","crossworkload","state","contracts","dbjsonsafetytest","dbmigrationstest","dbprojectchangesnooptest","requestbodylimittest","responsecompressiontest","staterestoreroutetest","package","components","weeklyreportpanel","pagebudgetuitest","analytics","bottleneck","keymetricstest","keymetrics","apihttpmethodfallbacktest","budget","actualhourstest","actualhours","paymentreconciliationtest","paymentreconciliation","gantt","helicopterviewtest","helicopterview","import"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"источник"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"источник"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"источник"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"}]}}

## 2026-07-24 11:34:56 — TRIZ_TRIGGER
- Task ID: 20260722-162908-443b
- Branch: codex/20260722-162908-443b-istochnik-dannyh
- Title: источник данных
- Status: required
- Reasons: qa_repeat_stage
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"qaRepeatStage":{"stage":"qaSmokePr","repeatCount":2},"historicalRecurrence":{"matched":true,"tokens":["источник","данных","trizusagelog","routes","crossworkload","state","contracts","dbjsonsafetytest","dbmigrationstest","dbprojectchangesnooptest","requestbodylimittest","responsecompressiontest","staterestoreroutetest","package","components","weeklyreportpanel","pagebudgetuitest","analytics","bottleneck","keymetricstest","keymetrics","apihttpmethodfallbacktest","budget","actualhourstest","actualhours","paymentreconciliationtest","paymentreconciliation","gantt","helicopterviewtest","helicopterview"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"источник"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"источник"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"источник"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"routes"}]}}

## 2026-07-24 12:25:51 — TRIZ_TRIGGER
- Task ID: 20260724-114348-d1c3
- Branch: codex/20260724-114348-d1c3-parole
- Title: parole
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core","ui"],"zoneCount":3},"historicalRecurrence":{"matched":true,"tokens":["parole","deploy","dockercompose","package","deployagent","deployagenttest","qacleanupprojects","qacleanupprojectstest","qae2eisolated","qae2eisolatedtest","layout","helpers","prsmokespec","contracts","authtest","generateauthenv","generateauthenvtest","qaauthfixture","components","authgate","authspec"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"package"}]}}

## 2026-07-24 15:17:47 — TRIZ_TRIGGER
- Task ID: 20260724-151207-3670
- Branch: codex/20260724-151207-3670-integrate-td-api-with-current-main
- Title: Integrate TD API with current main
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["integrate","current","readme","package","202607231633connecttimedoctorapi","timedoctorcompanioninstall","timedoctorcompanioninstalltest","timedoctorcompanionlib","timedoctorcompanion","timedoctorcompaniontest","components","inlinedatepicker","timedoctorconnectdialog","import","timedoctorapisourcetest","timedoctorapisource","prsmokespec"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"readme"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"readme"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"readme"}]}}

## 2026-07-24 15:29:00 — TRIZ_DECISION
- Task ID: 20260724-151207-3670
- Contradiction: подключить новый API-источник и при этом не потерять актуальный SSOT provenance-контракт из `main` и не создать второй импортный контур.
- Principles: дробление входных адаптеров, посредник в виде канонического CSV, объединение общих preview/finalize стадий.
- Decision: API-ответ сериализуется в виртуальный CSV, получает тот же `sourceHash`, а имя выбранного TD-проекта передаётся как `projectNameOverride`; далее оба источника используют один `buildTimeDoctorPreview` и один finalize path.
- Result: конфликт `src/app/page.tsx` разрешён без выбора одной функции в ущерб другой; targeted tests, full QA и live browser oracle прошли.

## 2026-07-24 15:50:19 — TRIZ_TRIGGER
- Task ID: 20260724-151714-7d00
- Branch: codex/20260724-151714-7d00-collapse-only-autosave-ne-menyaet-business-revis
- Title: Collapse-only autosave не меняет business revision
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["api","core"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["collapse","autosave","меняет","business","revision","contracts","dbprojectchangesnooptest","prsmokespec"],"matches":[{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"меняет"},{"source":"plans/2026-02-20-1453-planning-mode-and-text-plan.md","token":"меняет"},{"source":"plans/2026-02-23-1335-gantt-group-filter.md","token":"меняет"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"contracts"},{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"contracts"}]}}

## 2026-07-24 15:53:15 — TRIZ_APPLIED
- Task ID: 20260724-153941-11d7
- Branch: codex/20260724-153941-11d7-successor-aware-cleanup-dlya-td-worktrees
- Title: Successor-aware cleanup для TD worktrees
- Status: applied
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Обычный strict cleanup сохранён, а для exact-task с принятым successor добавлен отдельный fail-closed контур с lineage, current-main acceptance, sealed local-only backup и pre/post verification.
- Details: {"contradiction":"Нужно удалить уже опубликованный worktree, но exact blob equality законно нарушена более поздней принятой работой; ослабление default gate опасно.","principles":["3: локальное качество — отдельный successor-only режим","10: предварительное действие — lineage, QA и backup до удаления","24: посредник — project-owned pre/post verifier"],"resolved":"Режим не включается автоматически: требует exact task id, explicit successor SHA и owner approval; любой drift блокирует deletion.","fallback":"Remote task branches сохраняются для rollback/audit; production не затрагивается."}

## 2026-07-24 15:57:35 — TRIZ_TRIGGER
- Task ID: 20260724-153941-11d7
- Branch: codex/20260724-153941-11d7-successor-aware-cleanup-dlya-td-worktrees
- Title: Successor-aware cleanup для TD worktrees
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["successor","aware","cleanup","worktrees","coderules","qaplaybook","agents","codexmemory","trizusagelog","worktreefinishcore","worktreefinishcoretest","evalspecs","successorawareworktreecleanup","worktreelocalonlyinventory","worktreelocalonlyinventorytest","worktreesuccessorequivalence","worktreesuccessorequivalencetest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"agents"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-07-24 16:06:09 — TRIZ_APPLIED
- Task ID: 20260724-151714-7d00
- Branch: codex/20260724-151714-7d00-collapse-only-autosave-ne-menyaet-business-revis
- Title: Collapse-only autosave не меняет business revision
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Применён принцип разделения по условию: общий backend persistence seam сравнивает только затронутые строки с canonical SQL projection, относит чистый collapse к view, смешанный diff к обеим ревизиям, а неоднозначные операции оставляет на business fail-safe пути.
- Details: {"contradiction":"полный entity-upsert должен сохранять layout без business revision, но любые реальные business-поля обязаны оставаться под business conflict gate","principles":["3: локальное качество","24: посредник","23: обратная связь"],"resolved":"server-side conditional classifier плюс bulk lookup затронутых IDs и revision/browser regression guards","rejected":["client-supplied view flag","новая schema/API","полная загрузка проекта","отдельный save path"],"verification":["backend contracts 65/65","perf guard 2/2","qa:agent PASS","isolated browser smoke 17 passed"]}

## 2026-07-25 13:37:46 — TRIZ_APPLIED
- Task ID: 20260725-101332-6490
- Branch: codex/20260725-101332-6490-ispravit-qa-nightly-auth-contract-isolated-db
- Title: Исправить QA Nightly auth contract isolated DB
- Status: applied
- Reasons: -
- Summary: Применены принципы 1 (сегментация), 10 (предварительное действие), 24 (посредник) и 35 (изменение параметров): auth contract изолирован уникальной test-only SQLite; несовместимые minimatch major-lines сохранены, а безопасная brace-expansion@5.0.8 подключена через минимальный dual-API adapter; postcss обновлён в 8.5-линии; security gate не менялся, fallback/skip отсутствуют.
- Details: {"applied_at":"2026-07-25 13:37:46"}

## 2026-07-25 13:38:21 — TRIZ_TRIGGER
- Task ID: 20260725-101332-6490
- Branch: codex/20260725-101332-6490-ispravit-qa-nightly-auth-contract-isolated-db
- Title: Исправить QA Nightly auth contract isolated DB
- Status: applied
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","nightly","contract","isolated","trizusagelog","contracts","authtest","packagelock","package","vendor"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"contract"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"}]}}

## 2026-07-27 18:59:49 — TRIZ_TRIGGER
- Task ID: 20260727-185812-0f08
- Branch: codex/20260727-185812-0f08-replacement-normalizatsii-starter-rule-share
- Title: Replacement нормализации starter rule share
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["replacement","нормализации","starter","share","coderules","starterruleadoptions"],"matches":[{"source":"plans/2026-03-10-1827-shared-task-view-filters.md","token":"share"},{"source":"plans/2026-03-10-1840-task-segments-shared-base.md","token":"share"},{"source":"plans/2026-03-11-1324-critical-path-visual-toggle.md","token":"share"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"share"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"share"}]}}

## 2026-07-27 19:00:56 — TRIZ_APPLIED
- Task ID: 20260727-185812-0f08
- Branch: codex/20260727-185812-0f08-replacement-normalizatsii-starter-rule-share
- Title: Replacement нормализации starter rule share
- Status: applied
- Reasons: historical_recurrence
- Summary: Противоречие между сохранением уже принятого exact patch и требованием штатного task-state provenance снято разделением по структуре и времени: исходный precommitted worktree сохранён как immutable parallel evidence, а идентичный non-empty tree применён в свежем managed task от того же parent. Git blob и tree equality сохраняют результат без расширения scope, canonical QA/finish восстанавливают publication evidence, четыре implementation_required правила остаются deferred.
- Details: {"applied_at":"2026-07-27 19:00:56"}

## 2026-07-27 22:39:38 — TRIZ_TRIGGER
- Task ID: 20260727-223501-41a0
- Branch: codex/20260727-223501-41a0-bagi
- Title: баги
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["reports","weeklyreportstest","weeklyreports"],"matches":[{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"reports"},{"source":"plans/2026-04-22-1511-timeline-budget.md","token":"reports"},{"source":"Docs/qa-implementation-log.md","token":"reports"}]}}

## 2026-07-27 22:43:00 — TRIZ_APPLIED
- Task ID: 20260727-223501-41a0
- Branch: codex/20260727-223501-41a0-bagi
- Title: Вернуть прежний формат weekly-отчёта
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены разделение по объекту и вынесение: управленческий markdown возвращён к прежнему формату, а SSOT provenance сохранён отдельно в диагностической UI-карточке и snapshot; canonical ledger и расчёты не откатывались.
- Details: {"contradiction":"business readability vs SSOT auditability","principles":["segmentation","extraction"],"guards":["weekly report unit regression","task-scoped browser oracle","qa:agent"]}

## 2026-07-27 22:48:30 — TRIZ_TRIGGER
- Task ID: 20260727-223010-6325
- Branch: codex/20260727-223010-6325-sistemnaya-realizatsiya-chetyreh-starter-contrac
- Title: Системная реализация четырех starter contracts GanttBB
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["системная","реализация","четырех","starter","contracts","ganttbb","coderules","projectcontext","qaplaybook","starterruleadoptions","package","deployagent","deployagenttest","timedoctorcompanioninstall","timedoctorcompanioninstalltest","worktreefinishcore","evalspecs","startercontractssystemicadoption","202607272230startercontractssystemicadoption","scopedhealthdelta","scopedhealthdeltatest","timedoctorcompanionactivation","timedoctorcompanionactivationtest","worktreereconcile","worktreereconciliationcontracts","worktreereconciliationcontractstest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-20-2214-plan-mode-only-governance.md","token":"реализация"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"}]}}

## 2026-07-27 22:48:41 — TRIZ_APPLIED
- Task ID: 20260727-223010-6325
- Branch: codex/20260727-223010-6325-sistemnaya-realizatsiya-chetyreh-starter-contrac
- Title: Системная реализация четырех starter contracts GanttBB
- Status: applied
- Reasons: historical_recurrence
- Summary: Применены принципы 1, 10 и 24: четыре риска разделены на независимые транзакции, exact manifest/baseline/proof фиксируются до mutation, а локальное evidence связывает подтверждение, SHA и read-back без скрытых изменений optional capability.
- Details: {"applied_at":"2026-07-27 22:48:41"}

## 2026-07-27 22:50:16 — TRIZ_APPLIED
- Task ID: 20260727-223501-41a0
- Branch: codex/20260727-223501-41a0-bagi
- Title: баги
- Status: applied
- Reasons: historical_recurrence
- Summary: Разделение по объекту: прежний бизнес-формат weekly markdown сохранён, а SSOT provenance остаётся в диагностической UI-карточке и snapshot; ActualWorkLedger и расчёты не откатывались.
- Details: {"applied_at":"2026-07-27 22:50:16"}

## 2026-07-27 22:51:27 — TRIZ_TRIGGER
- Task ID: 20260727-224955-b6d0
- Branch: codex/20260727-224955-b6d0-tochnye-evidence-fragments-starter-adoptions
- Title: Точные evidence fragments starter adoptions
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["точные","evidence","fragments","starter","adoptions","starterruleadoptions"],"matches":[{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"точные"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"точные"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"точные"},{"source":"plans/2026-05-13-1320-payment-reconciliation-td-summary.md","token":"точные"},{"source":"plans/2026-05-18-1206-planirovanie-perioda.md","token":"точные"}]}}

## 2026-07-27 22:53:59 — TRIZ_TRIGGER
- Task ID: 20260727-225257-a748
- Branch: codex/20260727-225257-a748-ispravit-preview-evidence-fragment
- Title: Исправить preview evidence fragment
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["исправить","preview","evidence","fragment","starterruleadoptions"],"matches":[{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"исправить"},{"source":"plans/2026-02-24-1522-task-conveyor-preview-local-main.md","token":"preview"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"preview"},{"source":"plans/2026-03-02-1213-scenario-epic-groups-transfer.md","token":"preview"},{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"preview"}]}}

## 2026-07-28 11:14:23 — TRIZ_TRIGGER
- Task ID: 20260728-110029-6c7b
- Branch: codex/20260728-110029-6c7b-importirovat-adaptive-subagent-workflow
- Title: Импортировать Adaptive Subagent Workflow
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["импортировать","adaptive","subagent","workflow","coderules","contexthygiene","qaplaybook","starterruleadoptions","starterruleregistry","agents","claude","codexmemory","readme","bugfixtemplate","template","plantemplatetest","evalspecs","adaptivesubagentworkflow","subagentworkflow","20260728adaptivesubagentworkflow"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"agents"},{"source":"plans/2026-02-19-1254-codex-first-rules.md","token":"workflow"},{"source":"plans/2026-02-19-1300-minimize-cursorrules.md","token":"agents"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"agents"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"agents"}]}}

## 2026-07-28 16:18:13 — TRIZ_TRIGGER
- Task ID: 20260728-123358-ebe1
- Branch: codex/20260728-123358-ebe1-ui-blocks
- Title: UI blocks
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["blocks","202607281311restoreuiwithoutssotbadges"],"matches":[{"source":"plans/2026-05-19-1217-optimalnaya-metodika-stsenariev.md","token":"blocks"},{"source":"Docs/qa-implementation-log.md","token":"blocks"}]}}

## 2026-07-28 16:37:03 — TRIZ_TRIGGER
- Task ID: 20260728-123358-ebe1
- Branch: codex/20260728-123358-ebe1-ui-blocks
- Title: UI blocks
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["blocks","trizusagelog","import","timedoctorimportplannertest","timedoctorimportplanner","timedoctortitlerulestest","timedoctortitlerules","prsmokespec","tsconfig","output","202607281311restoreuiwithoutssotbadges"],"matches":[{"source":"plans/2026-03-02-1234-td-import-merge-override.md","token":"import"},{"source":"plans/2026-03-15-1331-systemic-bugfix-import-core.md","token":"import"},{"source":"plans/2026-03-15-1620-td-import-manual-override-search.md","token":"import"},{"source":"plans/2026-03-23-1632-td-import-title-rules.md","token":"import"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"import"}]}}

## 2026-07-28 17:11:05 — TRIZ_TRIGGER
- Task ID: 20260728-161952-97a7
- Branch: codex/20260728-161952-97a7-slow
- Title: slow
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["trizusagelog","components","weeklyreportpanel","pageperformancetest","tsconfig","output","responsiveinput"],"matches":[{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"components"},{"source":"plans/2026-03-04-1732-busy-button-indicators.md","token":"components"},{"source":"plans/2026-04-22-1310-reporting-calendar-timeline-scale.md","token":"components"},{"source":"plans/2026-04-23-1032-import-vyplat-csv.md","token":"tsconfig"},{"source":"plans/2026-04-29-1159-scenario-budget-deadline-optimization.md","token":"tsconfig"}]}}

## 2026-07-28 17:24:00 — TRIZ_APPLIED
- Task ID: 20260728-161952-97a7
- Branch: codex/20260728-161952-97a7-slow
- Title: slow
- Status: applied
- Reasons: historical_recurrence
- Summary: Разделение во времени: shared responsive-input seam немедленно обновляет локальный черновик, объединяет тяжелые parent-state обновления после короткой паузы и немедленно сбрасывает последнее изменение на blur/pagehide; все controlled text и numeric editors покрыты без широкого рефакторинга монолитного экрана.
- Details: {"applied_at":"2026-07-28 17:24:00"}

## 2026-07-28 17:36:45 — TRIZ_APPLIED
- Task ID: 20260728-123358-ebe1
- Branch: codex/20260728-123358-ebe1-ui-blocks
- Title: UI blocks
- Status: applied
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Применено разделение presentation и SSOT: лишние UI-плашки и ошибочные описания удалены без отката расчетов и сохранения; Time Doctor naming вынесен в общий planner/title-rules seam; unit и browser guards закрывают оба пользовательских контура.
- Details: {"applied_at":"2026-07-28 17:36:45"}

## 2026-07-28 18:32:03 — TRIZ_TRIGGER
- Task ID: 20260728-180844-75a6
- Branch: codex/20260728-180844-75a6-double
- Title: double
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"historicalRecurrence":{"matched":true,"tokens":["double","202607281818epicduplication"],"matches":[{"source":"Docs/qa-implementation-log.md","token":"double"}]}}

## 2026-07-28 19:24:33 — TRIZ_TRIGGER
- Task ID: 20260728-180844-75a6
- Branch: codex/20260728-180844-75a6-double
- Title: double
- Status: required
- Reasons: cross_module_conflict
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["double","trizusagelog","helpers","prsmokespec","202607281818epicduplication","components","epiccreationdialog","gantt","epiccreationtest","epiccreation"],"matches":[{"source":"plans/2026-02-20-1541-gantt-heatmap-resource-groups.md","token":"gantt"},{"source":"plans/2026-02-20-1548-fs-same-day-dependency.md","token":"gantt"},{"source":"plans/2026-02-20-1550-precise-segments-inline.md","token":"gantt"},{"source":"plans/2026-02-20-1554-default-gantt-load-checkbox.md","token":"gantt"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"gantt"}]}}

## 2026-07-28 19:35:00 — TRIZ_APPLIED
- Task ID: 20260728-180844-75a6
- Branch: codex/20260728-180844-75a6-double
- Title: double
- Status: applied
- Reasons: historical_recurrence, cross_module_conflict
- Summary: Объединение + посредник: единый pure draft/materialize seam обслуживает template и duplicate, page.tsx остаётся UI-адаптером.
- Details: Противоречие «единый UX без третьего расходящегося clone-handler» разрешено общим валидируемым materializer и тонкими UI entry points.

## 2026-08-05 11:55:00 — TRIZ_APPLIED
- Task ID: 20260805-114112-53ac
- Branch: codex/20260805-114112-53ac-dos
- Title: DoS
- Status: applied
- Reasons: historical_recurrence
- Summary: Применено separation by condition: legacy consumer сохраняет callable facade, обе ветки используют patched modern implementation, а audit и compatibility guard закрывают recurrence class.
- Details: {"advisory":"GHSA-rgw5-rvv9-x895","from":"5.0.8","to":"5.0.9","verification":["clean npm ci","compat 2/2","qa:security","qa:nightly","qa:agent"]}

## 2026-08-05 11:55:00 — TRIZ_TRIGGER
- Task ID: 20260805-114112-53ac
- Branch: codex/20260805-114112-53ac-dos
- Title: DoS
- Status: required
- Reasons: historical_recurrence
- Summary: Новый brace-expansion advisory повторил класс nightly security drift и затронул две несовместимые dependency/API ветки.
- Details: {"advisory":"GHSA-rgw5-rvv9-x895","paths":["minimatch@3 compatibility adapter","typescript-estree/minimatch@9"],"baseline":{"high":16,"critical":0}}

## 2026-08-05 12:13:03 — TRIZ_TRIGGER
- Task ID: 20260805-114112-53ac
- Branch: codex/20260805-114112-53ac-dos
- Title: DoS
- Status: required
- Reasons: historical_recurrence
- Summary: Auto-trigger from qa chunk attempt #1
- Details: {"historicalRecurrence":{"matched":true,"tokens":["packagelock","package","vendor","braceexpansioncompat","braceexpansioncompattest"],"matches":[{"source":"plans/2026-02-19-1237-deterministic-feedback-loop.md","token":"package"},{"source":"plans/2026-02-19-1305-enterprise-agent-qa.md","token":"package"},{"source":"plans/2026-02-20-1209-architecture-refresh.md","token":"package"},{"source":"plans/2026-02-23-1044-segment-load-popup.md","token":"package"},{"source":"plans/2026-02-23-1507-change-ledger-multi-worktree.md","token":"package"}]}}

## 2026-08-05 15:31:23 — TRIZ_TRIGGER
- Task ID: 20260805-145551-514d
- Branch: codex/20260805-145551-514d-stavki
- Title: ставки
- Status: required
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Auto-trigger from task:qa:agent
- Details: {"crossModuleConflict":{"zones":["core","ui"],"zoneCount":2},"historicalRecurrence":{"matched":true,"tokens":["ставки","202608051517businessonlyversionconflicts","designreview","versionconflicts","versionconflictreviewtest","versionconflictreview"],"matches":[{"source":"plans/2026-02-24-1211-gantt-sticky-left-column.md","token":"ставки"},{"source":"plans/2026-02-25-1328-side-by-side-optimizer.md","token":"ставки"},{"source":"plans/2026-04-15-1142-task-bulk-duplicate.md","token":"ставки"},{"source":"plans/2026-04-22-1511-timeline-budget.md","token":"ставки"},{"source":"plans/2026-05-08-1325-scenario-what-if-optimizer.md","token":"ставки"}]}}

## 2026-08-05 17:09:36 — TRIZ_APPLIED
- Task ID: 20260805-145551-514d
- Branch: codex/20260805-145551-514d-stavki
- Title: ставки
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Разделены персональный view-контур и общий business-контур: user-scoped view preferences используют last-write-wins без business revision, а mixed, ambiguous и nested-task изменения остаются на строгом fail-safe optimistic-lock; cross-principal stale collapse IDs очищаются системно.
- Details: {"applied_at":"2026-08-05 17:09:36"}

## 2026-08-05 18:16:34 — TRIZ_APPLIED
- Task ID: 20260805-145551-514d
- Branch: codex/20260805-145551-514d-stavki
- Title: ставки
- Status: applied
- Reasons: cross_module_conflict, historical_recurrence
- Summary: Tracked exact disposable policy отделяет известный execution scratch от неизвестных local-only данных; единый inventory и immediate pre-removal read-back сохраняют автоматизм без потери fail-closed защиты.
- Details: {"applied_at":"2026-08-05 18:16:34"}

## Формат записи

- Timestamp
- Task ID
- Branch
- Event (`TRIZ_TRIGGER` / `TRIZ_APPLIED`)
- Status (`required` / `applied`)
- Reasons
- Summary
- Details
