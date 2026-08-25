Название bugfix-задачи: Восстановить расчёт диаграммы в Web Worker
Тип задачи: bugfix (восстановление существующего поведения)
Дата создания: 2026-08-25 10:58 MSK

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

## Коротко

- Ошибка возникает у вкладки, открытой до frontend-deploy: она запускает worker со списком chunks старого релиза, которых уже нет в активном каталоге.
- Исправление сохраняет в новом immutable frontend-дереве недостающие `_next/static/**` файлы непосредственно предыдущего исходного build. Математика, данные и интерфейс не меняются.

## Связь с charter проекта

- Исправление восстанавливает основную ценность GanttBB: пользователь открывает существующий проект и получает рабочий план со сроками, зависимостями, ресурсами и критическим путём в одном интерфейсе.
- Сохраняются продуктовые инварианты: пользовательские данные не меняются, канонический расчёт остаётся единым, а большой проект не блокирует основной поток браузера.

## Цель

- Устранить release-skew на общей границе atomic frontend deploy: старая вкладка должна загрузить свой worker chunk после переключения на следующий релиз.
- Сохранить точные source/final digests, bounded retention одного предыдущего build и существующие rollback/read-back гарантии.

## Контекст

### Источник и окружение

- Источник: скриншот владельца и последующая read-only диагностика.
- Кто сообщил: владелец продукта.
- Окружение: production `/gant`, проект `project-1786598620741-ib2dd` (`mini MBA Uzbekistan`).
- Версия / Commit: frontend/backend `ba76150fb8b54dcc4a0d628ea9889123d7b57e60`.
- Критичность: `P1` — проект открывается, но основная рабочая область Gantt недоступна.

### Воспроизведение

1. Открыть проект в релизе A и оставить вкладку открытой.
2. Атомарно активировать frontend-релиз B.
3. В старой вкладке запустить лениво создаваемый project-calculation worker.
4. Вкладка запрашивает chunks A; nginx возвращает для отсутствующего `.js` новый `index.html` со статусом `200`, после чего `importScripts` падает.

### Ожидаемое поведение

- Worker рассчитывает актуальную ревизию проекта, UI принимает результат и отображает диаграмму без ошибок console/runtime.
- Retry создаёт рабочий новый цикл расчёта, а устаревший ответ не может заменить более новую ревизию.

### Фактическое поведение

- Worker bootstrap одинаков у соседних релизов, но переданные ему chunk URLs различаются. После switch old URLs отвечают `200 text/html`, а current URLs — `200 application/javascript`.
- Production access log подтверждает реальный запрос старого `turbopack-*.js` после deploy: ответ `200` имеет размер HTML-страницы, а до deploy тот же URL отдавал JavaScript.
- Полная перезагрузка загружает B и восстанавливает расчёт; пять последовательных reload-проверок завершились состоянием «Расчёт актуален» без console/page errors.

## Job Story

Когда пользователь открывает большой рабочий проект, он хочет получить рассчитанную диаграмму без зависания страницы, чтобы продолжить планирование и работу с актуальными сроками.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| Скриншот production | Видимое состояние ошибки и недоступная диаграмма | подтверждено |
| Read-only срез production-проекта | `402` задачи, `357` назначений, `4` ресурса; worker-threshold превышен | подтверждено |
| Прямой расчёт точного snapshot текущим кодом | `ok: true`, результат клонируется через `structuredClone` | подтверждено |
| Production access logs | Старый worker chunk после deploy получает `200` с телом SPA HTML; до deploy отдавался JavaScript | подтверждено |
| `src/app/page.tsx` | `worker.onerror` заменяет исходную ошибку общей строкой | подтверждено |
| `src/lib/calculation/projectCalculation.test.ts` и `projectCalculationState.test.ts` | Прямой расчёт, сериализация и revision-state проходят: `8/8` | подтверждено |
| `plans/2026-08-18-1151-large-project-open-performance.md` | Worker обязателен для больших проектов; sync fallback запрещён | подтверждено |
| Два соседних frontend build | Worker bootstrap одинаков; набор импортируемых content-hashed chunks различается | подтверждено |
| Production nginx `try_files` | Любой отсутствующий путь под `/gant` падает в `/gant/index.html`, включая `.js` | подтверждено |

## STAR + profile data + repo-RAG

- **Situation:** production-проект загружается, но расчёт диаграммы завершается общей worker-ошибкой.
- **Task:** восстановить worker-расчёт без изменения формул, API, SQLite и пользовательского интерфейса.
- **Action диагностики:** read-only сопоставлены exact release SHA, worker bootstrap/config chunks двух релизов, MIME/размеры старых и новых URLs, nginx config и access log; прямой расчёт точного snapshot проверен отдельно.
- **Result диагностики:** расчётное ядро и сериализация исправны; доказан version-skew между старой вкладкой и атомарно заменённым frontend namespace.
- **Profile data:** `src/app/page.tsx` — `33 526` строк и `605` hooks; worker entry — `16` строк, общий расчётный модуль — `217` строк. Широкий рефакторинг `page.tsx` создаст лишний риск, поэтому изменение должно быть хирургическим и вынесенным в малый общий seam.
- **Repo-RAG:** versioned release/rollback seam уже гарантирует immutable tree, digest parity, atomic switch и immediate-previous retention. Системный фикс расширяет этот seam, не создавая второй deploy-механизм.

## Ожидаемый результат

1. После switch A→B старый worker chunk A остаётся обычным JavaScript в B compatibility tree.
2. B содержит только собственный source build и недостающие static assets source build A; при B→C файлы только A не переносятся дальше.
3. Source build digest, final compatibility digest, rollback и read-back остаются точными и fail-closed.
4. Формулы, API-контракты, сохранённые данные, тексты и расположение элементов UI не меняются.

## Критерии приёмки

- **AC-1.** Production-shape rehearsal A→B загружает old worker chunk с исходным SHA-256 и JavaScript-содержимым.
- **AC-2.** Collision path использует файл нового build; старый HTML и другие mutable entrypoints не копируются.
- **AC-3.** Rehearsal A→B→C доказывает bounded window: C содержит B+C, но не A-only chunk.
- **AC-4.** Source/final/plan digest drift или невалидный path/type блокирует prepare/stage до atomic switch.
- **AC-5.** Resume сравнивает локальный source digest, а activation/rollback/read-back — sealed final digest.
- **AC-6.** Existing release/deploy/rollback suites и полный `qa:agent` проходят.
- **AC-7.** UI, worker protocol, calculation core, API, backend и SQLite не изменены; design review не требуется.
- **AC-8.** Production не меняется в этой задаче; rollout остаётся отдельной owner-командой.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1–AC-3 | `release-bundle.test.ts` production-shape filesystem rehearsal | A chunk доступен в B; collision=B; C не содержит A-only | Vitest output |
| AC-4, AC-5 | `release-production-adapter`, `release-agent`, `deploy-agent` tests | prepare/stage/resume fail-closed; final digest авторитетен | Vitest output |
| AC-6 | Полный targeted release suite + `qa:agent` | Все gates PASS | QA output |
| AC-7 | Diff audit | Нет изменений `src/`, API/backend/DB/UI | `git diff --stat`, `git diff` |
| AC-8 | Production audit | Нет deploy/SSH mutation после начала реализации | task log |

## Eval spec

**Применимо:** нет

- Если Eval не применим, причина: исправление не меняет AI/agent behavior, governance или рекомендации ассистента.

## Echo-test

**Применимо:** да

- Minimal reproduction / echo scenario: собрать A/B/C static trees, переключить active A→B и проверить old A worker chunk; затем B→C и проверить bounded carry-over.
- Expected observable result: A chunk существует в B с точным digest; collision использует B; A-only chunk отсутствует в C, B chunk существует.
- Evidence path / actual result: заполнить в разделе «Фактические результаты» после реализации.

## Техническая часть

### Область изменений

- `release-bundle`: deterministic plan `new source tree + missing previous source _next/static/**`.
- `release-production-adapter`: сохранение source manifest/compatibility plan, точечное копирование previous assets и проверка final tree.
- `release-agent` / `deploy-agent`: отдельные source/final digests для prepare, resume, stage, activation и rollback.
- Regression guards и production-shape filesystem rehearsal.

### Вне scope

- Изменение расчётной математики, threshold, расписания, resource allocation, API, backend или SQLite.
- Синхронный fallback для больших проектов.
- Новый интерфейс, тексты, worker protocol, telemetry service или изменения `src/app/page.tsx`.
- Nginx config, deploy и любые изменения production/runtime/данных.

### Анализ первопричины

- **Подтверждено:** вкладка A хранит A chunk URLs; после switch на B эти пути отсутствуют. Nginx SPA fallback возвращает B `index.html` как `200 text/html`, и worker `importScripts` не может исполнить HTML как JavaScript.
- **Исключено:** расчётные данные, `structuredClone`, revision-state и текущий B worker path — direct calculation и повторные reload проходят.
- **Почему фикс на deploy seam:** missing asset появляется из-за замены namespace между релизами. Локальный `worker.onerror` или sync fallback меняет только симптом и не возвращает нужный A chunk.

### TRIZ-разбор

- **Противоречие:** atomic switch должен мгновенно включать B и сохранять immutable exact tree, но старая вкладка ещё короткое время зависит от immutable assets A.
- **Принципы:** разделение во времени и предварительное действие — перед switch создать bounded overlap; посредник — release manifest связывает source build, compatibility plan и final tree; ограничение — переносится только один предыдущий source build.
- **Выбранный путь:** B = B source + отсутствующие `_next/static/**` из source manifest A. При B→C используется source manifest B, а не final tree B, поэтому A-only assets не накапливаются.

Класс дефекта:
- Cross-release asset skew: long-lived client ссылается на content-hashed lazy assets предыдущего релиза после атомарной замены активного static namespace.

Инвариант:
- Один непосредственно предыдущий source build остаётся доступен для lazy imports после switch; new build побеждает collisions; final tree immutable, digest-bound и bounded.

Общий seam / точка системного исправления:
- Versioned frontend staging в `release-bundle` + `release-production-adapter`, связанный sealed manifest через `release-agent` / `deploy-agent`.

План Test-First:
- [x] Добавлен RED-guard на merge manifests, collision и bounded A→B→C.
- [x] Добавлен RED-guard на production adapter copy/final digest и agent/deploy source-vs-final binding.
- [x] Guards переведены в GREEN; targeted release suite `117/117` PASS.

Шаги реализации:
- [x] Зафиксировать exact production evidence без write-операций.
- [x] Добавить pure compatibility plan + strict manifest validation.
- [x] Связать source/final/plan digests с sealed release и resume.
- [x] Копировать только planned previous static files до final digest и atomic switch.
- [x] Добавить filesystem rehearsal A→B→C и adapter/deploy guards.
- [x] Выполнить perf gate, полный `qa:agent`, real-browser oracle и итоговый diff/release-contract review.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

## Ограничения

- Не изменять production SQLite и не использовать production-проект как write/smoke fixture.
- Не менять формулы, threshold, API-контракты, copy/layout/controls и существующие правила retry/last-good/stale revision.
- Не логировать snapshot, названия задач, персональные данные или секреты.
- Не изменять `src/app/page.tsx` или worker implementation в рамках этого bugfix.

## Карта выполнения

- **Классификация:** `nontrivial`.
- **Delegation Authorization Gate:** реализация выполнена одним root owner; обязательный BMAD review отдельно запустил три read-only reviewer-роли по прямому требованию skill.
- **Triviality Gate:** не пройден — затронуты release manifest, production adapter и resume/rollback contracts.
- **Delegation Eligibility Gate:** не применяется после Authorization `FAIL`; W1–W4 зависят от одного shared release seam.
- **Режим:** `sequential`, один root owner.
- **Обоснование:** manifest plan, remote staging, sealed controller и deploy caller образуют одну зависимую цепочку; параллельные writers увеличат риск конфликтов.
- **Root owner:** основной агент — RCA, release seam, интеграция и итоговые claims.
- **Максимум одновременно активных reviewers:** `3`, только на read-only review.
- **Максимальная глубина:** `1`.
- **Ожидаемый эффект:** непрерывная причинно-следственная проверка и единое владение worker contract.
- **Ожидаемое влияние на total usage:** не заявляется без измерения.
- **Fallback:** при несовместимости с existing rollback/resume contract остановиться до deploy и не ослаблять digest/read-back gates.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Подтвердить release-skew | root | — | production read-only evidence | read-only | URLs/MIME/nginx/log correlation | причина классифицирована |
| W2 | Добавить compatibility plan | root | W1 | `release-bundle`, manifest validation | exact write scope | pure RED→GREEN tests | plan доказан |
| W3 | Подключить production staging | root | W2 | adapter/agent/deploy | exact write scope | adapter/resume/rehearsal PASS | systemic fix завершён |
| W4 | Интеграционный QA и reconciliation | root | W3 | весь task diff | read-only checks/docs | perf, QA, criteria matrix | готовность к finish |

### Последовательные этапы одного владельца

1. Read-only production RCA.
2. Test-first compatibility plan и bounded rehearsal.
3. Production adapter + agent/deploy binding.
4. Targeted/performance/full deterministic QA.
5. Reconciliation с AC; publication/deploy — только отдельной командой владельца.

## План для агента

- [x] Воспроизвести дефект и сохранить read-only evidence до изменений кода.
- [x] Подтвердить root cause, defect class и broken invariant.
- [x] Добавить test-first regression guards.
- [x] Реализовать systemic fix на общем release seam.
- [x] После каждого batch запускать ближайшую deterministic check.
- [x] Завершить perf/full QA, real-browser oracle и criteria reconciliation.

## План QA

### Матрица сценариев

- [x] Reported case: old worker chunk A доступен после switch на B.
- [x] Happy path: B source files и `index.html` остаются авторитетными.
- [x] Граничный случай 1: collision использует B, а не A.
- [x] Граничный случай 2: A-only chunk не переносится из B final tree в C.
- [x] Same class: static file другой формы под `_next/static/**` проходит тот же plan seam.
- [x] Drift cases: path/type/source/final digest блокируют switch.
- [x] Legacy resume: старый sealed bundle без compatibility metadata продолжает stage exact source tree.
- [x] Previous source read: missing допустим только для sealed legacy bundle или точного успешного bootstrap receipt; unreadable/symlink/digest drift блокируют prepare.
- [x] Stage повторно читает sealed source/plan evidence, а сбой upload/copy/digest очищает только exact staging paths и допускает retry.

### Команды проверки

1. Ближайшие release/deploy tests до и после изменения:
   - `npm run task:test -- scripts/release-bundle.test.ts scripts/release-production-adapter.test.ts scripts/release-agent.test.ts scripts/deploy-agent.test.ts scripts/release-rehearsal.test.ts --run --pool=threads --maxWorkers=1 --no-file-parallelism`
2. Perf gate для проверки отсутствия общего performance-regression:
   - `npm run qa:perf:critical`
3. Полный deterministic gate и managed checkpoint:
   - `npm run task:qa:agent`

Runtime oracle выполнен в изолированном real browser: вкладка A открыта до switch, active tree переключён на B, затем старый Worker загрузил сохранённый A chunk и вернул `worker-a-ok` без console errors. Managed task preview также проверен: проект `MBA RUS` показывает `Расчёт актуален`, Gantt отображает `2367` задач, console errors отсутствуют.

Проверка UX/Safety правил:
- [x] Краткое объяснение перед созданием плана дано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Секреты и пользовательские данные не попали в логи или evidence.
- [x] Изменения представлены хирургическим diff.
- [x] Удаление данных или функциональности не выполнялось.

## Риски и откат

- **Риск:** перенести chunks всех исторических релизов. **Снижение:** отдельный source manifest и A→B→C guard; C не получает A-only файл.
- **Риск:** подменённый или недоступный previous source manifest будет принят как first deploy. **Снижение:** sealed digest binding; fallback разрешён только для точного успешного bootstrap receipt с совпавшим runtime.
- **Риск:** сломать resume релиза, подготовленного старым кодом. **Снижение:** legacy manifest не требует compatibility plan; regression test входит в targeted suite.
- **Риск:** browser fixture изменит реальные данные. **Снижение:** использован изолированный `/tmp` fixture без API/DB; после проверки он перенесён в Корзину.
- Стратегия выкатки: обычный task conveyor после полного QA; deploy не входит в текущий план.
- Триггер отката: worker не стартует, parity расходится, появляется main-thread fallback, console/page error или запись пользовательских данных.
- Шаги отката: откатить только bugfix commit через штатный Git flow; пользовательские данные и схема БД не требуют восстановления, поскольку не меняются.

Подтверждение (опционально для bugfix):
- [x] Не требуется
- [ ] Ожидает подтверждения
- [ ] Подтверждено пользователем
Подтвердил: -
Подтверждено в: -

Лог выполнения:
- [x] Начато: 2026-08-25 10:58 MSK
- [x] Завершено: 2026-08-25 17:36 MSK

## Stop conditions

- Runtime oracle не может воспроизвести A→B switch в изолированном real browser.
- Trace требует изменения production-only инфраструктуры, которое нельзя безопасно проверить локально.
- Требуется изменить пользовательский интерфейс, copy, расчётную семантику, threshold, API/DB или другой продуктовый инвариант — тогда нужен отдельный owner decision и, для UI, интерактивный design review.
- Для исправления нужна destructive/live/production операция или секрет.

## Фактические результаты

### Автоматические проверки

- Команда: targeted release/deploy suite.
  - Ожидалось: plan, staging, legacy resume, drift guards, rollback rehearsal PASS.
  - Факт: `5` test files, `117/117` tests PASS.
- Команда: `npm run qa:perf:critical`.
  - Ожидалось: критические frontend/backend perf guards PASS.
  - Факт: frontend `7/7` и backend `3/3` PASS; backend p95 `75.665 ms`.
- Команда: `npm run task:qa:agent`.
  - Ожидалось: lint, typecheck, full tests и production build PASS.
  - Факт: финальный managed checkpoint PASS — lint, typecheck, `1706` tests (`7` skipped), production build; preview reuse подтверждён.
- Команда: первый pre-publish запуск `npm run task:finish:core` после создания task-коммита.
  - Ожидалось: повторная task-QA и переход к штатной публикации.
  - Факт: lint, typecheck, `1706` tests (`7` skipped) и production build PASS; conveyor безопасно остановился до commit/publish, потому что существующий чистый task-коммит ещё не был записан в task state. Результат зафиксирован этим плановым delta для повторного штатного finish без переписывания Git-истории или ручной правки state.
- Проверка: три повторных closing review после исправления смежных release-краёв.
  - Факт: blind review — no findings; edge review — no findings; acceptance — blockers не найдены.
- Проверка: Codex applicability и reconciliation.
  - Факт: обязательное правило находится в `.memory-bank/code-rules.md`, не только в `.cursorrules`; three-way read-only merge с текущим `origin/main` для `DEPLOY.md` и `.memory-bank/code-rules.md` совпадает с task-файлами без конфликтов.

### Ручные проверки

- Проверка: локальный production-shape real-browser A→B oracle через Playwright CLI.
  - Ожидалось: старая вкладка A после switch на B запускает Worker, который загружает A chunk как JavaScript; console errors отсутствуют.
  - Факт: статус `worker-a-ok`, запрос сохранённого `worker-a.js` — HTTP `200`, console `0 errors / 0 warnings`.
- Проверка: отсутствующий static asset на изолированном HTTP fixture.
  - Ожидалось: HTTP `404`, не SPA HTML `200`.
  - Факт: HTTP `404 File not found`; production nginx остаётся вне текущей задачи, рекомендуемая конфигурация записана в `DEPLOY.md`.
- Проверка: managed task preview `http://127.0.0.1:3467/gant`.
  - Ожидалось: проект открывается, расчёт актуален, диаграмма видима, console/runtime errors отсутствуют.
  - Факт: `MBA RUS` — `Расчёт актуален`, Gantt отображает `1318 из 2367 задач`, console `0 errors / 0 warnings`; backend health `http://127.0.0.1:4467/api/health`.

Итог:
- Системный фикс реализован в локальном release/deploy seam; application UI, calculation core, API, backend, SQLite и production не изменялись.

Критерии готовности:
- [x] Шаги воспроизведения больше не приводят к ошибке в production-shape filesystem и real-browser oracle.
- [x] Релевантные тесты проходят.
- [x] Результаты QA зафиксированы.
- [x] Browser oracle пройден.
- [x] Список изменённых файлов заполнен.

Изменённые файлы:
- `.memory-bank/code-rules.md`
- `DEPLOY.md`
- `plans/2026-08-25-1058-worker-raschet-diagrammy.md`
- `scripts/release-bundle.mjs`
- `scripts/release-bundle.test.ts`
- `scripts/release-production-adapter.mjs`
- `scripts/release-production-adapter.test.ts`
- `scripts/release-agent.mjs`
- `scripts/release-agent.test.ts`
- `scripts/deploy-agent.mjs`
- `scripts/deploy-agent.test.ts`
