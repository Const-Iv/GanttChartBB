Название bugfix-задачи: Быстрое открытие, сохранение, загрузка и скачивание сохранённых состояний локально и в production
Тип задачи: bugfix / performance recovery (без изменения пользовательского сценария)
Дата создания: 2026-08-10 15:54

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Application fix, локальный QA и подготовка к публикации завершены. Production deploy, canary, наблюдение и обслуживание SQLite остаются отдельными owner-gated этапами и в этом worktree не выполнялись.

## Коротко

- Для крупного проекта одно действие с сохранением многократно материализует один и тот же полноразмерный workspace: корневой React-компонент перерисовывается, frontend выполняет четыре последовательных запроса при Save, backend повторно читает и сериализует данные, Load возвращает payload дважды, Download ещё раз форматирует его в браузере, а global Brotli конкурирует за два общих CPU production-хоста.
- Нужно сохранить текущий формат workspace `v3`, лимиты `20 + 10`, восстановление, закрепление и внешний вид диалогов, но провести полноразмерный workspace через каждый необходимый системный слой не более одного раза.
- Исправление выполняется четырьмя небольшими волнами: измеримый regression guard -> прямой Load/Download -> один Save request и bulk export -> изоляция saved-state UI от корня страницы. Production SQLite и ресурсы хоста обслуживаются только после application rollout и отдельного подтверждения владельца.

## Связь с charter проекта

- Исправление восстанавливает ключевую работу GanttBB: пользователь должен безопасно сохранить состояние проекта, открыть его снова и продолжить работу без потери данных и без расхождения между UI, API и SQLite.
- Сохраняется data-first граница продукта: полное состояние проекта и его артефакты остаются воспроизводимым workspace snapshot, а ускорение не достигается пропуском данных, ослаблением проверок или изменением restore semantics.
- Критерий успеха из charter применяется буквально: крупный реальный проект должен открываться, сохраняться, загружаться и скачиваться за предсказуемое время и не превращать обычную работу в длительное ожидание.

## Цель

- Устранить системное усиление стоимости полноразмерного workspace во всех слоях `UI -> API -> SQLite -> compression -> browser`.
- Добиться измеримых локальных и production-бюджетов без редизайна интерфейса, изменения workspace schema, удаления данных или скрытого ослабления concurrency/data-safety контрактов.
- Оставить совместимый legacy API как rollback path, внедрить новый быстрый путь рядом с ним и переключить frontend только после contract/performance доказательства.

## Контекст

### Источник и окружение

- Источник: сообщение владельца после наблюдаемого замедления кнопки сохранения; последующая локальная и production-диагностика выполнена 2026-08-10.
- Кто сообщил: владелец продукта.
- Локальное окружение: managed worktree `codex/20260810-151106-16f4-bagi`, `HEAD=d234b1e34836673b6010638d8ddd23a76eb6db89`.
- Production: проверен строго read-only; приложение, контейнер, SQLite и пользовательские данные не изменялись. На момент диагностики backend работал на `37f788221b2fa7274c746f63e95fd94beb68a00d`.
- Критичность: `P1`, потому что основной safety-сценарий крупного проекта формально работает, но на production занимает десятки секунд и создаёт риск повторных кликов/неверной оценки результата пользователем.
- Impact zone: `ui + api + core + ops`.
- Safety boundaries: никаких действий с production-данными в рамках реализации application fix; обслуживание SQLite, смена capacity и любые state-changing production-команды — отдельные этапы с новым read-only inventory, backup и явным подтверждением владельца.

### Допущения

- Замедление относится к диалогам и действиям именованных сохранений проекта: открыть список, Save, Load выбранного snapshot и Download.
- Пользовательский сценарий, тексты, кнопки, лимиты `20 обычных + 10 закреплённых`, pin/delete boundaries и workspace `v3` должны остаться прежними.
- Изменение whitespace скачиваемого JSON с pretty на компактный допустимо: данные и schema не меняются, файл остаётся валидным и импортируемым.
- Production SLO проверяются на current-run QA-managed проекте/санитизированной копии масштаба MBA RUS. Реальные пользовательские проекты не используются для mutating canary.
- Если implementation recon обнаружит, что быстрый путь требует изменить видимый loading-state, copy, layout или interaction, работа останавливается до task-scoped interactive design review. Текущий план не предусматривает видимых изменений.

### Воспроизведение

1. Открыть крупный проект масштаба production MBA RUS: около `2501` задач, `2436` назначений, `2` plan baseline и `13` именованных сохранений.
2. Открыть диалог сохранения или загрузки: metadata catalog отвечает быстро, но переключение root state заставляет перерисоваться монолитный `src/app/page.tsx` размером около 31 тыс. строк.
3. Нажать Save: frontend последовательно выполняет `PUT /api/state -> POST /api/saves -> GET /api/state -> GET /api/saves`.
4. Нажать Load: backend читает большой JSON как text, парсит его, Express создаёт envelope `{payload, state: payload}`, затем весь ответ ещё раз сериализуется и сжимается.
5. Нажать Download: браузер повторяет Load, парсит payload и делает `JSON.stringify(payload, null, 2)` перед созданием Blob.

### Ожидаемое поведение

- Диалог появляется сразу, Save требует один write request, Load не удваивает payload, Download начинается прямым ответом сервера и не блокирует main thread форматированием многомегабайтного JSON.
- Production остаётся доступным при крупном snapshot и не расходует секунды CPU на повторные parse/stringify/Brotli операции одного и того же документа.

### Фактическое поведение

- Локально metadata catalog занимает `1–2 ms`, но открытие диалога — около `624–747 ms`; Save — около `2.0 s`; Load — около `826 ms`; Download — около `628 ms` на production-like fixture.
- Production MBA RUS: current state `5,056,400 B`, два baseline суммарно `8,571,883 B`, последний saved workspace `13,630,200 B`.
- Legacy Load envelope достигает `27,260,421 B` identity, потому что один payload присутствует в `payload` и `state`; скачиваемый pretty JSON достигает `23,341,015 B`.
- Под фактической production-нагрузкой один SELECT payload занимал около `3.77 s`, `JSON.parse` — `1.99 s`, envelope stringify — `1.84 s`, Brotli quality 4 — `5.83 s`.
- В Nginx access log четыре наблюдавшихся Save после завершившегося первого `PUT` имели дополнительный хвост `23 / 53 / 95 / 56 s`; в последнем случае named save занял `27 s`, state reload `13 s`, catalog refresh `16 s`.
- Production host: `2 vCPU`, около `1.95 GB RAM`, использовано около `1.7 GB swap`, load около `4.7`; соседние контейнеры конкурируют за CPU.
- SQLite-файл занимает `1,850,580,992 B`, freelist около `1,599,918,080 B` (`86.5%`), то есть после ранее утверждённого удаления 83 больших snapshot физический файл не был безопасно пересобран.

## Job Story

Когда руководитель работает с большим живым проектом и сохраняет контрольную точку либо возвращается к ней, он хочет сразу видеть диалог и предсказуемо быстро завершать Save, Load и Download, чтобы безопасное резервирование состояния не прерывало рабочий процесс и не вызывало сомнений, сработало ли действие.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| Read-only local browser/API profiling 2026-08-10 | Время открытия диалога, число запросов, Load/Download timings, main-thread render | подтверждено |
| Read-only production SSH/HTTP/SQLite/Nginx profiling 2026-08-10 | Размеры payload, стадии parse/stringify/compression, Save request chain, host pressure, freelist | подтверждено, production не изменён |
| `src/app/page.tsx` | Root-owned dialog/busy state, четыре запроса Save, browser pretty stringify | подтверждено |
| `src/lib/api.ts` | Legacy Load envelope client, optional snapshot в create, write acknowledgment contract | подтверждено |
| `backend/src/routes/snapshots.js` | Legacy `{payload, state: payload}` и отсутствие прямого download/capture path | подтверждено |
| `backend/src/db.js` | `saveNamedState`, parse-on-load и N+1 workspace export | подтверждено |
| `backend/src/index.js` | Global response buffering и Brotli q4 для всех больших JSON | подтверждено |
| `plans/2026-02-20-1301-project-open-freeze.md` | Историческая P1-рекуррентность full `tasks + assignments` freeze | подтверждено |
| `plans/2026-03-13-1745-workspace-persistence.md` | Workspace `v2` и обещанный сценарий `reload -> save -> load -> download` | подтверждено |
| `plans/2026-07-30-1048-saved-state-retention-20-10.md` | Metadata-only catalog, lazy payload, retention и production safety boundary | подтверждено |
| `Docs/qa-implementation-log.md`, `Docs/triz-usage-log.md`, `CODEX_MEMORY.md` | Предыдущие компрессия/ETag/no-op guards, монолитный render debt, отсутствие headed Save/Load/Download smoke | подтверждено |
| Read-only `$complexity-optimizer` scan | Общие leads в `backend/src/db.js`; первые 100 результатов не попали в saved-state seam и не считаются доказательством | проверено вручную, code files не изменялись |

## STAR-триаж и профиль проблемы

### Situation

- Именованные сохранения стали слишком медленными именно на крупном workspace; catalog metadata сам по себе быстрый.
- Рекуррентность подтверждена предыдущим freeze при открытии большого проекта и прежним UI latency от монолитного `page.tsx`.

### Task

- Восстановить быстрый safety-сценарий Save/Load/Download локально и на production без потери полной воспроизводимости workspace.

### Action

- Профилировать отдельно browser render, request waterfall, SQLite read/export, JSON parse/stringify, response compression и host contention.
- Выбрать systemic fix по общим seams, а не локальный spinner/timeout workaround.

### Result

- Найдена не одна медленная функция, а full-workspace amplification: один документ повторно строится, читается, парсится, дублируется, сериализуется, сжимается и рендерит слишком широкое React-дерево.
- Финальный fix path: убрать повторения, сохранив полноту snapshot и legacy rollback contract.

### Profile data

- File size/hook density: `src/app/page.tsx` около 31 тыс. строк и сотни hooks; saved-state state/handlers/markup находятся внутри корневого компонента.
- Contract density: один пользовательский flow пересекает `page.tsx`, `api.ts`, два backend route/DB seam, compression middleware, SQLite и Nginx.
- Data size: workspace около `13.6 MB`; legacy envelope около `27.3 MB`; browser pretty download около `23.3 MB`.
- Environment signal: production использует swap и делит `2 vCPU` с соседними контейнерами; оптимизация только JavaScript или только сервера не закроет весь класс проблемы.
- Dirty/environment leak: task worktree был clean до создания этого plan; production read-only read-back подтвердил отсутствие изменений.

## Анализ первопричины

- Гипотеза: задержка создана суммой последовательно выполняемых полноразмерных операций, а не количеством строк catalog.
- Подтверждение:
  - открытие диалога медленное при catalog `1–2 ms`, значит первый bottleneck — root render;
  - Save выполняет четыре зависимых HTTP request, хотя нужный snapshot уже есть в памяти;
  - `exportProjectWorkspace` использует `list -> get` для нескольких artifact collections;
  - Load парсит raw SQLite text, дублирует объект в envelope и повторно stringifies;
  - Download делает тот же Load и ещё один pretty stringify в browser;
  - middleware буферизует целое тело и выбирает CPU-heavy Brotli q4;
  - shared host под нагрузкой усиливает каждую CPU-bound стадию.

Класс дефекта:
- Full-workspace amplification across render, transport, serialization, persistence и shared infrastructure.

Инвариант:
- Одно пользовательское действие материализует полноразмерный workspace не более одного раза на каждой действительно необходимой границе и никогда не дублирует семантически одинаковый payload только ради совместимости.

Общие seams / точки системного исправления:
- UI controller: `src/app/_components/SavedStatesDialogController.tsx`.
- Frontend transport: `src/lib/api.ts` (`captureSavedState`, raw Load, direct Download URL).
- Backend routes: `backend/src/routes/snapshots.js` (`/capture`, `/:id/workspace`, `/:id/download`).
- Persistence/export: `backend/src/db.js` (raw payload loader и bulk workspace artifact load).
- Compression: `backend/src/index.js` (route-selectable fast profile для огромного JSON).
- Reusable guard: production-shape fixture + saved-state contract/performance/browser tests.

## TRIZ-pass

- Противоречие: snapshot должен оставаться полным, self-contained, immutable и переносимым, но полная форма не должна многократно парситься, дублироваться и пересобираться при одном действии.
- Принцип 1 — сегментация: отделить metadata catalog, raw workspace Load, direct Download и Save capture вместо одного legacy endpoint на все случаи.
- Принцип 2 — извлечение: убрать из нового пути дублирующий envelope и post-save readbacks, оставив legacy route неизменным для rollback/совместимости.
- Принцип 3 — локальное качество: применить fast compression profile только к большим saved-workspace responses, не ухудшая глобальную компрессию малых API.
- Принцип 10 — предварительное действие: сначала создать production-shape fixture, timings и SLO, затем менять код; при Save сформировать один serialized workspace из уже полученного snapshot.
- Принцип 24 — посредник: dedicated saved-state controller и transport helpers отделяют узкий сценарий от монолитного `page.tsx` и legacy контракта.
- Разрешение: workspace `v3`, retention и restore semantics сохраняются; ускоряется orchestration/transport. Storage redesign/dedup/compressed-at-rest не вводится, пока четыре более простых слоя не проверены измерениями.

## Ожидаемый результат

1. Диалоги сохранений открываются без полного root rerender и без заметной паузы.
2. Save использует один HTTP write request вместо четырёх и обновляет revision/catalog из ответа.
3. Load получает один raw workspace JSON без `{payload,state}` и без backend object round-trip.
4. Download выполняется сервером напрямую, без `response.json`, Blob и pretty stringify на main thread.
5. Workspace `v2`, restore/import, pin/delete/retention, route parity и current write semantics не регрессируют.
6. Application rollout измеримо ускоряет production; SQLite compaction и capacity выполняются только при наличии отдельного безопасного плана/подтверждения.

## Критерии приёмки

### Локальный production-shape fixture

- **AC-1.** Shell диалога сохранений видим с `p95 <= 250 ms`; catalog response `p95 <= 100 ms`; открытие не создаёт main-thread long task более `200 ms`.
- **AC-2.** Save завершается `p95 <= 1.5 s` и создаёт ровно один write HTTP request; response содержит acknowledgment, новый item, replaced item и policy.
- **AC-3.** Raw Load endpoint отвечает warmed `p95 <= 1.0 s`, восстановление готово к подтверждению в UI `p95 <= 1.5 s`, payload представлен один раз.
- **AC-4.** Download начинает получение файла `p95 <= 500 ms`; frontend не вызывает `response.json`, `JSON.stringify(..., null, 2)` или Blob для saved-state download.
- **AC-5.** Санитизированный workspace `v3` после Save -> Load -> Download -> restore сохраняет все tasks, assignments, viewState, scenarios, plan baselines, period plans и PM artifacts.

### Production QA-managed canary масштаба MBA RUS

- **AC-6.** Catalog `p95 <= 500 ms`.
- **AC-7.** Save end-to-end `p95 <= 8 s`, Load `p95 <= 5 s`, Download TTFB `p95 <= 2 s` по 10 контролируемым прогонам после warm-up.
- **AC-8.** Raw saved-workspace response около `13.6 MB` не превращается в identity body около `27 MB`; compressed body целевой `<= 2 MB`, compression CPU `<= 1 s` при нормальной зарезервированной нагрузке.
- **AC-9.** Во время canary нет browser freeze более `500 ms`, API 5xx, console/runtime errors и нового swap pressure приложения.
- **AC-10.** Через 24 часа passive timings не показывают отката к хвостам `> 20 s`; пользовательские production-данные не создавались, не изменялись и не удалялись тестом.

### Совместимость и безопасность

- **AC-11.** Legacy `GET /api/saves/:id` сохраняет текущий `{payload,state}` контракт до отдельной deprecation-задачи; новый frontend использует `/:id/workspace`.
- **AC-12.** `/api/*` и `/gant/api/*` дают одинаковые status/body/header semantics для всех новых routes.
- **AC-13.** Pin/unpin/delete, лимиты `20 + 10`, deterministic replacement, archived-project guard и actionable error codes не изменены.
- **AC-14.** Полный Save не получает новый или ослабленный optimistic-locking contract скрыто; обнаруженный material mismatch становится stop condition, а не silent change.
- **AC-15.** Production DB compaction не входит в application deploy и не запускается без fresh inventory, backup receipt, rollback path, maintenance window и отдельного подтверждения владельца.
- **AC-16.** Никакое обязательное правило не остаётся только в `.cursorrules`; Codex applicability check зафиксирован в QA result.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1 | Playwright PerformanceObserver + network timings на production-shape fixture | shell <= 250 ms, catalog <= 100 ms, no task > 200 ms | `tests/e2e/saved-state-performance.spec.ts` trace/report |
| AC-2 | Contract + browser request counter | один `POST /api/saves/capture`, корректный ack/catalog | `backend/tests/contracts/saved-state-routes.test.mjs`, e2e trace |
| AC-3–AC-4 | Route benchmark + browser trace | один raw payload; direct Content-Disposition download | contract/perf report |
| AC-5 | DB round-trip fixture | hashes/counts/artifacts совпадают | `backend/tests/contracts/db-json-safety.test.mjs` |
| AC-6–AC-10 | 10 QA-managed production canary runs + 24h passive structured timings | budgets выполнены, no 5xx/freeze/data residue | current-run canary receipt |
| AC-11–AC-13 | route parity и saved-state contracts | legacy/new routes и retention работают | `npm run qa:contracts` |
| AC-14 | targeted write acknowledgment/error tests | semantics unchanged | `src/lib/api.savedStates.test.ts`, route contracts |
| AC-15 | ops preflight review | никакого DB mutation без approval/backup | отдельный maintenance receipt |
| AC-16 | `rg` applicability check | mandatory rules в Codex-primary sources | запись в QA section этого плана |

## Eval spec

**Применимо:** нет.

- Причина: исправление не меняет AI/agent behavior, Plan mode, assistant recommendations или conversational commands. Performance thresholds покрываются deterministic test/benchmark/browser oracle, а не LLM eval.

## Echo-test

**Применимо:** да.

- Minimal reproduction: на санитизированном fixture `2500 tasks / 2400 assignments / 2 baselines / 13 saved states` открыть dialog -> Save -> Load -> Download -> restore скачанного файла.
- Expected observable result: быстрые бюджеты AC-1–AC-5, ровно один Save request, один raw Load payload, прямой download, идентичный workspace `v3` round-trip.
- Evidence path: `tests/e2e/saved-state-performance.spec.ts`, contract/perf reports и browser trace из task-scoped preview.

## Техническая часть

### Область изменений

- Saved-state UI state/render boundary.
- Frontend saved-state API client.
- Saved-state routes, raw payload loader, workspace export queries.
- Selective compression profile.
- Contract, performance и real-browser guards.
- Observability без project names, payload или credentials.

### Вне scope

- Редизайн диалогов, новые кнопки/тексты/loading states или изменение взаимодействия.
- Workspace schema `v3`, content-addressed/deduplicated snapshots, compressed-at-rest payload.
- Изменение retention `20 + 10`, pin/delete rules или restore semantics.
- Полная декомпозиция `src/app/page.tsx`.
- Изменение concurrency policy полного Save без отдельного product decision.
- In-place `VACUUM`, production data cleanup, schema migration или capacity purchase в application task.

### Целевые контракты

```ts
export type CaptureSavedStateResult = {
  acknowledgment: ProjectWriteAcknowledgment;
  item: SavedStateSummary;
  replacedItem: SavedStateSummary | null;
  policy: SavedStatePolicy;
};

export const captureSavedState = async (
  name: string,
  snapshot: ProjectSnapshot,
  viewState: PersistedProjectViewState | null,
  projectId?: string,
): Promise<CaptureSavedStateResult>;

export const loadSavedState = async (
  id: string,
  projectId?: string,
): Promise<unknown>; // использует GET /api/saves/:id/workspace

export const buildSavedStateDownloadUrl = (
  id: string,
  projectId?: string,
): string; // GET /api/saves/:id/download
```

```js
const loadSavedStatePayloadText = (id, projectId) => ({
  id,
  name,
  createdAt,
  payloadText,
  isValidJson,
});

// POST /api/saves/capture
// body: { name, state, viewState, write: { changeId } }
// 201: { acknowledgment, item, replacedItem, policy }

// GET /api/saves/:id/workspace
// 200: raw JSON workspace body; no compatibility envelope

// GET /api/saves/:id/download
// 200: raw JSON workspace body + Content-Disposition attachment
```

- Raw loader получает `json_valid(payload) AS is_valid_json` в том же project-scoped SELECT. Для invalid raw JSON route возвращает actionable `SAVED_STATE_PAYLOAD_INVALID`; response не включает corrupt payload и не выполняет полный `JSON.parse` на backend.
- Имя файла для `Content-Disposition` нормализуется существующим безопасным filename helper либо новым узким helper с tests против CR/LF, quotes, slashes и Unicode fallback.
- Новый route устанавливает явный saved-workspace compression profile; middleware выбирает fast gzip level 1 (включая клиентов с `br,gzip`) только для этого профиля. Обычные API сохраняют текущую negotiation/quality.
- Первая волна допускает буферизацию одного raw body в middleware, но запрещает object parse/envelope stringify. Streaming вводится только если AC-3/AC-8 не достигнуты и отдельный benchmark докажет необходимость.

## План Test-First и реализации

### Этап 0. Зафиксировать baseline и измеримый fixture

- [x] Запустить baseline до изменений:
  - `npm test -- --run src/lib/api.savedStates.test.ts src/lib/api.snapshotSerialization.test.ts src/app/page.performance.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism`
  - `node --test backend/tests/contracts/saved-state-routes.test.mjs backend/tests/contracts/saved-state-retention.test.mjs backend/tests/contracts/db-json-safety.test.mjs backend/tests/contracts/response-compression.test.mjs`
  - `npm run qa:perf:critical`
- [x] Добавить детерминированный generator в `tests/fixtures/saved-state-performance.ts`: `2500` tasks, `2400` assignments, `2` baselines, `13` saves, workspace target `12–15 MB`; только синтетические имена/IDs, никаких production payload.
- [x] Добавить saved-state perf case в `src/lib/perf/perf-critical.test.ts` либо отдельный `src/lib/perf/savedState.performance.test.ts`, включённый в `qa:perf:critical`.
- [x] Измерять: request count, DB load/export, parse/stringify/compression duration, identity/compressed bytes, browser dialog latency/long tasks.
- [x] Проверка batch: новые тесты воспроизводят текущий regression и падают только по заявленным budgets/duplication/request-count, существующий baseline остаётся зелёным.

### Этап 1. Убрать двойной Load и browser Download work

- [x] В `backend/src/db.js` добавить `loadSavedStatePayloadText(id, projectId)` с project-scoped SELECT raw text + metadata + `json_valid(payload)`; не менять существующий parsed `loadSavedState`.
- [x] В `backend/src/routes/snapshots.js` добавить routes в безопасном порядке:
  - `GET /:id/workspace` — raw `application/json`, private/no-store, payload один раз;
  - `GET /:id/download` — тот же raw body, safe `Content-Disposition: attachment`.
- [x] В `backend/src/index.js` добавить route-selectable compression profile и fast gzip level 1 для raw workspace; сохранить global behavior остальных responses.
- [x] В `src/lib/api.ts` перевести `loadSavedState` на `/workspace`: parse один раз в браузере, отдельно валидировать empty/invalid response и нормализовать ошибки.
- [x] В `src/lib/api.ts` добавить `buildSavedStateDownloadUrl`; в saved-state controller/текущем handler использовать authenticated same-origin direct navigation/hidden anchor вместо Load + Blob.
- [x] Сохранить legacy `GET /:id` и его tests без изменения.
- [x] Проверка batch:
  - `node --test backend/tests/contracts/saved-state-routes.test.mjs backend/tests/contracts/response-compression.test.mjs backend/tests/contracts/db-json-safety.test.mjs`
  - `npm test -- --run src/lib/api.savedStates.test.ts src/lib/api.httpMethodFallback.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism`
  - targeted perf test подтверждает один payload, fast profile и отсутствие browser pretty stringify.

### Этап 2. Свести Save с четырёх запросов к одному

- [x] Сначала добавить падающие contracts на `POST /api/saves/capture`: ack/changeId, item/replacement/policy, archived project, invalid payload, retention boundary и partial-failure semantics.
- [x] В `backend/src/db.js` вынести bulk artifact loaders для `exportProjectWorkspace`:
  - scenarios, plan baselines и period plan versions загружать фиксированным числом project-scoped queries;
  - сохранить прежние order clauses, JSON safety parsing, principal-scoped view state и PM artifact semantics;
  - regression test сравнивает deep-equal старого и bulk export на fixture, включая пустые/malformed boundary cases.
- [x] В `backend/src/routes/snapshots.js` добавить `POST /capture`: один раз принять serialized snapshot/view/write, вызвать существующий full-state save и `saveNamedState` с in-memory override, вернуть acknowledgment + catalog mutation.
- [x] Не называть две существующие transaction атомарными. Если named snapshot fail после успешного state save, вернуть структурированный `SAVED_STATE_CAPTURE_PARTIAL` с безопасным acknowledgment в details, чтобы frontend обновил revisions и честно показал ошибку snapshot.
- [x] В `src/lib/api.ts` добавить `captureSavedState` и строгий parser ответа/partial error.
- [x] В `src/app/page.tsx` заменить chain `saveProjectState -> createSavedState -> loadProjectState -> refreshSavedStates` на `captureSavedState`; обновить revision refs, items и policy из единственного ответа.
- [x] Catalog update делать детерминированно: prepend нового item, удалить `replacedItem`, не выполнять GET после успешного capture; при conflict/error разрешён один metadata refresh, но не полный state reload.
- [x] Проверка batch:
  - `node --test backend/tests/contracts/saved-state-routes.test.mjs backend/tests/contracts/saved-state-retention.test.mjs backend/tests/contracts/db-json-safety.test.mjs`
  - `npm test -- --run src/lib/api.savedStates.test.ts src/lib/api.snapshotSerialization.test.ts src/app/page.performance.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism`
  - fixture asserts: `4 -> 1` Save request, workspace materialized once, result deep-equal current contract.

### Этап 3. Изолировать saved-state UI от root render

- [x] До extraction добавить source/behavior regression guard в `src/app/page.performance.test.ts`: open/close/filter/download state не принадлежит корню `ProjectApp` и не вызывает его full render.
- [x] Создать `src/app/_components/SavedStatesDialogController.tsx`; перенести туда только:
  - open/close, catalog, policy, filter, feedback, boundary prompt, dialog-local busy state;
  - существующий markup, labels, button ordering, pin/delete confirmation и DatePicker без визуальных изменений;
  - вызовы `captureSavedState`, Load и direct Download.
- [x] Передавать узкий stable contract: `projectId`, `projectName`, `hasProjectData`, `getSnapshot`, `getViewState`, `onWriteAcknowledged`, `onWorkspaceSelectedForRestore`.
- [x] Реальный restore остаётся parent-owned, потому что он законно обновляет весь workspace; простое открытие/закрытие/list/filter/download root state не меняет.
- [x] Добавить component/source tests на open/catalog, Save success/replacement, Load handoff, direct Download, pin boundaries и error recovery; keyboard/focus и close проверены browser oracle.
- [x] Проверка batch:
  - targeted component/API/page performance tests;
  - `npm run typecheck`;
  - real-browser oracle на desktop и `390px`: текущий интерфейс визуально/семантически неизменён, dialog clickable/focusable/closeable, no console errors, no page overflow.
- [x] Extraction сохранил существующий видимый UI/interaction; отдельный interactive design-review artifact не потребовался.

### Этап 4. Общий QA и локальный browser oracle

- [x] Запустить `npm run qa:contracts`.
- [x] Запустить `npm run qa:perf:critical` с новым saved-state case.
- [x] Запустить `npm run qa:agent`.
- [x] Подготовить task-scoped isolated preview через `npm run task:qa:agent` с isolated frontend/backend ports, Next `distDir` и QA-managed SQLite; общий deterministic и browser gate завершён без failures.
- [x] Browser flow: open Save dialog -> Save -> reload -> Load -> confirm replacement -> Download -> import downloaded file; проверить counts/hashes/view/artifacts.
- [x] Снять trace/network/console evidence на desktop и `390px`; подтвердить AC-1–AC-5 и отсутствие UI drift.
- [x] Codex applicability check: `rg -n` по затронутым правилам в `AGENTS.md`, `.memory-bank/*`, `.cursorrules`; зафиксировать, что обязательное правило не существует только в compatibility mirror.

### Этап 5. Application rollout в production

- [ ] Завершить managed task штатным conveyor, опубликовать canonical `main`, затем выполнить обычный deploy preflight/rollout.
- [ ] Перед deploy повторить strict read-only production inventory: running SHA/container, health, SQLite path/size/mtime/freelist, saved-state counts, CPU/RAM/swap и текущие timings. Ничего не менять командой с названием `status`, пока её read-only semantics не доказаны.
- [ ] Сначала deploy только application fix; не совмещать его с VACUUM, data cleanup или capacity change.
- [ ] Read-back после deploy: exact SHA, container identity, `/api/health` и `/gant/api/health`, new route headers/bytes/timings, SQLite count/mtime safety.
- [ ] Запустить 10 canary flows только на current-run QA-managed проекте масштаба MBA RUS; cleanup только exact owned fixture.
- [ ] Собрать 24 часа passive structured route timings без project names/payload/secrets; подтвердить AC-6–AC-10.
- [ ] Rollback application при нарушении data/route contract, 5xx или SLO regression: вернуть предыдущий frontend/backend SHA; legacy routes позволяют старому client продолжить работу.

### Этап 6. Отдельное обслуживание production SQLite

- [ ] Этот этап начинается только после отдельного owner approval и нового rollback-ready плана.
- [ ] Создать настоящий read-only inspect path. Обнаруженная команда `db:prod:status` не должна использоваться как read-only доказательство, если внутри выполняются pull/build или другие mutation.
- [ ] Получить fresh backup receipt и окно остановки writes.
- [ ] Использовать `VACUUM INTO` в новый файл, а не in-place VACUUM существующего файла.
- [ ] Проверить candidate: `PRAGMA quick_check`, schema/user_version, project/saved-state/table counts, hashes critical rows и sample saved workspace Load.
- [ ] Выполнить atomic swap только после checks, сохранив старый файл как rollback copy; затем health/API/sample Load/read-back.
- [ ] Триггер отката: любой mismatch, corrupt check, missing project/save, unexpected file growth или API error. Откат — остановить writes и вернуть exact backup file.

### Этап 7. Capacity decision только по остаточным измерениям

- [ ] Если после application fix и безопасной DB compaction production не выполняет AC-6–AC-10, измерить CPU steal/contention, RSS/swap и соседние контейнеры в тот же canary window.
- [ ] Выбрать минимальное operational решение: зарезервировать Gantt CPU/RAM/headroom либо перенести его на отдельную capacity. Простые quota на перегруженном `2 vCPU` host не считать доказанным исправлением.
- [ ] Acceptance: normal canary без swap, устойчивый CPU headroom и выполненные p95 budgets.
- [ ] Любое изменение capacity — отдельная state-changing ops-задача с owner approval и rollback.

## Почему не делать storage v3 сразу

- Текущий retention ограничивает число snapshot; self-contained workspace `v3` уже является проверенным safety/restore контрактом.
- Content-addressed/deduplicated/compressed-at-rest storage потребует migration, versioning, backup/restore и новую failure surface.
- Измерения уже показывают устранимые повторы выше storage: двойной envelope, четыре Save request, browser pretty stringify, N+1 export, root render и CPU-heavy compression.
- Storage redesign разрешён только как новый план, если после этапов 0–7 сохраняется доказанный SLO gap.

## Ограничения

- Не менять и не удалять реальные production snapshots, project state, baselines или пользовательские данные.
- Не печатать credentials, connection strings, session cookies, project payload или персональные данные в logs/evidence.
- Не ослаблять workspace validation, JSON safety, retention, archived-project и write acknowledgment contracts.
- Не выполнять широкую декомпозицию `page.tsx`; extraction ограничена saved-state boundary.
- Не менять видимый интерфейс без interactive design-review gate.
- Не использовать модельное мнение как доказательство: только tests, benchmarks, browser trace и authoritative production read-back.

## Карта выполнения

- **Классификация:** `nontrivial`.
- **Delegation Authorization Gate:** implementation delegation `FAIL`; обязательный read-only review exception активирован инструкцией `bmad-quick-dev` step 4.
- **Triviality Gate:** `FAIL` — меняются UI/API/core/ops contracts, есть production safety и cross-module integration.
- **Delegation Eligibility Gate:** не активируется для implementation work; три review-роли получили только ограниченный diff/read-only scope.
- **Режим:** `single` для реализации + три обязательных независимых read-only reviewer.
- **Обоснование:** общий contract и shared files реализует один root owner; review topology задана выбранным BMAD workflow.
- **Root owner:** `/root` отвечает за root cause, systemic fix, integration, QA claims, live action approval/read-back и rollback.
- **Максимум одновременно активных subagents:** `3`, только review.
- **Максимальная глубина:** `1`.
- **Ожидаемый эффект:** минимизация contract drift и production risk; coordination не окупается без явного owner request.
- **Ожидаемое влияние на total usage:** экономия не заявляется без evidence.
- **Fallback:** если владелец явно авторизует параллельных агентов, повторно пройти eligibility/file-ownership gates до delegation.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W0 | Fixture, baseline, SLO guards | root | plan approval | perf fixtures/tests | exact write scope | воспроизводимый regression | до application code |
| W1 | Raw Load/Download + compression | root | W0 | db/routes/index/api tests | exact write scope | contracts + perf | после targeted QA |
| W2 | One-request Save + bulk export | root | W1 | db/routes/api/page tests | exact write scope | `4 -> 1`, deep-equal workspace | после targeted QA |
| W3 | Saved-state UI isolation | root | W2 | controller/page/component/e2e | exact write scope | browser oracle | после targeted QA |
| W4 | Integration/conveyor/deploy | root | W0–W3 | task state + allowed ops | full QA/read-back | перед/после deploy |
| W5 | DB/capacity maintenance | root | W4 + separate approval | exact production assets | backup/receipts/SLO | отдельная задача |

### Последовательные этапы одного владельца

- Contract сначала доказывается tests, затем route/db/client changes интегрируются одним writer.
- UI extraction начинается только после стабильного API seam.
- Live production actions выполняются последовательно: app deploy -> canary/read-back -> отдельное DB approval/maintenance -> повторная оценка capacity.
- Commit, publication proof и cleanup выполняются штатным task conveyor после полного QA.

## План QA

### Матрица сценариев

- [x] Исходный сценарий: открыть dialog, Save, Load, Download на 13–15 MB workspace.
- [x] Пустой новый проект и workspace без artifacts.
- [x] 20 обычных сохранений: новый Save детерминированно заменяет самое старое.
- [x] 10 закреплённых: pin boundary и owner confirmation flow не изменены.
- [x] Archived project: Save/capture запрещён с прежней actionable ошибкой.
- [x] Corrupt/empty saved payload: raw route не утечёт body и вернёт `SAVED_STATE_PAYLOAD_INVALID`.
- [x] Unicode/quotes/slashes/CRLF в имени download: безопасный header и валидное имя файла.
- [x] Principal-scoped viewState: другой principal не получает чужие view preferences.
- [x] Legacy saved payload и current workspace `v3` загружаются по прежней restore policy.
- [x] `/api/*` и `/gant/api/*` route parity.
- [x] Browser desktop + `390px`: current markup/copy/layout, focus/close, no overflow/console errors.
- [ ] Production QA-managed canary и exact cleanup без пользовательских данных.

Проверка UX/Safety правил:
- [x] Краткое объяснение перед созданием плана зафиксировано в чате.
- [x] Перед каждым implementation batch дано краткое объяснение изменений и причины.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные не раскрыты; production identifiers/data payload не внесены в план.
- [x] Реализация выполнена surgical diff без удаления существующей функциональности.
- [x] Удаление пользовательских данных/функционала не выполнялось.
- [x] После каждого logical batch запущен релевантный deterministic check.
- [x] Real-browser oracle сохранён; production implementation read-back отложен до отдельного rollout approval.

## Риски и откат

- Риск: новый raw route нарушит compatibility. Мера: legacy route остаётся, новый client защищён contracts; rollback — переключить client обратно.
- Риск: gzip level 1 даст больше network bytes, чем Brotli. Мера: сравнивать wall time/CPU/bytes на 13–15 MB fixture; profile применяется локально, trigger rollback — AC-8 не выполнен.
- Риск: capture partial failure сохранит live state, но не snapshot. Мера: явный error code + acknowledgment details + contract test; это не маскируется как success.
- Риск: bulk queries изменят order/artifacts. Мера: deep-equal old/new export fixture и deterministic order asserts.
- Риск: UI extraction вызовет state/focus regression. Мера: existing markup unchanged, component tests и real-browser oracle.
- Риск: shared host останется bottleneck. Мера: сначала измерить application result; затем отдельная capacity-задача по фактам.
- Риск: SQLite compaction повредит данные. Мера: только `VACUUM INTO`, backup, offline verification, atomic swap и rollback copy; никаких in-place действий.
- Стратегия выкатки: backward-compatible endpoints -> client switch -> UI isolation -> full QA -> app-only deploy -> QA canary -> passive observation -> отдельные DB/capacity gates.
- Триггер application rollback: data/route mismatch, new 5xx, broken restore, invalid download, p95 хуже baseline или console/runtime regression.
- Шаги application rollback: вернуть предыдущий frontend/backend SHA, проверить legacy endpoints, health и exact DB count/mtime; application task не имеет schema migration, поэтому DB rollback не нужен.

Подтверждение:
- [ ] Не требуется
- [ ] Ожидает подтверждения реализации
- [x] Подтверждено пользователем
Подтвердил: владелец продукта сообщением «делай»
Подтверждено в: текущем Codex-чате, 2026-08-10

Лог выполнения:
- [x] Начато: 2026-08-10 16:12
- [x] Завершено: 2026-08-11 10:43

Implementation decisions:
- 2026-08-10: current `origin/main` уже формирует workspace `version: 3`. Исправление сохраняет текущий `v3` и legacy restore; ссылки плана на `v2` означают запрет schema redesign/downgrade, а не требование вернуть старую версию.
- 2026-08-10: прежняя семантика открытия диалога сохранена — catalog загружается до показа; ускорение достигнуто локальным controller state, а не новым loading-state.
- 2026-08-10: Download сохраняет прежнюю кнопку/busy/error-семантику через лёгкий `HEAD`-preflight, затем запускает прямой attachment без Blob/parse в React.
- 2026-08-10: browser round-trip hash исключает только вычисляемые CPM-поля и нормализует порядок тех же 70 reporting periods; содержимое периодов и остальные данные сравниваются строго.

## Stop conditions

- Нужна видимая UI/interaction change — сначала task-scoped interactive design review.
- Нужна смена workspace schema/storage model, retention или write conflict semantics — отдельное product decision.
- Любая production DB mutation, cleanup, compaction или capacity change — fresh read-only inventory, rollback plan и явное owner approval.
- Fixture не воспроизводит наблюдаемую амплификацию либо новый route не проходит deep-equal restore — не продолжать rollout, вернуться к root-cause profiling.
- После исчерпания retryable QA chunk остаётся flake/infra blocker — следовать conveyor classification, не обходить gate.
- Production canary требует реальных пользовательских данных/сохранений — остановиться и создать изолированный QA-managed target.

## Фактические результаты

### Автоматические проверки

- `npm run qa:contracts`: PASS, `177/177` backend contracts, включая финальный frontend/backend date-parity guard.
- `npm run qa:perf:critical`: PASS, `5/5` frontend perf + `3/3` backend saved-state perf; payload `13,569,839 B`, backend export p95 `146.4 ms`, полный SQLite capture + named save + raw load `528.5 ms`.
- `npm run qa:agent`: PASS; lint, typecheck, `197` test files passed (`2` skipped), `1184` tests passed (`4` skipped), production build passed.
- `npm run task:qa:agent -- --preview-mode restart`: PASS; regular Chromium smoke `27 passed`, `3 skipped`, затем отдельный saved-state production-shape smoke `1/1` за `4.4 min`; task preview подготовлен на `http://localhost:3444/gant`, backend health — `http://localhost:4444/api/health`.
- Browser budgets: shell p95 `25.6 ms`, catalog p95 `2.7 ms`, Save p95 `1115.1 ms`, Load p95 `462.6 ms`, Download p95 `118.1 ms`; desktop/import/`390px` flow прошёл.
- Browser data oracle: strict persisted-state hash, scenarios/baselines/period/PM IDs, direct download и file import совпали; console/runtime errors отсутствуют.
- Дополнительные регрессионные guards закрыли stale full-state capture, personal/top-level и nested collapse, невозможные business dates, malformed `actualDaily` и historical fact без completion events; targeted frontend/backend checks и финальный blind review — PASS.

### Ручные проверки

- Три обязательных BMAD review-слоя выполнены; все saved-state patch findings закрыты tests/code либо классифицированы как pre-existing defer.
- Production после реализации не изменялся: deploy, canary, DB compaction, cleanup и capacity mutation не выполнялись.
- Codex applicability check: governance rules не менялись; новых обязательных правил только в `.cursorrules` нет.

Итог:
- Локальный saved-state application fix реализован и доказан целевыми contracts/perf/browser checks.
- Общий task preview/finish больше не заблокирован: весь объединённый working-tree snapshot прошёл deterministic и real-browser gates.
- Production rollout не выполнялся; приложение готово к штатной публикации в `main`, после которой deploy/read-back/canary остаются отдельной явной командой владельца.

Критерии готовности плана:
- [x] Шаги воспроизведения и фактические измерения зафиксированы.
- [x] Класс дефекта, инвариант, systemic seams и TRIZ resolution определены.
- [x] Локальные и production SLO разделены.
- [x] Test-first implementation batches и проверки после каждого batch описаны.
- [x] Production rollout, DB/capacity approval gates и rollback описаны.
- [x] Self-review и git diff выполнены.

Изменённые файлы saved-state scope:
- `backend/src/db.js`
- `backend/src/index.js`
- `backend/src/routes/snapshots.js`
- `backend/tests/contracts/response-compression.test.mjs`
- `backend/tests/contracts/saved-state-performance.test.mjs`
- `backend/tests/contracts/saved-state-routes.test.mjs`
- `package.json`
- `scripts/package-scripts.test.ts`
- `scripts/qa-e2e-isolated.mjs`
- `scripts/qa-e2e-isolated.test.ts`
- `src/app/_components/SavedStatesDialogController.tsx`
- `src/app/page.budget-ui.test.ts`
- `src/app/page.performance.test.ts`
- `src/app/page.tsx`
- `src/lib/api.httpMethodFallback.test.ts`
- `src/lib/api.savedStates.test.ts`
- `src/lib/api.snapshotSerialization.test.ts`
- `src/lib/api.ts`
- `src/lib/perf/savedState.performance.test.ts`
- `tests/e2e/saved-state-performance.spec.ts`
- `tests/fixtures/saved-state-performance.ts`
- `plans/2026-08-10-1554-saved-state-performance-recovery.md`
