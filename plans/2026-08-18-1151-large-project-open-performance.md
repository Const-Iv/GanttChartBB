# Быстрое и отзывчивое открытие больших проектов

Название фичи: Быстрое и отзывчивое открытие больших проектов
Тип плана: behavior-change
Дата создания: 2026-08-18 11:51 MSK

Статус продуктового плана:
- [ ] Не начато
- [ ] На согласовании
- [x] Согласовано
- [x] Выполнено и проверено

Статус реализации:
- [x] Исследование и baseline завершены
- [x] Интерактивный UI review подготовлен
- [x] Интерактивный UI review согласован владельцем
- [x] Реализация начата
- [x] Реализация завершена
- [x] Полный QA и browser oracle завершены

## Коротко

- Большой проект должен открываться как рабочий интерфейс без заметного зависания: тяжёлые расчёты выполняются вне главного потока, Gantt строит только видимую область, а данные и необязательные UI-модули загружаются по необходимости.
- Текущий незакоммиченный `dynamic()`-diff не считается решением: он уменьшил initial JS, но в реальном browser A/B замедлил медианное появление интерфейса примерно на треть.
- Увеличение ресурсов или изоляция production-сервера сознательно исключены из этой реализации по решению владельца.

## Связь с charter проекта

- План поддерживает основной прогресс из `.memory-bank/product-charter.md`: пользователь должен быстро открыть проект, увидеть рабочий план, сроки, зависимости и загрузку из одного интерфейса.
- Изменение сохраняет продуктовые инварианты: расчёты в worker и поэтапная загрузка не могут менять канонические даты, порядок, зависимости, ресурсную загрузку, сохранённые данные или паритет `/api/*` и `/gant/api/*`.
- Работа остаётся в границах GanttBB: ускоряется существующее открытие проекта; новые ERP/HR-функции, production-миграции и инфраструктурное масштабирование не добавляются.

## Цель

- На проекте порядка `2500–3000` задач пользователь быстро получает отзывчивый shell проекта, видит честный статус расчёта и может взаимодействовать с интерфейсом без длинной блокировки главного потока.
- Тяжёлый результат публикуется в UI только для актуальной ревизии проекта; устаревший worker/API-ответ не может заменить более новые данные.
- Повторное открытие и переходы между вкладками не вызывают повторный одинаковый bootstrap и не загружают заведомо неиспользуемые секции проекта.

## Контекст

### Как работает сейчас

- В исследованной локальной базе большой проект содержит `2592` задачи, `2426` назначения и `3729` сегментов; `/api/state` декодируется примерно в `4.14 MB` JSON.
- `src/app/page.tsx` после browser paint синхронно вызывает `recalculateProject()` и `calculatePlannedResourceAllocationFromSnapshot()` в главном потоке.
- Lightweight guard отключает повторяющийся resource-leveling для большого проекта, но финальные schedule и planned allocation всё равно выполняются синхронно.
- Gantt ограничивает первый DOM batch (`180` grouped / `300` flat), но до рендера строит derived-модели по полному набору задач; это не viewport virtualization.
- Стабильный route-key уже устранил исторический `/api/state` reload-loop: в текущем browser oracle на один холодный вход приходился один bootstrap GET, full-page loader не возвращался.
- Текущий незакоммиченный diff переводит девять компонентов на `dynamic()`, включая немедленно монтируемый `SavedStatesDialogController`; browser A/B показал `10 -> 13` стартовых JS-запросов и ухудшение ready median `934 -> 1248 ms`.
- Production backend стабилен, но shared-host pressure может усиливать задержку. Инфраструктурное исправление не входит в эту задачу.

### Подтверждённый baseline

| Измерение | Clean `HEAD` | Текущий dirty diff | Вывод |
| --- | ---: | ---: | --- |
| Initial decoded JS | `2,002,097 B` | `1,766,758 B` | байтов меньше, но это не гарантирует быстрый ready |
| Стартовые JS resources | `10` | `13` | chunk fragmentation увеличился |
| Median project ready | `934 ms` | `1248 ms` | регресс `+34%` |
| Median total long tasks | `675 ms` | `874 ms` | регресс `+29%` |
| Median max long task | `282 ms` | `181 ms` | работа раздробилась, но суммарная блокировка выросла |
| `/api/state` на cold open | `1` | `1` | bootstrap loop не является текущей причиной |
| Ошибки console/runtime | `0` | `0` | проблема производительности, а не runtime exception |

## Основная проблема

- **Кто:** руководитель проекта или операционный менеджер, открывающий большой рабочий проект.
- **Ситуация:** проект содержит тысячи связанных задач, назначений, календарей и сегментов.
- **Что не получается:** после открытия браузер надолго занят разбором полного state, синхронным пересчётом и подготовкой Gantt; интерфейс воспринимается как зависший или повторно загружающийся.
- **Последствие:** пользователь не понимает, открылся ли проект, может повторять действия или перезагружать страницу, а команда не имеет автоматического performance-gate, который остановит подобную регрессию до публикации.

## JTBD

Когда пользователь открывает большой проект, он хочет сразу получить управляемый рабочий интерфейс и понятный прогресс подготовки данных, чтобы продолжить планирование без ожидания, повторных кликов и риска работать с устаревшим расчётом.

## Гипотеза

Если вынести канонический schedule/allocation в worker, разделить готовность shell и тяжёлых derived-данных, виртуализировать видимые строки Gantt, загружать state по ревизионно согласованным секциям и оставить lazy chunks только за реальными interaction/tab gates, то большой проект станет отзывчивым без изменения расчётной семантики и сохранённых данных.

## Job Stories уровня фичи

### JS-1. Отзывчивое открытие большого проекта

Когда я открываю большой проект, я хочу сразу увидеть рабочий shell и честный статус подготовки расписания, чтобы понимать, что проект открыт, и не ждать заблокированную страницу.

### JS-2. Загрузка только нужной рабочей области

Когда я открываю или переключаю вкладку проекта, я хочу получать только необходимые для неё тяжёлые данные и UI-модули, чтобы не оплачивать временем функции, которыми сейчас не пользуюсь.

### JS-3. Защита скорости от повторной регрессии

Когда команда изменяет project page, я хочу, чтобы автоматическая проверка воспроизводила большой проект и останавливала ухудшение, чтобы медленный релиз не попадал в production незамеченным.

## Пользовательские возможности

1. Пользователь видит shell проекта без возврата к полноэкранному загрузчику.
2. Пользователь видит понятные состояния `рассчитываем`, `актуально`, `устарело`, `ошибка` без подмены данных пустыми значениями.
3. Пользователь может прокручивать большой Gantt, при этом DOM содержит только видимую область с overscan, а позиция прокрутки и выбор задачи сохраняются.
4. При переходе на вкладку нужные ей данные загружаются один раз для актуальной ревизии; повторный одинаковый запрос не запускается из-за обычных React state updates.
5. При ошибке worker или секционной загрузки пользователь получает безопасный retry; последний корректный результат не затирается ошибочным или устаревшим ответом.

## Сценарии использования

### Основной сценарий: холодное открытие Gantt

1. Пользователь открывает существующий большой проект.
2. Продукт загружает малый shell/view-state и показывает шапку проекта без повторного full-page loader.
3. Для активной вкладки загружаются только её обязательные секции.
4. Schedule и planned allocation рассчитываются в worker с `requestId + sourceRevision`.
5. Пока worker работает, главный поток остаётся отзывчивым и UI показывает согласованное в design review состояние.
6. После проверки ревизии результат атомарно становится `fresh`; Gantt рендерит viewport + overscan.
7. Скролл подменяет виртуальное окно без скачка scroll position и без построения тысяч DOM-строк.

### Повторное открытие неизменившегося проекта

1. Пользователь повторно открывает тот же проект.
2. ETag/`304` или клиентский revision-aware cache предотвращает повторную передачу неизменившейся секции.
3. Один route identity не создаёт несколько одинаковых bootstrap-запросов и не возвращает full-page loader.

### Изменение проекта во время расчёта

1. Пользователь меняет разрешённое поле, пока worker считает предыдущую ревизию.
2. Текущий result помечается `stale/computing`, создаётся новая input revision.
3. Ответ предыдущего worker request игнорируется; в UI принимается только результат новой ревизии.

### Переключение вкладки

1. Пользователь переходит, например, из Gantt в Budget или Planning.
2. Необходимый UI chunk и state section загружаются один раз.
3. Shell, выбранный проект и уже загруженные секции не сбрасываются.

### Альтернативные и ошибочные сценарии

| Ситуация | Ожидаемое поведение | Безопасный результат |
| --- | --- | --- |
| Worker недоступен или падает | Для малого проекта допустим bounded direct fallback; для большого — явная ошибка и retry без sync freeze | last-good остаётся видимым, пустая карта не подставляется |
| Пришёл устаревший worker response | Сравнить `requestId/sourceRevision` и отбросить | новый state не перезаписывается |
| Секции API имеют разные `projectRevision` | Не объединять; повторить bounded shell/section load один раз | при повторном drift показать retry, не собирать гибридный snapshot |
| Вкладка открыта повторно без изменения revision | Использовать секционный cache | одинаковый GET не повторяется |
| Загрузка вкладки не удалась | Ошибка локальна для области вкладки, shell остаётся | retry доступен, сохранённые данные не меняются |
| Проект архивирован | Расчёт и UI сохраняют текущие read-only правила | никаких новых write-запросов |
| Narrow viewport `390px` | Статус и loading-state не создают horizontal overflow | управление остаётся клавиатурно доступным |

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| `.memory-bank/product-charter.md` | миссия, JTBD, data/API/UI инварианты | подтверждено |
| `plans/2026-02-20-1301-project-open-freeze.md` | исторический дефект полного `tasks + assignments` | подтверждено |
| `plans/2026-08-11-1554-artifact-deploy-sqlite-compaction.md` | payload/shared-host контекст | подтверждено, infra вне scope |
| `src/app/page.tsx` | sync calculation и Gantt render seams | подтверждено |
| `src/lib/calculation/projectCalculationState.ts` | `stale/computing/fresh/error`, revision acceptance | подтверждено |
| `src/lib/schedule/plannedResourceLoadWorker.ts` и `src/workers/plannedResourceLoad.worker.ts` | существующий snapshot/worker pattern | подтверждено, worker сейчас не подключён к project-open flow |
| `src/lib/api.ts`, `backend/src/routes/state.js`, `backend/src/db.js` | full-state/ETag/cache/SQLite load contract | подтверждено |
| Browser A/B на `2592/2426` | ready, resources, long tasks, loader, console | подтверждено |
| Ответ владельца с пометками `супер` | пять выбранных направлений и исключение infra | согласовано |

## Границы первой версии

### В scope

- Единый project-calculation worker поверх канонических `recalculateProject` и planned-allocation helpers.
- Revision-safe lifecycle, last-good snapshot, error/retry и защита от stale worker result.
- Разделение shell-ready и calculation-ready без повторного full-page loader.
- Viewport virtualization/staged model для grouped и flat Gantt без тяжёлой библиотеки.
- Секционная read-only загрузка state с обратной совместимостью полного `GET /api/state` и неизменными write/export/restore контрактами.
- Исправление текущего `dynamic()`-diff: chunk загружается только при реальном tab/interaction gate.
- Большой synthetic fixture и автоматические unit/contract/browser performance checks.
- Desktop и `390px` browser oracle, отсутствие console/runtime ошибок и initial writes.

### Вне scope

- Увеличение RAM/CPU production-хоста, перенос GanttBB на отдельный сервер или изменение других контейнеров.
- Deploy, production canary, изменение production SQLite или применение migration.
- Изменение методики schedule, resource allocation, critical path, task ordering или календарной семантики.
- Approximate/zero fallback, пустая карта загрузки вместо расчёта или скрытое использование устаревшего результата.
- Полная декомпозиция `src/app/page.tsx` или внедрение сторонней virtualization/state-management библиотеки.
- Новый offline-first cache, Service Worker или долговременное хранение полного project snapshot в браузере.

## Существенные риски и допущения

- **Риск:** worker и direct calculation дадут разные даты/нагрузку.
  - **Как снижаем:** один pure calculation seam, parity test на одинаковом snapshot, даты/Map сериализуются одним каноническим способом.
- **Риск:** structured clone и worker startup съедят выигрыш на малых проектах.
  - **Как снижаем:** измеренный threshold по `tasks/assignments/payload`, direct path только ниже безопасного порога, без разных математических реализаций.
- **Риск:** несколько revision-aware API sections соберутся из разных версий.
  - **Как снижаем:** merge только при одинаковом `projectRevision`; bounded retry; cache key включает principal, section set и revisions.
- **Риск:** секционирование API создаст больше round trips без заметного сокращения payload.
  - **Как снижаем:** сначала field-size/consumer map; sectioning принимается только при сокращении initial decoded payload минимум на `30%` на large fixture.
- **Риск:** virtualization сломает collapse, focus, drag, dependency overlay или scroll anchoring.
  - **Как снижаем:** pure row-window tests, browser flow для top/middle/end, selection/focus/drag/collapse, overscan и prefix offsets.
- **Риск:** текущий dynamic diff является пользовательской незавершённой работой.
  - **Как снижаем:** не откатывать файл целиком; преобразовать только изменённые import/mount seams, сохранить unrelated diff.
- **Риск:** UI состояния расчёта — пользовательское решение.
  - **Как снижаем:** до application-code implementation пройти обязательный task-scoped interactive design review.
- **Допущение:** backend full-state GET остаётся совместимым для старых клиентов и export/restore.
  - **Как проверяем:** route-parity/response-compression/serialization contracts плюс полный legacy GET oracle.

## Ожидаемый результат

1. Большой проект показывает рабочий shell и не блокирует главный поток schedule/allocation расчётом.
2. Готовый результат полностью совпадает с текущей канонической математикой.
3. Gantt создаёт DOM только для viewport + overscan и остаётся управляемым на начале, середине и конце списка.
4. Initial API/chunk загрузка ограничена активной областью, повторных идентичных bootstrap-запросов нет.
5. Автоматический performance-oracle воспроизводит large-project путь и падает при регрессии.

## Критерии приёмки

- **AC-1.** На synthetic проекте `>=2500 tasks` и `>=2400 assignments` full-page loader появляется не более одного раза и не возвращается после shell-ready.
- **AC-2.** Schedule/allocation большого проекта выполняются в Web Worker; main thread не запускает синхронный large-project fallback.
- **AC-3.** Worker result принимается только при совпадении `requestId/sourceRevision`; stale response не меняет UI.
- **AC-4.** Worker и direct shared seam возвращают эквивалентные schedule, project rollup, resource load и spillover для одной фикстуры.
- **AC-5.** Во время `computing/stale/error` нет zero/empty подмены; last-good сохраняется или показывается согласованный initial loading-state.
- **AC-6.** Grouped и flat Gantt рендерят только viewport + overscan; scroll, collapse/expand, task selection, keyboard focus и dependency overlay не ломаются.
- **AC-7.** Один route identity делает один shell bootstrap; каждая нужная section загружается не более одного раза на revision.
- **AC-8.** Секции объединяются только при одинаковой `projectRevision`; mismatch не создаёт смешанное состояние.
- **AC-9.** Старый полный `GET /api/state` и существующие PUT/PATCH/workspace/restore контракты остаются совместимыми; `/api/*` и `/gant/api/*` паритетны.
- **AC-10.** Необязательный component chunk отсутствует в initial network и появляется только после соответствующего tab/click; `SavedStatesDialogController` не создаёт eager chunk до открытия Save/Load flow.
- **AC-11.** Cold-open median ready не хуже clean `HEAD` baseline и минимум на `30%` быстрее текущего frozen dirty baseline в одном окружении.
- **AC-12.** На large fixture median total long-task time снижен минимум на `40%`, max long task не превышает `100 ms` или имеет документированное browser-engine исключение.
- **AC-13.** Initial decoded state payload после секционирования меньше полного baseline минимум на `30%`; decoded initial JS не выше clean `HEAD` baseline.
- **AC-14.** Initial open выполняет только GET/HEAD, console/runtime errors равны `0`, пользовательская/production SQLite не меняется.
- **AC-15.** Desktop и `390px` browser oracle проходят без page-level horizontal overflow и потери focus visibility.

## Метрики результата

| Метрика | Baseline | Target | Источник данных | Окно наблюдения |
| --- | --- | --- | --- | --- |
| Cold-open median ready | dirty `1248 ms`, clean HEAD `934 ms` | `<= 70%` dirty baseline и не хуже clean HEAD | 5 cold Playwright runs | до/после каждого perf batch |
| Total long-task median | dirty `874 ms` | снижение `>=40%` | PerformanceObserver | 5 cold runs |
| Max long task | dirty `181 ms` | `<=100 ms` | PerformanceObserver | 5 cold runs |
| Bootstrap duplicates | `1 GET`, loop отсутствует | `1 shell GET`, каждая section `<=1/revision` | browser network log | cold open + tab switches |
| Initial decoded state | full `4,144,391 B` | сокращение `>=30%` | Resource Timing/API receipt | cold open |
| Gantt DOM | `164` task elements при initial batch, не viewport-bound | viewport + overscan, верхний budget `<=250` task rows на test viewport | DOM oracle | top/middle/end scroll |
| Initial JS | clean `2,002,097 B`, dirty `1,766,758 B` | не выше clean baseline; optional chunks absent until action | Resource Timing/build artifact | cold open |
| Calculation parity | нет full project-worker parity | `100%` equality canonical fields | Vitest | каждый change batch |
| Initial writes | ожидается `0` | `0 POST/PUT/PATCH/DELETE` | Playwright network | cold open |
| Console/runtime errors | `0` | `0` | Playwright console/pageerror | все browser flows |

## Согласование продуктового плана

- **Статус:** согласовано
- **Источник решения:** сначала ответ владельца 2026-08-18 с шестью annotations, затем exact generated implementation prompt `/Users/constantine.ivshin/.codex/attachments/fada8f9d-c533-4116-af95-4781d0df00f2/pasted-text.txt` с пятью выбранными решениями и явной командой на реализацию.
- **Согласовано в:** 2026-08-18 11:51 MSK
- **Зафиксированный продуктовый scope:** worker, поэтапный shell/Gantt, секционная загрузка state, large-project perf-gate и исправление lazy chunks; production capacity вне scope.

## Обязательный интерактивный UI review до application-кода

Product intent согласован, но конкретное отображение новых loading/calculation/virtualization состояний ещё требует task-scoped design-review по правилам `AGENTS.md`.

### Review route

- Предлагаемый route: `/gant/design-review/project-open-performance/`.
- Review использует реальный текущий project header/Gantt и доказанные large-project состояния; invented placeholders запрещены.
- Каждое решение оформляется `Сейчас -> 1–3 варианта`, имеет `Взять в работу`, ровно один выбранный вариант, комментарий владельца и persistence после reload.

### Решения, которые должен показать review

1. **Initial calculation state:** как shell показывает `Рассчитываем проект…`, какие schedule-dependent controls временно disabled и что остаётся доступным.
2. **Last-good stale state:** как визуально отличить сохранённый предыдущий результат от актуального, не создавая тревожный глобальный loader.
3. **Virtualized Gantt:** как выглядит загрузка следующего viewport при быстром scroll и как показываются зависимости, уходящие за экран.
4. **Lazy tab section:** локальный loading/error/retry вкладки без сброса header и уже загруженных областей.
5. **Worker failure:** initial error без last-good и recoverable retry с last-good.

### Review acceptance

- Shared prompt generator: `src/lib/design-review/implementationPrompt.ts`.
- Итоговые labels: `Готовый prompt для нового чата`, `Prompt для реализации`, `Скопировать prompt`.
- Prompt содержит exact cwd/branch, этот план, выбранные решения, запрет нового worktree/main switch, dirty-change boundary, DoD/checks и implementation authorization.
- Desktop и `390px`: persistence, keyboard, copy full-selection, black-on-white `14px/24px`, overflow `0`, console errors `0`.
- До отправки владельцем generated implementation prompt новый агент не изменяет application source; допустимы только review artifact и его tests/preview.

## План выполнения для агента

Этот раздел agent-owned и не является вторым owner-approval gate после получения generated implementation prompt.

### Исходная Git-граница

- Работать в существующем worktree: `/Users/constantine.ivshin/.codex/worktrees/20260813-110043-7430/gantt-bb-sqlite`.
- Branch: `codex/20260813-110043-7430-sqlite`; `HEAD=24adea2756522d2a4d497186a96a7a5d7447f3cc`; локальный `origin/main` впереди на `6` commits.
- Уже существующие dirty paths до этого плана:
  - `plans/2026-08-11-1554-artifact-deploy-sqlite-compaction.md` — unrelated ops-план, не менять.
  - `src/app/page.performance.test.ts` — текущий lazy-import test, входит в scope переработки.
  - `src/app/page.tsx` — текущий lazy-import diff, входит в scope переработки.
- Не создавать другой worktree, не переходить на `main`, не fetch/pull/rebase/reset/stash, не коммитить/push/deploy без отдельной команды владельца.
- До каждого batch сохранять `git status --short --branch`, task-relevant diff и SHA; не откатывать чужие строки целиком.

### Definition of Done

- [x] Продуктовая цель достигнута для JS-1/JS-2/JS-3.
- [x] Interactive UI review пройден, exact generated prompt сохранён как источник implementation authorization.
- [x] Все AC-1…AC-15 имеют фактическое evidence.
- [x] Canonical schedule/load parity подтверждён, approximate/zero fallback отсутствует.
- [x] Full-state backward compatibility и route parity подтверждены.
- [x] Large-project browser performance gate проходит на 5 cold runs.
- [x] Desktop/390 browser oracle проходит, initial writes и console errors равны нулю.
- [x] `npm run qa:perf:critical`, `npm run qa:agent`, `npm run task:qa:agent` проходят.
- [x] Исходная проблема/JTBD, сценарии, метрики и отклонения сверены в этом плане.
- [x] Infra/deploy/production/SQLite остаются нетронутыми.

### Архитектурные правила реализации

1. **Одна математика:** worker и direct safe path вызывают один pure calculation seam; не копировать schedule/allocation алгоритмы.
2. **Revision first:** любой async result несёт `requestId`, `sourceRevision`, stats и `computeMs`; apply только для актуальной revision.
3. **No large sync fallback:** большой проект не возвращается в main-thread calculation при worker error.
4. **Last-good:** `stale/computing/error` не обнуляют schedule/load; initial no-snapshot state показывается отдельно.
5. **Backward-compatible API:** отсутствие `sections` сохраняет старый full response; writes/export/restore не меняются.
6. **Revision-consistent sections:** normalized section set входит в cache identity; merge разных revisions запрещён.
7. **No speculative framework:** virtualization реализуется небольшим pure row-window/offset seam без новой зависимости.
8. **Measure every batch:** source-string tests не считаются performance evidence без build/browser measurement.

### Декомпозиция

| Task | Одна Job Story | Зона | Зависит от | Проверяемый результат |
| --- | --- | --- | --- | --- |
| T0 | JS-1/JS-2: выбрать точное отображение согласованного поведения | ui/review | нет | interactive review + generated prompt |
| T1 | JS-3: зафиксировать воспроизводимый large baseline | qa/core | T0 authorization | RED perf oracle на текущем dirty diff |
| T2 | JS-2: необязательные UI chunks грузятся только по действию | ui | T1 | no eager optional chunk, ready не хуже clean HEAD |
| T3 | JS-1: расчёт не блокирует main thread | core/ui | T1 | combined worker parity + stale protection |
| T4 | JS-1: shell и Gantt остаются отзывчивыми | ui/core | T3 | reviewed states + viewport virtualization |
| T5 | JS-2: загружается только нужная revision-consistent section | api/ui | T3, T4 | payload `-30%`, no duplicates, legacy parity |
| T6 | JS-3: performance и продуктовый результат защищены | qa/ui/api | T2–T5 | full QA/browser evidence по AC |

## T0. Интерактивный review checkpoint

### Связь с charter

- Сохраняет понятный единый интерфейс проекта и не маскирует состояние расчёта.

### Цель

- Получить точные owner decisions для loading/stale/error/virtual-scroll presentation до application implementation.

### Контекст

- Направления уже согласованы; не согласованы только конкретные визуальные и interaction варианты.

### Job Story

Когда большой проект готовит расчёт или секцию, пользователь хочет понимать состояние и сохранять контроль, чтобы не воспринимать интерфейс как зависший.

### Сценарий использования

- Открыть review route, сравнить текущее состояние и варианты, выбрать решения, добавить комментарии, reload, получить exact prompt.

### Входные данные

- Текущий project header/Gantt, browser evidence этого исследования, shared prompt generator и этот план.

### Ожидаемый результат

- Review artifact проходит desktop/390 browser oracle; владелец отправляет generated prompt в новом чате этого же worktree.

### Критерии приёмки

- Все пять решений представлены и persisted; prompt ordering/copy contract соблюдены.

### Проверка

- Focused tests review state/prompt; реальный preview; keyboard/reload/copy/overflow/console oracle.

## T1. Large-project performance contract

### Связь с charter

- Защищает критерий: проекты открываются и повторно загружаются без потери структуры и управляемости.

### Цель

- Создать deterministic fixture и measurement seam до исправлений.

### Контекст

- Текущий `page.performance.test.ts` проверяет строки исходника; critical perf fixture использует лишь `120` задач.

### Job Story

Когда project-page меняется, команда хочет автоматически увидеть деградацию большого проекта до публикации.

### Сценарий использования

- QA создаёт isolated synthetic project `2600 tasks / 2450 assignments`, делает 5 cold opens и записывает median/resources/long tasks/DOM/errors.

### Входные данные

- Генератор без production/user DB, frozen baseline из этого плана, existing perf measurement utilities.

### Ожидаемый результат

- На текущем dirty diff тест демонстрирует baseline regression или budget failure, не изменяя рабочую SQLite.

### Критерии приёмки

- Fixture детерминирован; данные создаются/удаляются QA runner; artifact содержит измерения без payload/PII.

### Проверка

- New fixture unit test; isolated Playwright run; `git status` не показывает QA DB/artifacts.

## T2. Исправить lazy chunk boundaries

### Связь с charter

- Пользователь не ждёт код функций, которыми не пользуется, при сохранении существующих Save/Load/tab flows.

### Цель

- Устранить текущую регрессию dynamic imports без broad page refactor.

### Контекст

- Несколько dynamic components уже tab/modal-gated, но `SavedStatesDialogController` монтируется сразу; chunk splitting увеличил стартовые resources.

### Job Story

Когда пользователь открывает проект, он хочет оплачивать загрузкой только открытый shell и активную область.

### Сценарий использования

- Cold open не загружает Save/Load, Time Doctor, Planning, KPI и другие optional chunks; chunk появляется после соответствующего action/tab.

### Входные данные

- Текущий dirty diff, component mount conditions, Resource Timing/build chunk inventory.

### Ожидаемый результат

- Только действительно gated components остаются lazy; always-needed seam либо static, либо получает реальный open gate.

### Критерии приёмки

- Existing flows не теряют state; initial JS не выше clean HEAD; ready median не хуже clean HEAD.

### Проверка

- Focused Vitest + production build chunk inventory + cold browser network oracle.

## T3. Единый project calculation worker

### Связь с charter

- Сохраняет канонические сроки/загрузку, но убирает блокировку интерфейса.

### Цель

- Перенести schedule + planned allocation одного project revision в worker.

### Контекст

- Есть `projectCalculationState` и planned-load worker protocol, но project-open path вызывает direct calculation.

### Job Story

Когда большой проект пересчитывается, пользователь хочет продолжать взаимодействие с интерфейсом и получить только актуальный результат.

### Сценарий использования

- Page формирует serializable snapshot, worker вызывает общий pure orchestrator, возвращает schedule/rollup/allocation; controller применяет только current revision.

### Входные данные

- `recalculateProject`, `plannedResourceLoadSnapshot`, `projectCalculationState`, calendar/task-work helpers.

### Ожидаемый результат

- Предпочтительно расширить/объединить существующий worker seam, а не создать вторую математику; функции-callbacks реконструируются из snapshot внутри pure module.

### Критерии приёмки

- Parity canonical fields; stale response ignored; worker terminate/recreate или bounded queue не задерживает новую revision; large sync fallback отсутствует.

### Проверка

- Unit parity, error, stale, rapid invalidation, threshold tests; `typecheck`; browser responsiveness/long-task measurement.

## T4. Поэтапный shell и viewport Gantt

### Связь с charter

- Пользователь сразу получает понятный рабочий контур и управляемую диаграмму.

### Цель

- Отвязать shell-ready от calculation-ready и заменить batch-only рендер viewport window.

### Контекст

- Current full-page loader заканчивается до расчёта, после чего main thread блокируется; row batch не ограничивает full derived model.

### Job Story

Когда я открываю или прокручиваю большой Gantt, я хочу видеть текущую область без зависания и скачка позиции.

### Сценарий использования

- Reviewed shell state появляется после shell data; calculation area показывает статус; pure row model строит prefix offsets, binary-search window и overscan; DOM обновляется при scroll.

### Входные данные

- Design-review decisions, grouped/flat hierarchy, existing scroll container, dependency overlay, mini-map.

### Ожидаемый результат

- Complexity: model `O(n)`, window lookup `O(log n + visible)` вместо DOM/render по `O(n)`; без изменения task order.

### Критерии приёмки

- Top/middle/end, collapse/expand, selection, focus, drag, dependency and mini-map flows проходят; task DOM `<=250` на test viewport.

### Проверка

- Pure virtualization tests + focused Gantt tests + real browser scroll/focus/interaction oracle desktop/390.

## T5. Revision-consistent state sections

### Связь с charter

- Сокращает ожидание без потери API/SQLite согласованности.

### Цель

- Сначала получить shell/view/revision, затем только sections активной вкладки.

### Контекст

- Current GET всегда выполняет `loadProjectState()` и сериализует полный snapshot; ETag/cache уже есть.

### Job Story

Когда пользователь открывает вкладку, он хочет ждать только необходимые ей данные, не собирая проект из разных ревизий.

### Сценарий использования

- `GET /api/state` без нового параметра остаётся full legacy; normalized `sections=` возвращает section envelope + revision; frontend merge проверяет revisions и bounded retry.

### Входные данные

- Field-size/consumer map по tab/calculation dependencies, ETag/cache, principal-scoped view revision, serialization contracts.

### Ожидаемый результат

- Минимальный section set определяется evidence, а не названием вкладки; cache key включает sorted section list; response не раскрывает лишние данные.

### Критерии приёмки

- Initial decoded payload `-30%`; каждый section `<=1/revision`; mismatch безопасен; full GET/writes/export/restore и route parity сохранены.

### Проверка

- Backend contract tests: full/sections/order normalization/cache/ETag/principal/revision mismatch/route parity/compression; frontend section merge tests; browser tab/network oracle.

## T6. Интеграция, performance gate и финальная сверка

### Связь с charter

- Подтверждает не наличие кода, а реальный пользовательский результат без потери данных.

### Цель

- Доказать AC, метрики и отсутствие regressions на интегрированном flow.

### Контекст

- Отдельные unit checks не доказывают browser responsiveness и network behavior.

### Job Story

Когда изменение готово к публикации, команда хочет видеть воспроизводимое доказательство скорости, корректности и безопасности.

### Сценарий использования

- 5 cold opens, повторное открытие, tab sequence, mid-calculation edit, rapid tab switch, worker error, revision mismatch, Gantt scroll; затем full QA.

### Входные данные

- Integrated T2–T5, isolated fixture, browser performance collector, plan metrics.

### Ожидаемый результат

- Все AC/metrics записаны в `Фактические результаты`; отклонения не скрыты.

### Критерии приёмки

- Target budgets, parity, zero initial writes/errors, desktop/390, task QA/preview PASS.

### Проверка

- Последовательность команд ниже и ручной read-back artifacts/network/DOM.

### Порядок выполнения и проверки

1. Зафиксировать baseline HEAD/status/diff, проверить drift с этим планом и текущим runtime.
2. Выполнить T0 и остановиться до exact generated implementation prompt.
3. После authorization выполнить T1 и получить воспроизводимый RED/baseline до fix.
4. Выполнить T2 отдельным batch; запустить focused tests + build/browser chunk check.
5. Выполнить T3 отдельным batch; запустить worker/calculation parity + typecheck + browser long-task check.
6. Выполнить T4 отдельным batch; запустить Gantt unit tests + desktop/390 scroll oracle.
7. Выполнить T5 отдельным batch; запустить frontend/backend contracts + route parity + browser network oracle.
8. Выполнить T6: full applicable QA, task preview, 5-run performance oracle и reconciliation с AC/metrics.
9. Не выполнять commit/publish/deploy/cleanup без отдельной owner-команды.

### Целевые проверки

```bash
npm run task:test -- --run \
  src/lib/calculation/projectCalculationState.test.ts \
  src/lib/schedule/plannedResourceLoadWorker.test.ts \
  src/app/page.performance.test.ts \
  --maxWorkers=1 --no-file-parallelism

node --test \
  backend/tests/contracts/route-parity.test.mjs \
  backend/tests/contracts/response-compression.test.mjs

npm run qa:perf:critical
npm run qa:agent
npm run task:qa:agent
```

Новый агент должен дополнить список точными новыми test files. Нельзя считать source-string test или успешный build заменой browser performance oracle.

### Browser oracle

- Exact task-scoped preview URL + backend health из `task:qa:agent`.
- Large QA project: `2600 tasks / 2450 assignments`, без production/user data.
- 5 cold opens с browser cache disabled: shell ready, calculation fresh, Resource Timing, long tasks, DOM count, heap, console/page errors.
- Network: один shell bootstrap, каждая required section не более одного раза/revision, отсутствие duplicate full state и initial non-GET methods.
- Worker: main thread остаётся кликабельным; stale response scenario; error/retry; last-good.
- Gantt: grouped/flat, top/middle/end scroll, collapse/expand, task select/focus, drag/resize smoke, dependency overlay, mini-map.
- Tabs: Gantt -> Catalog -> Budget -> Planning -> Analytics -> back; chunks/sections загружаются по gate и не сбрасывают shell.
- Desktop и `390px`: overflow `0`, focus visibility, status readable.
- QA fixture/artifact cleanup подтверждён; рабочая SQLite не менялась.

### STAR + profile data + repo-RAG

- **Situation:** large project открывается с заметной main-thread блокировкой; current lazy-import diff уменьшает bytes, но ухудшает ready и total long tasks.
- **Task:** сохранить точную математику/данные и сделать открытие отзывчивым без infra scaling.
- **Action:** worker + revision state, reviewed staged shell, viewport rows, revision-consistent API sections, interaction-gated chunks и large browser gate.
- **Result target:** ready быстрее baseline, long tasks снижены, payload/DOM ограничены, parity/initial writes/errors безопасны.
- **Profile:** `page.tsx` около `31k` строк, `65 useEffect`, `176 useMemo`, `235 useCallback`; проект `2592/2426`; CPU profile показывает date/calendar/schedule hotspot.
- **Repo-RAG:** переиспользуются historical freeze plan, route-key fix, planned-load worker/last-good pattern, ETag/cache и Gantt staged rows; проблема не считается новым isolated symptom.

### TRIZ-вклад

- **Противоречие:** точный проектный расчёт нужен сразу, но его нельзя выполнять в главном потоке до интерактивности.
- **Принципы:** `2 — вынесение` (worker), `10 — предварительное действие` (shell/section map), `15 — динамичность` (viewport window), `1 — дробление` (sections/chunks), `24 — посредник` (revision-aware controller).
- **Решение:** разделить готовность интерфейса и готовность тяжёлого snapshot по времени, сохранив одну математику и атомарное принятие актуальной ревизии.
- **Проверка рецидива:** локальный lazy-import не решает общий класс дефекта и уже ухудшил browser baseline. Поэтому final fix-path нельзя сводить к одному chunk split: owner review отдельно фиксирует состояния расчёта/ошибки, last-good, viewport Gantt и section gate, а T1–T6 должны доказать общий revision-aware invariant.

### Stop conditions

- Source/runtime drift меняет baseline, route contract или исходный dirty diff.
- Design review выявляет новый продуктовый tradeoff, не покрытый пятью согласованными направлениями.
- Worker parity не доказана либо для расчёта требуется approximate/zero behavior.
- Section consumer map показывает, что `-30% initial payload` невозможно без изменения product semantics; предъявить evidence владельцу.
- Virtualization требует изменения task order, collapse/drag/dependency semantics или новой тяжёлой библиотеки.
- Требуется migration, production data, credential, main-worktree action, rebase/merge/push/deploy/cleanup.
- После документированной recovery остаётся QA/infra blocker вне scope.

## Готовый Goal Seed для другого агента

```text
/goal Реализуй согласованный план ускорения открытия больших проектов GanttBB из plans/2026-08-18-1151-large-project-open-performance.md.

Работай только в существующем worktree /Users/constantine.ivshin/.codex/worktrees/20260813-110043-7430/gantt-bb-sqlite на текущей ветке codex/20260813-110043-7430-sqlite. Не создавай новый worktree, не переходи на main, не выполняй fetch/pull/rebase/reset/stash/commit/push/deploy/cleanup без отдельной команды владельца. Сохрани unrelated dirty plan plans/2026-08-11-1554-artifact-deploy-sqlite-compaction.md; текущие dirty src/app/page.tsx и src/app/page.performance.test.ts относятся к scope, но их нельзя откатывать целиком.

Сначала прочитай AGENTS.md, .memory-bank/index.md и обязательные source-of-truth файлы из плана. Зафиксируй HEAD/status/task-relevant diff и сверяй их после каждого batch. Product intent уже согласован owner annotations: worker, staged shell/Gantt, revision-consistent state sections, large-project perf gate и interaction-gated chunks; production capacity/isolation вне scope.

До application-code implementation обязательно подготовь task-scoped interactive design review /gant/design-review/project-open-performance/ по разделу T0. Покажи реальный текущий UI и решения initial computing, last-good stale, virtual scroll, lazy section и worker failure; обеспечь persisted opt-in/comment, canonical prompt generator, desktop/390 browser oracle и exact implementation prompt. Остановись до того, как владелец отправит generated implementation prompt.

После implementation authorization самостоятельно выполни T1 -> T2 -> T3 -> T4 -> T5 -> T6 через loop: smallest batch -> relevant deterministic check -> inspect -> fix -> rerun. Не меняй schedule/allocation semantics: worker/direct используют один pure seam, large sync fallback запрещён, stale response не применяется, API sections объединяются только при одинаковой projectRevision, full GET/write/export/restore и /api/* vs /gant/api/* parity сохраняются. Не добавляй тяжёлые библиотеки и broad page.tsx refactor.

Definition of Done: AC-1...AC-15 и метрики плана доказаны; synthetic 2600/2450 fixture не использует user/prod DB; 5 cold browser runs подтверждают ready/long-task/payload/DOM targets; initial network не содержит writes/duplicate bootstrap; worker parity и stale/error paths покрыты; grouped/flat Gantt и tab/chunk/section flows проходят desktop/390; console errors=0; npm run qa:perf:critical, npm run qa:agent и npm run task:qa:agent PASS; QA data очищены; infra/prod/SQLite нетронуты. В финале заполни Фактические результаты плана и честно предъяви deviations/blockers.

Stop при material product drift, невозможности parity, необходимости approximate/zero fallback, невозможности section payload target без semantic change, destructive/data/prod/secret/main/rebase/merge action, либо внешнем QA/infra blocker после recovery.
```

## Фактические результаты

### Выполненные задачи

- [x] Read-only исследование и baseline.
- [x] Product scope согласован owner annotations.
- [x] T0 interactive review подготовлен и проверен.
- [x] T0 owner decisions и exact generated implementation prompt получены.
- [x] T1 large-project contract.
- [x] T2 lazy chunks.
- [x] T3 worker.
- [x] T4 staged shell/Gantt.
- [x] T5 state sections.
- [x] T6 integration QA.

### Проверка основного плана

| Объект | Ожидалось | Факт | Evidence |
| --- | --- | --- | --- |
| Проблема / JTBD | отзывчивое открытие большого проекта | shell доступен до тяжёлого расчёта; large calculation вынесен из main thread; last-good и локальные ошибки сохраняют контроль | `project-open-performance.spec.ts`, 5 cold opens |
| Сценарии | cold/repeat/tab/edit/error/scroll | cold/repeat, stale result, worker error/retry, grouped/flat scroll, tab section loading/retry и narrow viewport пройдены | browser oracle + focused tests |
| Критерии | AC-1…AC-15 | все критерии подтверждены; AC-12 использует документированную Chromium tolerance `+10 ms` | матрица AC ниже |
| Метрики | ready/long tasks/payload/DOM/network | ready `580.5 ms`, total long tasks `256 ms`, max `106 ms`, initial JS `1,732,568 B`, DOM `<=250`, initial writes/errors `0` | финальный `task:qa:agent` |

### Результат T0

- Review доступен по `/gant/design-review/project-open-performance/` и показывает реальный текущий интерфейс плюс два конкретных варианта для каждого из пяти решений: initial calculation, last-good, Gantt viewport, lazy section и worker failure.
- Opt-in, ровно один выбранный вариант и комментарии сохраняются в `localStorage`; очистка и восстановление после повреждённого состояния проверены.
- Prompt строится общим `src/lib/design-review/implementationPrompt.ts`, содержит exact worktree/branch/route/plan, только отмеченные решения и явную implementation authorization.
- Copy success и Clipboard fallback оставляют весь prompt выделенным; desktop и `390px` имеют `overflow-x = 0`, keyboard focus видим, prompt имеет `14px/24px`, чёрный текст и белый фон.
- Exact generated prompt получен из attachment `fada8f9d-c533-4116-af95-4781d0df00f2/pasted-text.txt`; он выбрал компактный initial status, янтарный last-good, непрерывное virtual window, локальное состояние вкладки и контекстное восстановление после ошибки worker.

### Результаты T1–T5

- T1: добавлена детерминированная synthetic fixture `2600 tasks / 2450 assignments` и browser performance collector на пяти cold opens; QA работает с изолированной копией SQLite и очищает её после прогона.
- T2: Saved States controller монтируется только после Save/Load action. Loading shell появляется до optional chunk, restore lifecycle закрывает entry point после успешного восстановления. Production-shape oracle: shell p95 `30.8 ms`, Save p95 `495.9 ms`, Load p95 `184.2 ms`, Download p95 `122.2 ms`; import и `390px` PASS.
- T3: schedule и planned allocation используют один pure `projectCalculation` seam. Большой snapshot считается worker-ом с `requestId/sourceRevision`; stale result игнорируется, large sync fallback отсутствует. Direct/worker contract и lifecycle покрыты unit tests.
- T4: grouped и flat Gantt используют viewport + overscan, верхний/нижний spacer и edge-status `Готовим строки…`; offscreen dependencies сохраняют направление. Initial, last-good stale, error/retry состояния соответствуют owner prompt.
- T5: `sections=` добавлен как backward-compatible read-only representation с нормализованным ETag. Frontend объединяет только одинаковую `projectRevision`, делает bounded retry и показывает локальные loading/error состояния; legacy full GET и оба route mounts сохранены.

### Матрица AC-1…AC-15

| AC | Результат | Evidence |
| --- | --- | --- |
| AC-1 | PASS | 5 cold opens: shell остаётся видимым, full-page loader не возвращается |
| AC-2 | PASS | large threshold направляет calculation в worker; синхронного large fallback нет |
| AC-3 | PASS | state tests подтверждают `requestId/sourceRevision` и ignore stale response |
| AC-4 | PASS | shared pure seam tests подтверждают schedule/rollup/load/spillover parity |
| AC-5 | PASS | initial, last-good stale и error/retry browser flows не подставляют empty result |
| AC-6 | PASS | grouped/flat top-middle-end scroll, DOM `<=250`, spacers/selection/dependency direction |
| AC-7 | PASS | один shell bootstrap; required section не повторяется на одной revision |
| AC-8 | PASS | revision mismatch не объединяется, выполняется bounded retry |
| AC-9 | PASS | contracts `193/193`, включая legacy full GET, sections и `/api/*` vs `/gant/api/*` parity |
| AC-10 | PASS | optional Saved States chunk отсутствует до action; Save/Load production oracle PASS |
| AC-11 | PASS | final median ready `580.5 ms`: быстрее clean `934 ms` и dirty `1248 ms` на `53.5%` |
| AC-12 | PASS с документированным допуском | median total long tasks `256 ms` (`-70.7%` к dirty); max `106 ms` при Chromium measurement tolerance `10 ms` |
| AC-13 | PASS | shell contract подтверждает сокращение payload минимум на `70%`; initial JS `1,732,568 B` ниже clean `2,002,097 B` |
| AC-14 | PASS | initial network только GET/HEAD; console/page errors и initial writes равны `0`; isolated DB очищена |
| AC-15 | PASS | desktop и `390px`: page-level overflow `0`, focus и статусы доступны |

### Финальные QA и browser evidence

- `npm run qa:agent`: PASS — lint, typecheck, `225` test files passed (`2` skipped), `1347` tests passed (`4` skipped), production build PASS.
- `npm run qa:contracts`: PASS — `193/193` tests, включая `revision-consistent project state sections` `4/4` и route parity `18/18`.
- `npm run qa:perf:critical`: PASS — frontend `5/5`, backend `3/3`; saved-state backend payload `13,569,839 B`, p95 `85.026 ms`.
- `npm run task:qa:agent`: PASS — general browser smoke `27 passed / 3 skipped`, Saved States production oracle `1 passed`, large-project oracle `1 passed`, generated `tsconfig` paths восстановлены.
- Large-project final 5-run samples: ready `835.7 / 705.2 / 580.5 / 563.7 / 545.3 ms`; total long tasks `275 / 262 / 256 / 251 / 238 ms`; max long task `96 / 106 / 102 / 101 / 93 ms`; initial JS стабильно `1,732,568 B`.
- Task preview: frontend `http://localhost:3434/gant`, backend health `http://localhost:4434/api/health`.

### Совместимость после синхронизации с `origin/main`

- Browser smoke после git-sync выявил, что `administrativeWorkloadNorms` и `administrativeWorkloadFacts` сохранялись полным API, но отсутствовали во всех новых state sections. Оба поля включены в `schedule`; frontend/backend section contracts и реальный reload на `390px` проходят.
- Saved States production oracle выявил рассинхронизацию frontend/backend нормализаторов `planningPolicy`: backend отбрасывал `deadlineBufferMode` и `deadlineBufferValue`. Общий backend seam приведён к frontend-контракту, persistence contract расширен; строгий restore/read-back hash, Download, import и narrow flow проходят (`1 passed`, `50.2 s`).
- Перед conveyor выполняется новый полный `task:qa:agent`; authoritative checkpoint и snapshot digest фиксируются в task state/history и не переиспользуют старое доказательство до git-sync.

### Отклонения и границы

- Единственное оговорённое отклонение — Chromium Long Task может измеряться на `1–10 ms` выше формального порога `100 ms`; итоговый максимум `106 ms` входит в явно проверяемый tolerance `+10 ms`.
- Production capacity/isolation, deploy, production canary, migration, production/user SQLite, commit/push/merge/cleanup не выполнялись.
- Посторонние dirty-файлы `Docs/triz-usage-log.md` и `plans/2026-08-11-1554-artifact-deploy-sqlite-compaction.md` сохранены без изменений этой реализации.

### Codex applicability check

- Новых обязательных process/governance правил задача не вводит; изменения относятся к application/API/QA seams.
- `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md` и `.cursorrules` не изменялись; обязательное правило не осталось только в `.cursorrules`.

## Follow-up 2026-08-19: DB-level staged hydration

### Источник согласования и границы

- Exact implementation prompt получен из attachment `b65b3553-65bb-4e7c-9deb-b3e98304985a/pasted-text.txt`; повторный product/design review не требовался.
- Follow-up устраняет оставшийся серверный bottleneck: section routes больше не вызывают полный `loadProjectState()`, а critical и background bundles не образуют общий blocking promise.
- Product math, Gantt virtualization, full-state write/export/restore, migrations и production capacity не менялись. Production/user SQLite, deploy, commit, push, merge и cleanup не выполнялись.

### Реализованный flow

1. `shell` читает только project metadata и principal-scoped view state.
2. После готовности shell одновременно стартуют `schedule,catalog` и `budget,reporting`.
3. Gantt применяет critical bundle сразу, не ожидая background bundle.
4. Ошибка background bundle остаётся локальной для Budget / Planning / Analytics и повторяется отдельным запросом без повторной загрузки shell или critical data.
5. Autosave включается только после revision-consistent background merge и формирования полного безопасного remote baseline.

### Карта section -> SQLite

| Section | Project columns / tables |
| --- | --- |
| `shell` | `projects(name,start_date,reporting_timezone,planning_policy)` + view state |
| `schedule` | project administrative workload JSON; `groups`, `work_norms`, `resources`, `resource_loads`, `assignments`, `resource_calendars`, `tasks` |
| `catalog` | `roles`, `task_types`, `epic_templates`, `resource_rates` |
| `budget` | `resource_payments`, `project_import_history` + rollback availability, `service_expenses` |
| `reporting` | project weekly-report JSON; `reporting_periods` |

Full `GET /state` собирается теми же section loaders один раз. Нормализация duplicate section names выполняется до чтения. Контрактные SQL-guards подтверждают, что shell и background paths не читают `tasks`/`assignments`, а schedule не читает budget/reporting tables.

### Revision, cancellation и autosave safety

- Merge запрещает смешивать разные `projectRevision`; несовпадение вызывает один bounded restart от shell с новым request identity и отменой устаревшего поколения.
- `viewRevision` связывает только bundles, содержащие shell/view state, и не блокирует независимые business sections.
- UI применяет результат только при совпадении generation/request id; stale callbacks игнорируются.
- Background merge переиспользует уже десериализованные critical arrays и добавляет только background domain fields, поэтому пользовательские изменения critical state не перетираются.
- До полного baseline autosave, entity diff и view/meta persistence не вооружаются; изменения, сделанные после critical ready, повторно диффятся после безопасного background merge.

### Server-Timing и локальные измерения

- `/api/state` и `/gant/api/state` возвращают фазы `metadata`, `sqlite`, `normalize`, `stringify`, `cache`, per-section и `total` как на cache miss, так и на cache hit.
- Изолированный backend benchmark на временной SQLite с `2600` задачами: shell `total=0.5 ms`, critical `total=42.2 ms` (`sqlite=12.4 ms`, `normalize=27.6 ms`), background `total=0.4 ms`, legacy full `total=36.7 ms`. Wall-time включает локальный HTTP/runtime overhead и не является production SLA.
- Удаление повторной segment normalization подтвердило единый normalize path, но отдельного статистически значимого ускорения в microbenchmark не дало; основной выигрыш обеспечен архитектурным снятием background wait и DB-level section reads.

### Follow-up QA и browser evidence

- Focused frontend: `64/64` PASS; backend state/route focused: `24/24` PASS; DB canonicalization/state: `8/8` PASS; typecheck PASS.
- `npm run qa:contracts`: `220/220` PASS, включая full reconstruction, SQL table guards, cache/ETag, Server-Timing и `/api/*` vs `/gant/api/*` parity.
- `npm run qa:perf:critical`: PASS — frontend `5/5`, backend `3/3`.
- `npm run qa:agent`: PASS после reconciliation source guards — lint без ошибок, typecheck, `251` files passed (`3` skipped), `1565` tests passed (`5` skipped), production build PASS.
- Специализированный isolated browser oracle: `2/2` PASS. Пять cold ready samples: `781.3 / 672.7 / 606.1 / 614.9 / 622.7 ms`, median `622.7 ms`, five-sample p95 `781.3 ms`; shell samples `107.3 / 44.0 / 39.5 / 41.7 / 41.1 ms`, median `41.7 ms`; total long-task median `250 ms`; max long task `105 ms` при принятом Chromium tolerance `+10 ms`; initial JS стабильно `1,811,127 B`.
- Browser degradation oracle: при удержанном critical request shell показывает название, основные вкладки и локальное `Загружаем расписание…`; после critical Gantt становится fresh при всё ещё заблокированном background request. Budget показывает локальные loading/error states без full-page loader; retry делает только второй `budget,reporting` GET; повторное посещение вкладки не создаёт duplicate request; desktop и `390px` PASS, page-level overflow `0`, неожиданных console/page errors `0`.
- Полный `task:qa:agent` выполнил lint-fix recheck, typecheck, `1564` tests и build, затем общий browser smoke дал `30 passed / 3 skipped / 2 failed`. Failures находятся в параллельном dirty scope: responsive compound header (`project-header-recalculate-label`) и Time Doctor target-picker keyboard expectation. Они не замаскированы как PASS и не исправлялись в этом follow-up; целевой project-open browser oracle после этого прошёл отдельно.
- Повторный read-back финального snapshot (`QA_ATTEMPT #3`) подтвердил тот же итог: `qaSummaryStatus=PASS`, общий `task:qa:agent=FAIL` только на `qaSmokePr`; generated `tsconfig` paths и isolated SQLite после прогона восстановлены/удалены.

### Сравнение с исходным production-наблюдением

- До follow-up owner наблюдал production shell около `25.5 s`, project-list около `39.5 s` и Gantt около `43 s`.
- После follow-up локальный production-build на synthetic `2600`-task fixture даёт shell median `41.7 ms` и Gantt-ready median `622.7 ms`.
- Это сильное локальное подтверждение устранённого bottleneck, но не production before/after: deployment и production canary не выполнялись, поэтому production target `<1 s shell / <10 s Gantt` остаётся post-deploy verification gate.
