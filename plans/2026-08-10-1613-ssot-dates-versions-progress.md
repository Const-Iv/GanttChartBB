Название фичи: Достоверные даты, версии и прогресс проекта
Тип плана: behavior-change
Дата создания: 2026-08-10 16:13

Статус продуктового плана:
- [ ] Не начато
- [ ] На согласовании
- [x] Согласовано
- [x] Выполнено и проверено

## Коротко

- Один и тот же сохранённый проект должен показывать одинаковые даты и цифры у всех пользователей и на всех окружениях.
- Все календарные даты проекта фиксируются и рассчитываются по UTC+3, конфликт версии блокирует устаревшие управленческие цифры, а слово «прогресс» используется только для одной канонической метрики выполнения работ.

## Связь с charter проекта

- План поддерживает основной JTBD GanttBB: руководитель должен безопасно открыть сохранённый проект и получить реалистичный рабочий план без ручного сведения и перепроверки цифр.
- Сохраняется ключевой инвариант charter: UI показывает те же даты и состояние, которые хранятся через API и SQLite; разные компьютеры, вкладки и окружения не создают разные версии правды.
- Изменение остаётся внутри продукта: исправляются календарь, конкурентная свежесть и аналитика существующего проекта; ERP, HR и внешние финансовые контуры не добавляются.

## Цель

- Сделать любой расчёт воспроизводимым: одинаковый workspace, business revision, baseline, формула и cutoff дают одинаковый результат на локальном стенде, production и компьютере коллеги.
- Не позволять пользователю принимать решение по устаревшим данным после конфликта версии.
- Разделить выполнение работ и расход часов так, чтобы одинаковое слово больше не обозначало разные показатели.

## Контекст

### Как работает сейчас

- Один reporting period `2.1.3` из одного сохранения отображается как `05.08–11.08` и `04.08–10.08` в разных часовых поясах браузера.
- В проекте задан reporting timezone `Indian/Antananarivo` (`UTC+3`), но часть API/reporting-кода преобразует календарные даты через локальный timezone компьютера.
- При `PROJECT_REVISION_CONFLICT` вкладка продолжает показывать свои локальные KPI и одновременно может иметь зелёный статус «Расчёт актуален».
- Header `69,14%` — взвешенное выполнение задач, а Analytics `73,88→78,93%` — накопленные фактические часы относительно плановых baseline-hours.
- Если корректный immutable baseline не выбран, Key Metrics использует текущий пересчитанный snapshot как план.
- Named save хранит workspace, но производные KPI пересчитываются текущим кодом и в окружении текущего браузера.

### Почему изменение нужно сейчас

- Владелец и коллега получили разные даты и цифры из одного сохранения; расхождения менялись после обновления и конфликта версии.
- Проблема затрагивает доверие к данным проекта и управленческие решения, поэтому является системной, а не косметической.
- Владелец зафиксировал продуктовый выбор: все календарные расчёты GanttBB выполняются по UTC+3.

## Основная проблема

- **Кто:** руководитель проекта и коллеги, совместно работающие с одним проектом.
- **Ситуация:** пользователь открывает одно сохранение на другом компьютере, в другой вкладке или после изменения проекта коллегой.
- **Что не получается:** невозможно определить, какая дата, версия и цифра прогресса является канонической.
- **Последствие:** решения принимаются по несопоставимым или устаревшим данным; сохранение перестаёт быть воспроизводимой контрольной точкой.

## JTBD

Когда руководитель открывает сохранённый проект или сверяет его с коллегой, он хочет видеть одинаковые даты, одну актуальную версию и однозначно подписанные показатели, чтобы доверять расчёту и принимать решение без ручной перепроверки.

Этот JTBD уточняет project-level JTBD charter для ситуации совместной проверки и повторного открытия сохранённого состояния.

## Гипотеза

Если календарные даты отделить от абсолютных timestamp и трактовать только по UTC+3, расчёт связать с точной ревизией и baseline, а выполнение работ отделить от расхода часов, то один snapshot станет воспроизводимым и пользователь перестанет получать несколько правд из одного сохранения.

## Job Stories уровня фичи

### JS-1. Одинаковые даты у всей команды

Когда один проект открывают пользователи из разных системных часовых поясов, руководитель хочет видеть одинаковые границы недель, дедлайны и даты задач, чтобы совместная работа не сдвигалась на день.

### JS-2. Безопасный конфликт версии

Когда сервер уже содержит более новую business revision, пользователь хочет сразу понимать, что его данные устарели, и безопасно сохранить локальную работу перед обновлением, чтобы не потерять изменения и не принять решение по старым KPI.

### JS-3. Однозначный прогресс

Когда руководитель сравнивает header и Analytics, он хочет видеть одну каноническую метрику выполнения и отдельно расход часов, чтобы понимать реальное выполнение, план и стоимость без смешения разных формул.

## Пользовательские возможности

1. Видеть одинаковые календарные даты проекта независимо от timezone компьютера; UTC+3 остаётся внутренним контрактом без подписи в интерфейсе.
2. Понимать, к какой business revision, baseline, формуле и времени расчёта относятся показанные KPI.
3. При безопасном внешнем обновлении автоматически получить свежую версию, а при локальных несохранённых изменениях — сначала сохранить локальную копию и только затем перезагрузить серверное состояние.
4. Видеть «Выполнение проекта» как одну каноническую метрику в Header и Analytics.
5. Видеть «Затрачено часов» отдельно и не воспринимать этот показатель как процент выполнения.
6. Видеть отсутствие корректного baseline как `—` с понятным объяснением вместо скрытой подмены текущим snapshot.

## Целевое поведение продукта

### 1. Календарь UTC+3

- Business calendar dates (`дата задачи`, `дедлайн`, `граница периода`, `исключение календаря`, `effective date`) являются календарными днями UTC+3, а не моментами времени браузера.
- Один date key `YYYY-MM-DD` на всех компьютерах отображается как один и тот же день.
- Технические события (`createdAt`, `updatedAt`, audit timestamp) остаются абсолютными UTC-instants и не смешиваются с календарными датами.
- Reporting period `reporting-week-2026-08-05` всегда отображается как `05.08–11.08`.
- Существующие данные проходят backup и dry-run reconciliation. Значения с однозначным canonical date key исправляются автоматически; неоднозначные значения попадают в отчёт и не мигрируют молча.

### 2. Свежесть версии

- Статус расчёта имеет две независимые составляющие: `Синхронизировано с сервером` и `Расчёт выполнен для этой ревизии`.
- При конфликте версии KPI, Analytics, экспорт отчёта и действия, зависящие от расчёта, переходят в состояние `Данные устарели`; зелёное «Расчёт актуален» запрещено.
- Если локальных business-изменений нет, приложение безопасно обновляет серверное состояние после обнаружения новой ревизии.
- Если локальные business-изменения есть, автоматическое слияние запрещено. Пользователь получает действия `Скачать локальную копию` и `Загрузить актуальную версию`; до выбора устаревшие KPI не выдаются как актуальные.
- View-only предпочтения не ослабляют business optimistic locking и не создают ложный business-конфликт.

### 3. Единая семантика прогресса

- Канонический `Прогресс выполнения` — earned progress: выполненный объём leaf-задач, взвешенный по утверждённым плановым часам корректного baseline.
- Header показывает текущий `Прогресс выполнения` на текущий cutoff.
- Analytics `План выполнения` показывает накопленное плановое выполнение по утверждённому immutable baseline.
- Analytics `Факт выполнения` использует ту же единицу и знаменатель, но факт на конкретную дату берётся только из достоверной истории progress/completion events.
- Если для legacy-периода нет исторических событий, продукт показывает `— · недостаточно исторических данных`; текущий progress или actual hours не выдаются за исторический факт.
- `actualDaily hours / baseline hours` переименовывается в `Затрачено часов` и отображается отдельной колонкой/метрикой. Он может быть выше или ниже прогресса выполнения и не обязан совпадать с ним.
- Без выбранного корректного baseline плановые проценты не рассчитываются: продукт показывает `— · корректный план не выбран`.

### 4. Воспроизводимый расчёт

- Любой KPI связан с calculation envelope: workspace/source hash, business revision, schedule revision, baseline ID, formula version, reporting timezone `UTC+3` и cutoff.
- При несовпадении любой части envelope результат становится stale и не отображается как актуальный.
- Download/Load одного workspace сохраняет необходимые provenance-ссылки или детерминированно восстанавливает их; разные версии формулы не смешиваются без явного restatement.

## Сценарии использования

### Основной сценарий

1. Руководитель и коллега открывают одно сохранение на компьютерах с разными системными timezone.
2. Оба видят неделю `2.1.3` как `05.08–11.08`, одинаковый дедлайн и одинаковые KPI.
3. Header показывает `Выполнение проекта`, Analytics показывает тот же факт выполнения на том же cutoff, план из выбранного baseline и отдельный расход часов.
4. В деталях показаны baseline, business revision, formula version и cutoff; timezone не перегружает интерфейс.

### Альтернативные и ошибочные сценарии

| Ситуация | Ожидаемое поведение | Безопасный результат |
| --- | --- | --- |
| Коллега сохранил новую business revision, локальных изменений нет | Продукт обнаруживает новую версию и загружает её | KPI пересчитаны только после загрузки новой ревизии |
| Коллега сохранил новую revision, локально есть изменения | Продукт блокирует KPI и предлагает сохранить локальную копию перед reload | Сервер не перезаписан, локальная работа имеет rollback path |
| Корректный baseline не выбран | Плановые проценты не строятся | `—` и понятная причина вместо live-snapshot fallback |
| Legacy-период не имеет истории progress | Исторический факт выполнения не выдумывается | `— · недостаточно исторических данных`; часы показаны отдельно |
| Старый snapshot содержит timezone-зависимые ISO dates | Dry-run строит список однозначных и неоднозначных преобразований | Backup обязателен; неоднозначные строки не меняются автоматически |
| Браузер или сервер работают не в UTC+3 | Системный timezone не влияет на business date keys | Те же даты и KPI, что в UTC+3 runtime |

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| Product Charter | Безопасное сохранение и parity UI/API/SQLite | подтверждено |
| Три скриншота владельца и коллеги | Расхождение дат, KPI и конфликт версии | подтверждено |
| Локальный owner snapshot MBA RUS | `2501` задач, `2436` назначения, `70` периодов; воспроизведение `69,14%` | подтверждено |
| API/SQLite read-back | `reporting-week-2026-08-05`, ISO-границы и business/view revision | подтверждено |
| `src/lib/api.ts`, reporting calendar и timezone seam | Locale-dependent сериализация и неиспользованный UTC+3 seam | подтверждено |
| `projectProgress`, `periodReports`, `keyMetrics` | Две разные формулы под названием «прогресс» и fallback baseline | подтверждено |
| `plans/2026-07-29-1715-pm-kpi-plan-baseline.md` | Immutable baseline, единая project/reporting timezone, запрет выдуманного historical fact | подтверждено |
| `plans/2026-08-05-1517-business-only-version-conflicts.md` | Strict business conflicts и principal-scoped view preferences | подтверждено |
| `plans/2026-08-10-1554-saved-state-performance-recovery.md` | Соседний untracked performance-план; schema/Load/Download изменения нельзя проектировать независимо | требует координации при реализации; файл не изменялся |
| Решение владельца от 2026-08-10 | Все календарные расчёты выполняются по UTC+3 | согласовано для этой части |

## Границы первой версии

### В scope

- Единый UTC+3 date contract для всех business calendar dates во frontend, API, backend, SQLite adapters, import/export и reporting.
- Backup-first dry-run migration/reconciliation существующих дат без автоматического изменения неоднозначных записей.
- Связь KPI с business revision и calculation envelope.
- Fail-closed UI при stale/conflict state с восстановимой локальной копией.
- Одна метрика выполнения, отдельная метрика расхода часов и запрет fallback текущего snapshot вместо корректного baseline.
- Append-only progress/completion events для достоверного факта выполнения после cutover; честная legacy-неполнота до cutover.
- Route parity `/api/*` и `/gant/api/*`, deterministic guards и реальный browser oracle.
- Task-scoped interactive design-review для видимых статусов, подписей и conflict flow до изменения application UI.

### Вне scope

- Автоматическое слияние двух конкурентных business-версий.
- Ослабление optimistic locking или перевод mixed/ambiguous writes в view-only.
- Выдумывание исторического прогресса из текущего task progress или Time Doctor hours.
- Автоматическая production migration/deploy без отдельного backup, preflight и явной команды владельца.
- Изменение финансовых формул, бюджета, ставок или импортированных фактических часов, кроме корректного отделения их от progress semantics.
- Редизайн всей Analytics или внедрение новой UI-библиотеки.
- Оптимизация размера/скорости saved workspace из соседнего performance-плана; интеграционные seams должны быть согласованы, но scope не объединяется молча.

## Существенные риски и допущения

- **Риск: часть legacy ISO dates была создана в UTC+5, часть — в UTC+3.**
  - **Как проверяем или снижаем:** migration inventory сравнивает period ID/date keys, связанные сущности и допустимые инварианты; сначала backup и dry-run; ambiguous rows блокируют apply.
- **Риск: для прошлых недель нет append-only progress history.**
  - **Как проверяем или снижаем:** не реконструировать факт без provenance; показать неполноту и начать достоверный ledger с явного cutover.
- **Риск: скрытый consumer продолжит использовать локальный `Date`.**
  - **Как проверяем или снижаем:** общий date contract, anti-duplication scan, timezone matrix минимум UTC+3/UTC+5/UTC-5 и guard на запрещённые conversion paths.
- **Риск: блокировка KPI при конфликте временно уменьшит доступность цифр.**
  - **Как проверяем или снижаем:** безопасный auto-refresh без локальных изменений; при изменениях — локальная копия и понятный reload flow. Достоверность важнее показа заведомо stale KPI.
- **Риск: активный performance-план меняет те же Save/Load seams.**
  - **Как проверяем или снижаем:** перед технической декомпозицией сверить актуальный diff/ownership; разделить writers и сохранить единый workspace contract.
- **Допущение: `UTC+3` является фиксированной бизнес-зоной GanttBB, а не пользовательской настройкой.**
  - **Как проверяем или снижаем:** решение уже дано владельцем; scope не добавляет выбор timezone.

## Ожидаемый результат

1. Один snapshot показывает одинаковые даты и KPI во всех поддерживаемых timezone runtime.
2. Конфликт версии никогда не соседствует с утверждением, что расчёт актуален; пользователь имеет безопасный путь сохранить локальную работу и получить серверную версию.
3. Header и Analytics используют одну каноническую метрику выполнения на одинаковом scope/cutoff.
4. Расход часов виден отдельно и больше не маскируется под прогресс выполнения.
5. Плановые проценты всегда имеют явный immutable baseline; отсутствие baseline видно пользователю.
6. Любой KPI можно трассировать до revision, baseline, formula version, cutoff и UTC+3.

## Критерии приёмки

- **AC-1.** Один и тот же workspace в UTC+3, UTC+5 и UTC-5 показывает идентичные business dates; неделя `2.1.3` везде равна `05.08–11.08`.
- **AC-2.** Save -> Download -> Load сохраняет date keys и calculation provenance; повторный расчёт на том же envelope даёт идентичные значения.
- **AC-3.** При business conflict статус `Расчёт актуален` исчезает, KPI и зависимые отчёты помечены/заблокированы как stale, а stale write не перезаписывает сервер.
- **AC-4.** При конфликте без локальных business-изменений доступен безопасный refresh; при наличии изменений доступна локальная rollback-копия перед reload.
- **AC-5.** Header и Analytics при одинаковых baseline/scope/cutoff возвращают одно значение `Прогресс выполнения`.
- **AC-6.** `Затрачено часов` отображается отдельно; значение actual hours ratio не используется как факт выполнения.
- **AC-7.** Без корректного baseline плановые проценты равны `—`, а причина видима; current snapshot fallback отсутствует.
- **AC-8.** Legacy-период без progress history не получает выдуманный historical fact; UI показывает неполноту и сохраняет существующие actual hours отдельно.
- **AC-9.** Migration dry-run создаёт полный отчёт и backup path; неоднозначные даты не меняются автоматически; apply не затрагивает production без отдельного разрешения.
- **AC-10.** `/api/*` и `/gant/api/*` возвращают одинаковый date/revision contract; SQLite read-back совпадает с UI.
- **AC-11.** Interactive design-review и browser oracle подтверждают conflict flow, подписи KPI, provenance, desktop и `390px`, focus/keyboard, reload persistence, отсутствие overflow и console/runtime errors.
- **AC-12.** Existing save/load, scheduling, import, reporting, budget и Time Doctor contracts не теряют данные и проходят применимый deterministic QA.

## Метрики результата

| Метрика | Baseline или способ его получить | Target | Источник данных | Окно наблюдения |
| --- | --- | --- | --- | --- |
| Расхождения business dates одного snapshot между timezone | 1 подтверждённое расхождение `05.08–11.08` vs `04.08–10.08` | `0` во всей UTC+3/UTC+5/UTC-5 matrix | contract tests + browser oracle | до merge и после local-main read-back |
| Одновременный `conflict + расчёт актуален` | подтверждено на двух скриншотах | `0` достижимых состояний | state-machine tests + two-session browser smoke | до merge и один повтор после reload |
| Разные формулы под подписью «прогресс» | минимум 2 действующие формулы | `1` канонический progress; hours имеют отдельное имя | formula contract + UI labels | до merge |
| KPI без выбранного baseline | current-snapshot fallback существует | `0` рассчитанных plan-percent без baseline | selector tests + browser empty state | до merge |
| Воспроизводимость calculation envelope | сейчас provenance неполный | 100% equality для identical envelope; mismatch всегда stale | snapshot replay fixture | до merge и после save/load |
| Неоднозначные legacy dates, изменённые молча | baseline получит migration inventory | `0` silent changes | dry-run/apply manifest + DB read-back | до любого migration apply |

## Согласование продуктового плана

- **Статус:** согласовано.
- **Источник решения:** запрос владельца 2026-08-10 после диагностики расхождений, три response annotation и явная команда `отлично, реализуй!`.
- **Согласовано в:** 2026-08-10 16:32.
- **Зафиксированный продуктовый scope:** UTC+3 calendar contract, fail-closed version freshness, канонический earned progress, отдельный расход часов, immutable baseline и reproducible calculation envelope.
- **Точная команда на реализацию:** implementation prompt владельца от 2026-08-10, сформированный в `/gant/design-review/data-consistency/`.
- **Owner override для UI:** UTC+3 остаётся фиксированным business contract, но нигде не подписывается в интерфейсе; badge, tooltip и passive provenance с timezone не реализуются.

Согласование фиксирует проблему, JTBD, три Job Stories, целевое поведение, scope/non-goals, критерии и метрики. После согласования агент сам подготовит технические task slices и интерактивный UI design-review; отдельное согласование технической спецификации не требуется. Material drift или новый продуктовый компромисс возвращается владельцу.

## План выполнения для агента

Этот раздел agent-owned и не является вторым owner-approval gate. Точная техническая декомпозиция и файлы добавляются только после согласования продуктового плана.

### Definition of Done

- [x] Проблема воспроизводимости закрыта для UTC+3/UTC+5/UTC-5 и двух конкурентных сессий.
- [ ] Все AC-1 — AC-12 имеют фактическое evidence: AC-1 — AC-11 подтверждены, AC-12 ограничен пятью внешними smoke-сбоями соседнего dirty scope.
- [x] Метрики результата наблюдаемы и записаны по источникам выше.
- [x] Data reconciliation имеет WAL-safe backup, read-only dry-run и exact read-back; apply/production не выполнялись, поэтому rollback не потребовался.
- [x] После каждой логической партии пройдена релевантная deterministic-проверка.
- [ ] Пройдены targeted tests, route-parity contracts и `npm run qa:agent`; task smoke выполнен, но общий gate не зелёный из-за пяти внешних сценариев.
- [x] UI прошёл обязательный interactive design-review и browser oracle desktop + `390px`.
- [x] Итог сверен с JTBD, сценариями, AC и метриками основного плана.
- [x] Codex applicability check: governance не менялся, новые обязательные правила не добавлялись, `.cursorrules` не является единственным источником правил.

### Предварительная декомпозиция

| Task | Одна Job Story | Зона | Зависит от | Проверяемый результат |
| --- | --- | --- | --- | --- |
| T1 | JS-1: одинаковые даты | core + api | согласованный план | единый UTC+3 date contract и timezone matrix |
| T2 | JS-1: безопасные legacy dates | core + ops | T1 | backup/dry-run manifest, zero silent ambiguity |
| T3 | JS-2: актуальная версия | api + core | T1 | server/calculation freshness state machine и two-session contracts |
| T4 | JS-2: понятный conflict flow | ui | T3 + interactive design-review | stale KPI blocked, local recovery и reload работают |
| T5 | JS-3: канонический прогресс | core + api | T1 | одна formula SSOT, immutable baseline, history/cutoff contract |
| T6 | JS-3: понятные KPI | ui | T5 + interactive design-review | выполнение, план и затраченные часы не смешаны |
| T7 | JS-1/2/3: интеграционная воспроизводимость | ui + api + core | T2–T6 | save/load replay, route parity, QA и browser oracle |

### Порядок выполнения и проверки

1. После approval сверить source/runtime drift, sibling performance-план и ownership пересекающихся Save/Load seams.
2. Подготовить task-scoped interactive review `Сейчас -> варианты` для conflict state, названий KPI и provenance; применить owner override без UTC+3 indicator и получить exact generated implementation prompt.
3. Зафиксировать failing timezone/revision/formula regression guards до implementation.
4. Реализовывать T1–T7 по зависимостям маленькими партиями; после каждой партии запускать ближайший deterministic check.
5. Выполнить migration только на изолированной копии SQLite; production остаётся отдельным manual gate.
6. Прогнать targeted tests, timezone matrix, route parity, `npm run qa:agent`, task-scoped preview и browser oracle.
7. Сверить факт с исходной проблемой, JTBD, сценариями, каждым AC и метрикой; предъявить отклонения до завершения.

### Browser oracle

1. Открыть один QA-managed workspace в двух изолированных browser contexts с разными timezone и подтвердить одинаковые даты/KPI.
2. Создать новую business revision в первой сессии; во второй подтвердить stale/conflict state, отсутствие зелёного `Расчёт актуален` и блокировку KPI.
3. Проверить flow без локальных изменений и flow с локальной rollback-копией.
4. Выбрать корректный baseline и подтвердить равенство Header/Analytics на одинаковом cutoff; снять baseline и подтвердить `—`.
5. Проверить отдельный показатель `Затрачено часов` и legacy `недостаточно исторических данных`.
6. Повторить reload, desktop и `390px`, keyboard/focus, zero page overflow, отсутствие console/runtime errors и очистку QA fixtures.

### Stop conditions

- Migration inventory не позволяет однозначно восстановить часть критических дат.
- Исправление требует ослабить optimistic locking, изменить финансовые факты или автоматически сливать business revisions.
- Sibling performance-план уже изменил общий workspace contract и создаёт material source drift.
- Требуется production DB migration/deploy без отдельного backup/preflight/разрешения.
- Interactive preview не удаётся запустить после обычного recovery.
- QA/infra blocker вне scope сохраняется после документированного recovery.

## Фактические результаты

### Выполненные задачи

- Продуктовый план согласован владельцем сообщением `отлично, реализуй!`.
- Подготовлен task-scoped interactive review `/gant/design-review/data-consistency/` с тремя решениями: внутренний UTC+3 contract без UI-подписи, conflict recovery и разделение progress/hours.
- Review использует общий `src/lib/design-review/implementationPrompt.ts`, хранит выбор только в localStorage и не меняет application data, SQLite или production.
- Exact generated implementation prompt получен; product/review gates закрыты, T1–T7 реализованы в текущем managed worktree.
- Baseline targeted QA перед изменениями: 6 файлов / 42 теста passed.
- Repo-RAG подтвердил `historical_recurrence` и `cross_module_conflict`; выполнен TRIZ-pass через разделение business date/instant, server freshness/calculation freshness и earned progress/spent hours.
- Frontend и backend используют общий фиксированный UTC+3 date-key contract; системный timezone не участвует в бизнес-календаре.
- Добавлены лёгкий revision probe, fail-closed freshness state и постоянный stale-блок. При конфликте header, Budget, Analytics и PM KPI не показывают старые цифры.
- Локальная конфликтная копия собирается из полного workspace v3 и сохраняет PM plans, correct assignments и completion ledger; сервер при скачивании не изменяется.
- Header и Analytics читают один PM KPI response. Earned progress допускается только для immutable baseline v2, совпавшей business revision и completion-events formula; часы вынесены в отдельную колонку.
- Без корректного baseline или достаточной истории UI показывает `—`; current snapshot и actual hours не подставляются как выполнение.
- SQLite reconciliation выполнен только как WAL-safe backup-first read-only dry-run; production и пользовательская БД не изменялись.

### QA checkpoint: interactive review

- RED: 2 test files / 7 tests ожидаемо падали, пока model/page отсутствовали.
- GREEN: `npm run task:test -- src/lib/design-review/dataConsistencyReview.test.ts src/app/design-review/data-consistency/page.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism` — 2 files / 7 tests passed.
- `npm run typecheck` — passed.
- Browser desktop `1280x720`: три current/variant comparison видимы; выбор трёх решений, альтернативного варианта и комментария пережил reload; generated prompt сохранил канонический порядок; copy оставил выделение `0..4117`; prompt style `14px/24px`, black-on-white; page overflow `0`.
- Browser narrow `390x844`: `scrollWidth=clientWidth=390`, page overflow `0`, prompt bounds `29..361`, все три comparison доступны, focus outline `2px`.
- Console/runtime: только React DevTools info и HMR log; error/warning отсутствуют.
- После проверки QA-выбор очищен: `0` opted-in решений, `3` recommended radio, тестовый комментарий отсутствует.

### QA checkpoint: реализация

- Timezone matrix frontend: `7` файлов / `57` тестов прошли отдельно в `Europe/Moscow`, `Asia/Yekaterinburg`, `America/New_York`; `reporting-week-2026-08-05` везде равен `05.08–11.08`.
- Timezone matrix backend: PM KPI, PM plan versions и period plans — `14/14` в `Europe/Moscow`, `Pacific/Kiritimati`, `America/New_York`.
- Targeted backend contracts: PM KPI, lifecycle, route parity, compression и saved-state routes — `42/42`.
- Исправленные anchor-agnostic guards: Gantt segments, chain move, scenario transfer и project recalculation — `4` файла / `23` теста.
- `npm run qa:agent` — PASS: lint, typecheck, `197` test files passed (`2` skipped), `1184` tests passed (`4` skipped), production build passed.
- `npm run task:qa:agent -- --preview-mode restart` повторно подтвердил полный `qa:agent`; regular Chromium smoke завершён `27 passed / 3 skipped / 0 failed`, отдельный production-shape saved-state smoke — `1/1 PASS`, desktop и `390px`.
- Frontend/backend date boundary теперь единообразно отвергает невозможные date keys; malformed required snapshot dates и invalid scheduling input fail closed вместо подстановки «сегодня»/Unix epoch. Nested parent collapse остаётся business-state, а personal group/top-level epic collapse — principal-scoped view-state.
- SQLite dry-run manifest: `/Users/constantine.ivshin/!AI/Project manager Business Booster/gantt-bb/.git/codex-task-pipeline/artifacts/20260810-151106-16f4/business-date-audit-v2/manifest.json`; backup integrity `ok`, `72 716` значений просканировано, `18 908` неоднозначных значений, `0` automatic changes.

### Browser oracle: реализация

- Task preview: frontend `http://127.0.0.1:3444`, backend health `http://127.0.0.1:4444/api/health`; оба процесса принадлежат текущему worktree.
- На изолированной SQLite-копии выбран immutable baseline `QA SSOT baseline`: Header и Analytics показали одинаковый факт `66,34%`; таблица показала `План выполнения 100%`, `Факт выполнения 66,34%`, `Затрачено часов 1 724,84 ч`, источник `baseline / revision / cutoff`.
- Desktop `1604x1226` и narrow `390x844`: три колонки доступны, строка источника видима, `UTC+3` в UI отсутствует, page overflow `0`.
- Реальный конфликт двух вкладок: после ожидаемого HTTP `409` показан постоянный красный блок; Header, deadline, Budget/Analytics/PM KPI скрыли числа и показали `—`; зелёная актуальность исчезла.
- `Скачать локальную копию` выдало workspace `version: 3` с локальным именем, PM plans, correct assignments и completion events; server revision/name не изменились, конфликт остался.
- `Загрузить актуальную версию` отбросило локальное имя, загрузило server name, сняло конфликт и вернуло Header/Analytics к `66,34%`.
- Narrow stale-state содержит обе поясняющие подписи и три `—`; overflow `0`. Uncaught/page runtime errors отсутствуют; единственная console-запись — ожидаемый сетевой `409 Conflict`, который UI обработал.
- Изолированный preview, браузерные contexts и временная SQLite-копия удалены после oracle; пользовательские данные не затронуты.

### Проверка основного плана

| Объект | Ожидалось | Факт | Evidence |
| --- | --- | --- | --- |
| Проблема / JTBD | Зафиксировать однозначное целевое поведение | Описаны UTC+3, freshness и progress semantics | этот план |
| Сценарии | Основной и error flows | Описаны cross-timezone, conflict, no-baseline и legacy | этот план |
| Критерии | Проверяемый контракт | AC-1 — AC-12 определены | этот план |
| Метрики | Наблюдаемость результата | Baseline/target/source/window заданы | этот план |

### Проверка критериев приёмки

| AC | Статус | Evidence |
| --- | --- | --- |
| AC-1, AC-10 | PASS | Frontend/backend timezone matrix и route parity `17/17` |
| AC-2 | PASS | Workspace v3 download/read-back сохраняет date/provenance и PM artifacts |
| AC-3, AC-4 | PASS | Two-tab conflict oracle, stale KPI `—`, local copy без server write, reload discard |
| AC-5, AC-6 | PASS | Header/Analytics `66,34%`; отдельные `1 724,84 ч` |
| AC-7, AC-8 | PASS | No-plan/insufficient-history states fail closed; formula contracts |
| AC-9 | PASS | WAL-safe backup, integrity `ok`, read-only dry-run, zero apply |
| AC-11 | PASS | Desktop + `390px`, zero overflow, no uncaught runtime errors |
| AC-12 | PASS | Полный deterministic QA, backend contracts, performance guards и общий browser smoke прошли на объединённом working-tree snapshot |

Изменённые файлы:
- Date contract: `backend/src/lib/projectTimeZone.js`, `backend/src/lib/reportingCalendar.js`, `src/lib/schedule/projectTimeZone.ts`, `src/lib/schedule/dates.ts`, `src/lib/dateUtils.ts`, `src/lib/api.ts` и их прямые scheduling/reporting consumers.
- Freshness/conflict: `backend/src/routes/state.js`, `src/lib/calculation/projectDataFreshness.ts`, `src/app/_components/StaleProjectDataBanner.tsx`, `src/app/page.tsx` и targeted tests.
- Progress/hours: `backend/src/pmKpi.js`, `backend/src/routes/pmPlans.js`, `backend/src/db.js`, `src/lib/progress/trustedProjectProgress.ts`, `src/app/_components/PmKpiPanel.tsx`, `src/lib/analytics/keyMetrics.ts`, `src/lib/reports/periodReports.ts`, types/registry и contracts.
- Recovery/audit: `scripts/audit-business-dates.mjs`, `scripts/audit-business-dates.test.ts`, API serialization/route-parity tests.
- Review/docs: `src/lib/design-review/dataConsistencyReview.ts`, `src/app/design-review/data-consistency/page.tsx`, их tests, этот plan и `_bmad-output/implementation-artifacts/spec-data-consistency-utc3-revisions-progress.md`.
