Название задачи: Дублирование эпика и массовый выбор исполнителей при создании
Тип задачи: feature
Дата создания: 2026-07-28 18:18

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

## Коротко

- Добавить единый мастер создания эпика для двух входов: `Дублировать эпик…` из боковой панели и Alt+клик по линии вставки.
- Пользователь до создания задаёт новый номер урока и назначает исполнителей дочерним задачам в одном окне; при дублировании текущие назначения заранее сохранены как значения по умолчанию.

## Связь с charter проекта

- Функция поддерживает утверждённый прогресс пользователя «описать работы как группы, эпики, задачи и сегменты» и настроить ресурсы без ручного редактирования каждой строки.
- Изменение остаётся в границах GanttBB: использует существующие задачи, назначения, иерархию и project-level persistence; новая сущность, API-маршрут или SQLite-миграция не нужны.
- Сохраняется продуктовый инвариант: UI создаёт те же `tasksData + assignments`, которые уже сохраняются и повторно загружаются через действующий workspace contract.

## Цель

- Сократить создание следующего однотипного учебного эпика с серии ручных операций до одного управляемого действия.
- Исключить два текущих источника ошибок: дефолтные исполнители, которых затем приходится менять по каждой задаче, и рассинхрон номера урока между названием эпика и дочерних задач.

## Контекст

### Как работает сейчас

- Alt+клик по линии вставки уже открывает popup `Создать эпик` с выбором шаблона и полем `Номер`.
- Создание по Alt+клику и создание из каталога реализованы двумя отдельными обработчиками в `src/app/page.tsx`; оба назначают каждой дочерней задаче `defaultResource` по типу задачи.
- В боковой панели эпика виден агрегированный список сотрудников дочерних задач, но назначать их на весь создаваемый эпик и дублировать эпик нельзя.
- Существующий helper `duplicateLeafTaskForResources` копирует только одну leaf-задачу; для parent-задачи действует явный guard.

### Проблема

- Для следующего урока пользователь вручную воспроизводит структуру эпика или после Alt+создания открывает каждую задачу и исправляет назначенного по умолчанию исполнителя.
- Если клонирование реализовать третьим локальным обработчиком в `src/app/page.tsx`, три пути создания начнут расходиться по именованию, зависимостям, фактическим данным и назначениям.

### Где и кем используется результат

- Руководитель или операционный менеджер в `Гант -> Иерархия` при запуске следующего видеоурока/эпика той же структуры.
- Основной путь: открыть эпик -> `Дублировать эпик…` -> задать новый номер -> при необходимости переназначить сотрудников -> `Создать`.
- Дополнительный путь: Alt+клик по линии вставки -> выбрать тип эпика и номер -> проверить/изменить исполнителей всех будущих задач -> `Создать`.

## Job Story

Когда я запускаю следующий урок с уже знакомым набором работ, я хочу скопировать эпик или создать его из шаблона, сразу указать новый номер и исполнителей всех задач в одном окне, чтобы не пересобирать структуру и не исправлять каждую задачу вручную.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| [Скринкаст коллеги](https://drive.google.com/file/d/1KWODEIJROcujLc1A71TK8ecvLLz5yR72/view?usp=drive_link) | Drawer эпика, агрегированный список сотрудников, желаемая кнопка дублирования, сценарий переименования урока и задач | подтверждено: просмотрено видео и расшифровка 0:09–1:45 |
| Сообщение коллеги | Требование расширить Alt+клик массовым выбором исполнителей | подтверждено |
| `.memory-bank/product-charter.md` | Границы продукта, persistence и UI/API инварианты | подтверждено |
| `src/app/page.tsx` | Alt+клик, epic drawer, два текущих обработчика создания из шаблона | подтверждено |
| `src/lib/gantt/taskBulkDuplicate.ts` и тест | Существующий безопасный precedent копирования plan-полей с новыми id и сбросом факта | подтверждено |
| `src/lib/scenarios/scenarioEpicTransfer.ts` и тест | Предыдущий shared numbering seam для одинакового номера parent/child | подтверждено |
| `plans/2026-04-15-1142-task-bulk-duplicate.md` | UX и QA precedent для duplicate-dialog в task drawer | подтверждено |

## Допущения и неизвестные данные

- Рекомендуемая модель v1: один основной исполнитель на одну leaf-задачу. Блок `Сотрудники` у эпика остаётся read-only объединением исполнителей его потомков; назначение хранится на задачах, не на parent-эпике.
- При дублировании мастер по умолчанию сохраняет соответствие `исходный исполнитель -> тот же исполнитель`. Пользователь может одной заменой переназначить все задачи старого сотрудника новому, а затем при необходимости изменить отдельную строку.
- При создании из шаблона мастер показывает все будущие задачи и предзаполняет исполнителя действующим default по типу задачи; каждое значение можно изменить до создания.
- Дублированный эпик создаётся в той же группе сразу после исходного. Перенос в другую группу не входит в v1: после создания остаётся действующий механизм перемещения.
- Дублирование копирует плановую структуру и плановые поля, но не копирует факт выполнения: `status/progress/actualStart/actualFinish`, фактические часы, дневной факт и provenance сбрасываются.
- Внутренние зависимости клонированного поддерева перепривязываются к новым id; ссылки на внешних предшественников сохраняются, внешние successors проекта не изменяются.
- Подтверждено владельцем: используется модель `замена старого исполнителя новым + точечные overrides`; общий список без распределения не используется.
- Подтверждено владельцем: меняется только canonical leading lesson token; произвольные цифры в описательной части сохраняются.

## Ожидаемый результат

1. В `Действиях` боковой панели parent-эпика появляется `Дублировать эпик…`; существующие `Добавить подзадачу` и `Удалить эпик` сохраняются.
2. Открывается единый modal/wizard с новым номером урока, итоговым именем эпика, списком дочерних задач и их исполнителей.
3. Для duplicate-mode текущие назначения предзаполнены; замена исполнителя применяется ко всем соответствующим задачам внутри будущего эпика, но не меняет исходный эпик.
4. Для Alt-create-mode выбор типа и номера дополнен тем же экраном исполнителей; дефолты видны до создания, а не обнаруживаются постфактум.
5. После подтверждения создаются новые id parent/children/assignments, одинаковый новый lesson key в имени эпика и задач, сохранённый порядок и корректно перепривязанные внутренние зависимости.
6. После Save/Load созданный эпик, его задачи, назначения, даты и зависимости восстанавливаются без расхождения frontend/backend state.

## Критерии приёмки

- **AC-1.** В drawer эпика действие `Дублировать эпик…` открывает modal с предзаполненным новым lesson-number draft и текущим распределением исполнителей; исходный эпик остаётся неизменным до и после создания.
- **AC-2.** После ввода нового полного номера, например `4.1.5`, parent получает имя с `4.1.5`, а каждая распознанная дочерняя задача — тот же ведущий префикс; другие цифры в описательной части не меняются.
- **AC-3.** Все потомки получают новые id/parentId; внутренние predecessor-ссылки указывают только на новые копии, а внешние задачи проекта не переписываются.
- **AC-4.** Плановые поля сохраняются согласно clone contract, а факт и прогресс сброшены; assignments синхронны с `assignedResources`, без orphan или duplicate natural-key записей.
- **AC-5.** Alt+клик открывает тот же мастер в template-mode и позволяет до создания назначить исполнителя каждой будущей задаче; значения по умолчанию видны и могут быть заменены.
- **AC-6.** Пустой номер, отсутствующий шаблон, удалённый/неактивный сотрудник или исчезнувший исходный эпик дают понятную ошибку и не создают частичный snapshot.
- **AC-7.** Созданный эпик расположен сразу после исходного (duplicate) или в выбранной позиции (Alt), сохраняет стабильный порядок детей и переживает Save/Load.
- **AC-8.** Drawer/modal проходят browser oracle: корректные слои, клики, focus/Escape/close, отсутствие console/runtime errors и фактическое изменение состояния после `Создать`.

## Метрика успеха

- Типовой новый урок создаётся за один modal-flow без последующего открытия дочерних задач для исправления исполнителей.
- В автоматическом сценарии 100% созданных дочерних задач имеют ожидаемый новый lesson prefix и выбранного исполнителя; orphan assignments и ссылки на старые внутренние task ids равны нулю.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1, AC-2 | Focused unit + browser smoke duplicate-mode | Исходник не меняется; новый номер отражён в parent и child names | новый unit-test + `tests/e2e/pr-smoke.spec.ts` |
| AC-3, AC-4 | Pure-helper tests на id-map, dependencies, facts и assignments | Внутренние ссылки remapped, факт пуст, natural-key уникален | `src/lib/gantt/epicCreation.test.ts` |
| AC-5, AC-6 | Browser smoke Alt+click + negative cases | Исполнители задаются до create; invalid input ничего не пишет | `tests/e2e/pr-smoke.spec.ts` |
| AC-7 | Browser/API read-back Save/Load | Позиция, порядок и назначения совпадают после reload | isolated QA project state |
| AC-8 | Реальный task-scoped preview | Modal видим/кликабелен, Escape и overlay закрывают безопасно, console errors = 0 | URL и скриншоты в фактических результатах плана |

## Eval spec

**Применимо:** нет

- Если Eval не применим, причина: функция не меняет Plan mode, рекомендации ассистента, agent behavior или другой LLM-контракт; её поведение детерминированно проверяется unit/E2E/browser oracle.

## Echo-test

**Применимо:** нет

- Если не применим, причина: stack и канонический task/persistence flow уже известны; неизвестной root technology нет.

## Ограничения

- Не добавлять новый backend route, SQLite-таблицу или поле project snapshot без доказанной необходимости.
- Не хранить назначения на parent-эпике: он остаётся summary surface, сотрудники выводятся из потомков.
- Не копировать actual work, Time Doctor provenance, progress или completion state в новый урок.
- Не изменять исходный эпик, его assignments и внешние successor dependencies.
- Не делать массовую замену всех чисел в названиях; менять только распознанный canonical lesson token.
- Не расширять scope на batch-дублирование нескольких эпиков, перенос между проектами, новый multi-assignee scheduler или изменение каталога эпиков.
- Не сохранять кадры скринкаста с именами сотрудников в tracked-репозитории; visual evidence остаётся owner-only/local.

## Техническая часть

### Definition of Done

- [x] Оба входа (`Дублировать эпик…` и Alt+клик) используют один общий draft/materialize seam.
- [x] Имена parent/children, id-map, dependencies, plan/fact clone contract и assignments покрыты focused unit tests.
- [x] Existing leaf-duplicate, scenario numbering и drawer smoke не регрессировали.
- [x] После каждого логического batch пройдена релевантная deterministic check.
- [x] `npm run qa:agent` прошёл.
- [x] Task-scoped preview поднят; browser oracle и Save/Load read-back прошли на isolated QA data.
- [x] QA-данные очищены; исходный project/SQLite state не изменён.

Область:
- `ui`: epic drawer, unified epic creation modal, Alt+click entry.
- `core`: pure builder/clone helper для эпика, naming, id/dependency remap, assignment draft.
- `persistence`: только verification существующего project snapshot, без contract/schema change.

Вне scope:
- backend/API/SQLite migration;
- multi-project copy;
- несколько исполнителей на одну задачу как новая scheduling-модель;
- изменение scenario transfer behavior.

Класс дефекта / системный риск:
- Размножение независимых creation/clone paths в `src/app/page.tsx` и рассинхрон `tasksData` с `assignments`.

Инвариант:
- Любой новый эпик материализуется атомарно из валидированного draft; parent/children/assignments используют одну id-map и один lesson-number seam, а source snapshot не мутируется.

Общий seam / точка системного исправления:
- Новый небольшой pure module, рабочее имя `src/lib/gantt/epicCreation.ts`, который строит draft из template или source subtree и материализует итоговый `tasksNext + assignmentsNext`.
- `src/app/page.tsx` только открывает modal, хранит draft и применяет готовый результат.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по стоп-условию.

## Stop conditions

- [ ] Владелец выбрал общий employee pool вместо явного task-to-assignee mapping и требуется новое правило распределения по ролям.
- [ ] Невозможно однозначно определить policy для внешних predecessor dependencies.
- [ ] Обнаружено, что production snapshot содержит глубину иерархии, которую pure helper не может безопасно сохранить.
- [ ] Потребовалось менять API/DB schema или существующие пользовательские данные.
- [ ] Task-scoped preview/browser не запускается после штатного dependency recovery.
- [ ] QA упёрся в baseline/infra blocker вне scope.

UI browser oracle:
- UI impact: yes
- Пользовательский flow 1: открыть parent-эпик -> `Дублировать эпик…` -> заменить номер -> заменить одного исполнителя для всех его задач -> `Создать` -> открыть копию -> Save/Load -> повторно открыть.
- Пользовательский flow 2: Alt+клик по insert-line -> выбрать шаблон/номер -> изменить исполнителей в draft -> `Создать` -> открыть новый эпик.
- Ожидаемый видимый результат: один modal поверх drawer/Gantt, понятные defaults и preview имён; после create новый эпик находится в ожидаемой позиции и показывает выбранных сотрудников.
- Данные/state для проверки: isolated QA project с одним эпиком, минимум тремя child tasks, двумя внутренними dependencies и тремя разными исполнителями; одна задача без assignment; один inactive resource.
- Проверить слои/interaction: visibility, clickability, initial focus на номер, Tab-order, Escape, overlay-close без create, disabled Create при ошибке, отсутствие двойного submit, console/runtime errors, фактический Save/Load read-back.
- Browser evidence source: isolated Playwright + task-scoped preview browser.
- URL/base URL: зафиксировать после `npm run task:qa:agent`.
- Итог browser oracle: PASS.

Exception:
- Причина: не применимо.
- Риск: не применимо.
- План снятия долга: не применимо.

Шаги реализации:

- [x] Шаг 0. До кода подготовить owner-only visual checkpoint на реальном локальном интерфейсе: кадр 1 — существующий drawer и место `Дублировать эпик…`; кадр 2 — unified modal с номером и task-to-assignee mapping; кадр 3 — Alt+click template-mode. Пронумеровать добавления/сохранённые элементы и получить визуальное подтверждение владельца.
- [x] Шаг 1. Зафиксировать focused baseline: existing task bulk duplicate tests, scenario numbering tests и релевантный drawer smoke.
- [x] Шаг 2. Добавить pure helper и unit fixtures для template-mode/source-mode, canonical lesson naming, recursive id-map, dependency remap, reset facts, assignment remap и stable order.
- [x] Шаг 3. Перевести оба текущих template-create handler на общий helper без изменения текущего результата; прогнать targeted unit/typecheck.
- [x] Шаг 4. Добавить duplicate-mode в epic drawer и unified modal; duplicate defaults берутся из source, Alt defaults — из task type. Прогнать targeted tests и e2e grep.
- [x] Шаг 5. Выполнить Save/Load regression, `qa:agent`, task-scoped preview и browser oracle; исправлять следующий blocker до PASS.
- [x] Шаг 6. Записать фактические QA/visual results, проверить Codex applicability и оставить governance неизменным, если новый reusable rule не появился.

## Карта выполнения

- **Классификация:** `nontrivial`.
- **Triviality Gate:** FAIL по условиям 1, 2, 3, 4, 6 и 7: есть продуктовые решения, shared UI/core seam, owner-facing behavior, несколько источников, browser runtime и несколько уровней проверки. Условие 5 не создаёт достаточного выигрыша для делегирования из-за общего writer-seam.
- **Режим:** `sequential`.
- **Обоснование:** pure contract, UI integration и browser validation зависят друг от друга; `src/app/page.tsx` и общий helper должны иметь одного владельца.
- **Root owner:** Codex root — product decisions, contract, integration, QA claims.
- **Максимум одновременно активных subagents:** `0`.
- **Максимальная глубина:** `0`.
- **Ожидаемый эффект:** качество через непрерывный единый контекст и один writer для shared seam; coordination не окупается.
- **Ожидаемое влияние на total usage:** без обещания экономии; single/sequential исключает merge overhead.
- **Fallback:** если после фиксации pure contract появится независимая большая test-fixture работа, отдельно пересмотреть bounded read-only review; по умолчанию остаться sequential.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Pure epic draft/materialize contract и tests | root | owner visual/product decision | `src/lib/gantt/epicCreation*` | exact write scope | focused unit PASS | до UI integration |
| W2 | Unified modal + drawer/Alt entry | root | W1 | `src/app/page.tsx` | exact write scope | typecheck + e2e grep PASS | после каждого UI batch |
| W3 | Save/Load и browser oracle | root | W1, W2 | `tests/e2e/*`, isolated QA runtime | test write + sequential live verification | smoke, read-back, screenshots | финальный QA |

### Последовательные этапы одного владельца

- Сначала зафиксировать naming/assignment/dependency contract и visual checkpoint.
- Затем реализовать pure helper и перевести существующие template paths до добавления нового duplicate entry.
- После UI integration последовательно выполнить isolated live verification, общий QA и только затем conveyor finish по отдельной команде владельца.

## План для агента

- Контекст реализации: `src/app/page.tsx` — hotspot (`30562` строк; `242` изменения за год; `51` попадание в fix/bug history), поэтому не добавлять туда clone-алгоритм и повторную сборку Task объектов.
- Complexity scan: автоматический scanner дал нерелевантный шум по `.agents/.cursor` и backend; ручная проверка релевантного seam показала пользовательское O(children + assignments) действие, где performance-оптимизация не нужна. Цель extraction — contract/testability и предотвращение divergent behavior, не преждевременная оптимизация.
- Anti-duplication: сохранить один builder для двух template entries и duplicate entry; общие clone-date/segments/plan-field операции при необходимости вынести из `taskBulkDuplicate.ts` и переиспользовать, не копировать третий раз.
- Naming: принимать полный `lessonNumber`; менять только canonical ведущий lesson token, показывать computed preview до commit.
- Assignment model: строить draft `taskKey -> resourceId | null`; duplicate-mode дополнительно предоставляет bulk mapping `sourceResourceId -> targetResourceId | null`; materialize создаёт assignments ровно один раз.
- Atomicity: сначала полностью валидировать draft и построить новые snapshots, затем одним batch обновить `tasksData` и `assignments`; при любой ошибке не применять частичный результат.
- ID/dependency: сначала создать map всех source/template keys к new ids, затем отдельным проходом собрать tasks и переписать внутренние dependencies.
- Ordering: parent вставить между source и следующим root sibling через существующий fractional-order pattern; children сохранить в source/template order.
- Inactive resources: показывать текущее старое назначение как unavailable с требованием выбрать активную замену или `Без исполнителя`; не создавать assignment на inactive id.
- Rollout: frontend/core only; без backend/schema mutation.

## План QA

### Автоматические проверки

- [x] Baseline: `npm test -- --run src/lib/gantt/taskBulkDuplicate.test.ts src/lib/scenarios/scenarioEpicTransfer.test.ts`.
- [x] После pure helper: `npm test -- --run src/lib/gantt/epicCreation.test.ts src/lib/gantt/taskBulkDuplicate.test.ts src/lib/scenarios/scenarioEpicTransfer.test.ts`.
- [x] После UI batch: `npm run typecheck`.
- [x] Focused browser smoke: `npm run qa:smoke:pr -- --grep "epic duplication and Alt-create share assignment wizard"`.
- [x] Финальный deterministic gate: `npm run qa:agent`.
- [x] Task-scoped preview/checkpoint: `npm run task:qa:agent -- --preview-mode restart`.

Ручные проверки:

- [x] Визуально подтвердить три пронумерованных кадра до implementation.
- [x] Дублировать эпик с разными исполнителями; заменить одного исполнителя глобально и одну задачу точечно.
- [x] Создать эпик через Alt+клик и изменить назначение до create.
- [x] Отменить modal через кнопку, Escape и overlay; убедиться, что snapshot не изменился и drawer остаётся открыт.
- [x] Сохранить/перезагрузить isolated QA project и сверить новый эпик, задачи, порядок, зависимости и assignments.
- [x] UI browser oracle на isolated Playwright и task-scoped preview.

Смежные варианты для регрессии:

- [x] Source epic без child tasks.
- [x] Child без assignment и child с inactive assignee.
- [x] Два child с dependency chain и один внешний predecessor.
- [x] Эпик с arbitrary digits в описательной части имени.
- [x] Alt-create при отсутствии выбранного шаблона и при шаблоне без задач.
- [x] Двойной клик/повтор submit не создаёт две копии.
- [x] Existing leaf `Создать копии…` продолжает работать и остаётся скрытым для epic.

Ожидаемые результаты:

- [x] Все focused unit/e2e проверки PASS; existing duplicate/numbering tests не изменены ради прохождения.
- [x] `qa:agent` PASS; preview URL и backend health зафиксированы.
- [x] Browser oracle PASS; console/runtime errors = 0.
- [x] QA-managed данные очищены; working SQLite не использован и не изменён.

Проверка UX/Safety правил (soft):

- [x] Краткое объяснение перед созданием плана зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные не раскрыты; source video не сохранён в tracked files.
- [x] Формат выдачи: surgical diffs; изменения ограничены общим helper, modal, UI adapter и QA fixtures.
- [x] Удаление пользовательских данных/функционала не выполнялось.

## Риски и откат

- Риски:
  - Неверная замена lesson token может испортить произвольные цифры в названиях.
  - Ошибка id-map может оставить dependency на source child или создать цикл.
  - Несогласованный batch `tasksData/assignments` может создать orphan assignments или неверный epic resource rollup.
  - Копирование фактических полей исказит прогресс и отчёты нового урока.
  - Дополнительный modal поверх drawer может сломать Escape/overlay/focus layers.
  - Широкий diff в `src/app/page.tsx` повышает регрессионный риск.
- Шаги отката:
  - Откатить pure helper/tests и точечную UI integration единым task revert; API/DB rollback не нужен.
  - Поскольку source epic не мутируется, пользовательские данные, созданные до отката, остаются обычными tasks и могут быть удалены только явным пользовательским действием.
  - QA fixtures создаются в isolated runner и очищаются его штатным cleanup.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: владелец (`a`)
Подтверждено в: 2026-07-28 18:43 MSK

Лог выполнения:
- [x] Начато: 2026-07-28 18:43 MSK
- [x] Завершено: 2026-07-28 19:50 MSK

## Фактические результаты

### Автоматические проверки

- `npm test -- --run src/lib/gantt/epicCreation.test.ts src/lib/gantt/taskBulkDuplicate.test.ts src/lib/scenarios/scenarioEpicTransfer.test.ts`: PASS, 3 файла / 22 теста.
- `npm run typecheck`: PASS после pure-helper, UI и финального test batch.
- `npm run qa:smoke:pr -- --grep "epic duplication and Alt-create share assignment wizard"`: PASS, 1 browser test; duplicate, bulk/override assignment, double-submit, Alt-create, focus, button/Escape/overlay close и Save/Load read-back.
- `npm run qa:agent`: PASS — lint, typecheck, 152 test files PASS + 1 skipped, 922 tests PASS + 2 skipped, production build PASS.
- `npm run task:qa:agent -- --preview-mode restart`: PASS — тот же deterministic gate, полный smoke 21 PASS / 5 skipped, task-scoped preview подготовлен.
- `git diff --check`: PASS после удаления доказанного preview-specific `tsconfig.json` drift и лишнего EOF whitespace в TRIZ log.

Ручные проверки:
- Проверка: approved owner-only visual checkpoint.
  - Факт: PASS; кадры 1–3 подтверждены владельцем ответом `a` до изменения source.
- UI browser oracle:
  - Flow: см. раздел `UI browser oracle`.
  - Targeted isolated URL: `http://127.0.0.1:51597` в последнем focused run; runner очистил временную БД после PASS.
  - Task-scoped preview: `http://localhost:3251/gant`.
  - Backend health: `http://localhost:4251/api/health`, read-back `{"ok":true}`.
  - Ожидалось: PASS.
  - Факт: PASS; source epic сохранён, clone создан ровно один раз сразу после source, assignment mapping применён, Alt-entry использовал тот же modal, сохранение вернуло clone и удалило более поздний несохранённый template epic.
  - Console/runtime errors: 0.
  - Cleanup QA-сущностей: PASS, isolated runner завершился штатно; рабочая SQLite не использовалась.

Дополнительные найденные и исправленные блокеры:
- Delayed `ResponsiveInput` мог поздним callback откатить уже выбранного исполнителя; modal использует обычные controlled inputs без stale-draft overwrite.
- Двойной синхронный click успевал пройти после немедленного сброса submit-ref; guard остаётся активным до закрытия modal.
- Named Save увеличивал business revision без read-back и вызывал следующий autosave `409`; Save передаёт точный snapshot и затем синхронизирует revision metadata.
- Overlay `mousedown` закрывал также underlying drawer; propagation остановлен на modal layer.
- Adversarial/edge/acceptance review выявили stale snapshot, неверную вставку перед первой группой, неоднозначный multi-assignment, неполный lesson-number и внутреннюю root dependency; все findings классифицированы как `patch`, кроме подтверждённого `intent_gap` автоподстановки AC-1, и закрыты общим helper с regression tests.
- Stale guard сравнивает структуру, имена, порядок, зависимости и назначения, а производные плановые поля берёт из актуального state; это отличает реальную пользовательскую правку от штатного пересчёта parent-эпика.

Codex applicability check:
- [x] Новое mandatory governance-правило не появилось; обновление `AGENTS.md`/`.memory-bank/*` не требуется.
- [x] Изменение не добавляет правило только в `.cursorrules`.
- Итог: applicability PASS; изменено только продуктовое поведение и его deterministic/browser guards.

Изменённые файлы:
- `src/lib/gantt/epicCreation.ts`
- `src/lib/gantt/epicCreation.test.ts`
- `src/app/_components/EpicCreationDialog.tsx`
- `src/app/page.tsx`
- `tests/e2e/helpers.ts`
- `tests/e2e/pr-smoke.spec.ts`
- `Docs/triz-usage-log.md`
- `plans/2026-07-28-1818-epic-duplication.md`
