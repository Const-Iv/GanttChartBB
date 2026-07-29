# Персональное подключение Time Doctor API — план реализации

> **Для agentic workers:** REQUIRED SUB-SKILL: использовать `superpowers:executing-plans` для последовательного выполнения этого плана. Шаги отслеживаются чекбоксами `- [ ]`.

**Goal:** дать каждому авторизованному пользователю GanttBB собственное безопасное подключение Time Doctor API без обязательного локального companion.

**Architecture:** официальный Time Doctor legacy JWT передаётся один раз по защищённому GanttBB API, проверяется и хранится в SQLite только как AES-256-GCM envelope, привязанный к `req.auth.username`. Backend использует вынесенный общий Time Doctor adapter для каталога и отчёта, а frontend сохраняет существующий `virtual CSV -> timeDoctorImportPlanner -> preview/finalize` контур.

**Tech Stack:** Next.js, React, TypeScript, Express, Node.js CommonJS, `node:crypto`, better-sqlite3, Vitest, Node test runner, Playwright smoke.

---

Название задачи: Персональное подключение Time Doctor API
Тип задачи: feature
Дата создания: 2026-07-29 15:36

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

## Коротко

- Пользователь подключает собственный Time Doctor API-токен внутри GanttBB и импортирует доступные ему проекты без установки companion на Mac.

## Связь с charter проекта

- Задача сохраняет единый контур плановых и фактических данных и усиливает критерий успеха charter: frontend, backend и SQLite используют один проверяемый контракт без потери данных.
- Интеграция остаётся adapter-границей GanttBB и не превращает продукт в менеджер паролей или замену Time Doctor.

## Цель

- Устранить подтверждённую production-зависимость от `http://127.0.0.1:47831`, сохранив приватность токена и весь существующий импортный planner/finalize-контур.

## Контекст

### Как работает сейчас

- Production frontend вызывает локальный companion.
- Воспроизведённый запрос `GET http://127.0.0.1:47831/catalog` завершился `net::ERR_CONNECTION_REFUSED`.
- Capability status на Mac: `disabled_unverified`; LaunchAgent отсутствует.
- Текущий shared adapter уже умеет валидировать каталог, права, даты, таймзоны, worklog, размер отчёта и нормализовать строки.

### Проблема

- Функция требует отдельной установки и Keychain-записи на каждом Mac, поэтому не работает сразу у произвольного пользователя веб-приложения.

### Где и кем используется результат

- Авторизованный руководитель или менеджер проекта открывает Budget → `Connect Time Doctor`, подключает собственный API-доступ и загружает фактическое время.

## Job Story

Когда мне нужно загрузить фактическое время команды, я хочу один раз подключить свой Time Doctor API-токен и затем выбирать проект и период прямо в GanttBB, чтобы импортировать доступные мне данные без установки companion и без передачи доступа другим пользователям.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| `Docs/superpowers/specs/2026-07-29-time-doctor-personal-api-design.md` | Одобренный продуктовый и security-контракт | подтверждено |
| `scripts/time-doctor-companion-lib.mjs` | Проверенный Time Doctor API client/catalog/report adapter | подтверждено baseline tests |
| `backend/src/auth.js` | Канонический principal `req.auth.username` | подтверждено |
| `backend/src/db.js` | Migration registry и SQLite persistence | подтверждено |
| `src/app/page.tsx`, `TimeDoctorConnectDialog.tsx` | Текущий UI и planner handoff | подтверждено browser reproduction |
| Официальный Time Doctor API | Legacy JWT, Premium/API permission boundary | подтверждено документацией |

## Допущения и неизвестные данные

- Первый этап поддерживает только legacy JWT; Auth v2 refresh/Google/SSO не входят в scope.
- Production encryption key будет добавлен отдельным секретным activation/deploy-шагом; в этой задаче реальный ключ не создаётся и не печатается.
- Backend auth должен быть включён: при `AUTH_ENABLED=0` персональный integration API отвечает fail-closed.
- Реальный Time Doctor токен не нужен для deterministic QA; browser smoke использует QA mock на backend boundary.

## Ожидаемый результат

1. Неподключённый пользователь вводит токен и получает доступный ему каталог.
2. Backend хранит токен только как versioned authenticated-encryption envelope и никогда не возвращает его.
3. Каталог/отчёт используют текущий shared Time Doctor adapter и существующий frontend planner.
4. Пользователи изолированы по серверно подтверждённому principal.
5. Можно безопасно заменить или удалить подключение.

## Критерии приёмки

- **AC-1.** Валидный личный JWT подключается без companion, после повторного открытия виден только безопасный status.
- **AC-2.** Невалидный новый JWT не заменяет рабочую запись; `401/403` дают состояние переподключения.
- **AC-3.** Пользователь B не может прочитать, заменить, удалить или использовать запись пользователя A.
- **AC-4.** Токен отсутствует в URL, response JSON, project state, browser storage, error text и logs.
- **AC-5.** `/api/*` и `/gant/api/*` имеют одинаковый contract.
- **AC-6.** Отчёт продолжает входить в существующий `timeDoctorImportPlanner` без второго импортёра.
- **AC-7.** Новая миграция не изменяет старые migration ids и не применяется автоматически в production.
- **AC-8.** Existing CSV import и legacy companion tests остаются зелёными.

## Метрика успеха

- 100% acceptance checks и browser critical points проходят; critical security/privacy failures = 0; targeted baseline и `qa:agent` проходят.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1/2 | crypto/service/API contract tests | valid save; invalid replacement atomic | test output |
| AC-3/4 | two-session contract + redaction assertions | isolation; token absent | test output |
| AC-5 | route parity contract | equal status/body shape | test output |
| AC-6/8 | Vitest + existing API source tests | virtual CSV/planner and companion PASS | test output |
| AC-7 | migration test + status CLI | new pending id; manual-only production policy | test output/status |
| UI | task preview browser oracle | connect/catalog/report/reopen/replace/disconnect | ignored browser artifacts |

## Eval spec

**Применимо:** нет

- Причина: задача не меняет Plan mode, assistant/agent behavior, governance, conversational commands или TRIZ decision policy.

## Echo-test

**Применимо:** нет

- Причина: корневой Time Doctor API adapter уже реализован, имеет baseline tests и использовался companion-контуром; задача меняет transport/credential ownership, а не вводит неизвестную интеграцию.

## Ограничения

- Не использовать пароли, TOTP, Google/SSO или browser automation как production auth path.
- Не хранить и не печатать реальные токены/ключи.
- Не применять production migration, не deploy и не удалять companion в этой задаче.
- Не менять существующий CSV/planner/finalize contract.
- Не редактировать старые migration ids.

## Техническая часть

### Definition of Done

- [x] Цель пользователя достигнута в browser oracle.
- [x] Crypto, DB, service, route parity, frontend и planner checks прошли.
- [x] `npm run qa:agent` прошёл.
- [x] Browser oracle выполнен в isolated task QA без реальных секретов.
- [x] Codex applicability check записан в QA results.
- [x] Остаточные риски и production activation gates записаны.

Область:
- `ui`, `api`, `core`; security-sensitive credential persistence и SQLite migration.

Вне scope:
- Auth v2 refresh rotation, пароль/2FA, production migration/deploy, удаление companion.

Класс дефекта / системный риск:
- capability ownership mismatch: локальный operator credential был ошибочно принят за универсальное web-подключение.

Инвариант:
- integration credential принадлежит только authenticated principal, доступен в plaintext только внутри server adapter call и не покидает backend.

Общий seam / точка системного исправления:
- общий Time Doctor adapter + персональный backend connection service; frontend planner остаётся неизменным.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого завершённого логического change batch выполнена релевантная проверка.
- [ ] Цикл остановлен только по Definition of Done или stop condition.

## STAR + profile data + repo-RAG

- **Situation:** production dialog стабильно получает `ERR_CONNECTION_REFUSED` от loopback companion.
- **Task:** сделать подключение персональным и web-доступным без ослабления secret isolation.
- **Action:** вынести общий adapter, добавить authenticated encryption, principal-scoped persistence/API и трёхсостоянийный UI.
- **Result:** доказывается tests + preview browser oracle; до реализации не заявляется.
- **Profile data:** `src/app/page.tsx` — крупный UI seam, поэтому новые transport types/client остаются в отдельном модуле; `backend/src/db.js` — migration registry/hot path, поэтому в нём только DDL и четыре узкие CRUD-функции, без unrelated refactor.
- **Repo-RAG:** найден исторический companion-контур и повторные Time Doctor import cases; исправление сохраняет `timeDoctorImportPlanner` и manual migration policy.

## TRIZ-проход

- Полезный результат: универсальное персональное подключение.
- Нежелательный эффект: серверное хранение повышает риск утечки токена.
- Нельзя ухудшить: tenant isolation, planner parity, production migration safety.
- Противоречие: токен должен быть доступен backend во время обращения к Time Doctor и недоступен browser/logs/SQLite plaintext во всё остальное время.
- Решение: separation in time/structure — HTTPS session+origin write один раз, AES-256-GCM at rest, request-scoped decrypt, shared adapter, response redaction.
- Использованные ресурсы: существующая Gantt session identity, SQLite migration registry, `node:crypto`, current Time Doctor adapter и planner.
- Проверка нового вреда: wrong key/auth-off/malformed envelope fail closed; invalid replacement atomic; no real secrets in QA.

## Complexity optimizer

- Read-only scanner выполнен с исключением generated/low-signal путей.
- Leads в legacy `backend/src/db.js` не относятся к новому O(1) principal lookup; unrelated optimization отклонена.
- Новый persistence path использует `PRIMARY KEY(username_key)` и один prepared lookup/upsert/delete без N+1.
- Каталог сохраняет существующую bounded parallel company loading; report сохраняет range/row limits.
- Файлы аудитом не изменены.

## Stop conditions

- [ ] Требуется реальный production secret или Time Doctor token.
- [ ] Требуется применить production migration/deploy.
- [ ] Baseline/infra blocker вне scope не позволяет выполнить QA/browser.
- [ ] Возникла несовместимость official API, меняющая одобренный auth model.
- [ ] Merge/conflict требует человеческого выбора.

## UI browser oracle

- UI impact: yes
- Пользовательский flow: Budget → Connect → token → catalog → project/date → report → existing preview → reopen → replace/disconnect.
- Ожидаемый видимый результат: три состояния `Не подключено`, `Подключено`, `Требуется переподключение`; токен после сохранения не показывается.
- Данные/state: QA-managed mock token and isolated DB, пользователи A/B.
- Проверить: modal visibility/clickability, focus trap/Escape/backdrop, close while loading, network/console, token absence in DOM/URL/storage/responses.
- Browser evidence source: isolated Playwright task preview + in-app browser only if useful for final visual read-back.
- URL/base URL: взять из `npm run task:qa:agent`.
- Итог browser oracle: ожидает выполнения.

## Карта выполнения

- **Классификация:** `nontrivial`
- **Triviality Gate:** FAIL 2/3/4/5/6/7 — multi-zone public contract, privacy boundary, migration, browser oracle и несколько зависимых batches.
- **Режим:** `sequential`
- **Обоснование:** crypto, migration, API и UI зависят от одного evolving contract; shared seams требуют одного writer.
- **Root owner:** `/root`
- **Максимум одновременно активных subagents:** `0`
- **Максимальная глубина:** `0`
- **Ожидаемый эффект:** непрерывная contract/security reasoning chain без overlapping writers.
- **Ожидаемое влияние на total usage:** дополнительного multi-agent usage нет; экономия не заявляется.
- **Fallback:** при крупном независимом read-only blocker продолжить single/sequential; самостоятельный subagent запуск запрещён текущим режимом.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Shared TD adapter extraction | root | baseline | `backend/src/timeDoctorApi.js`, companion lib/tests | exact write | existing tests PASS | adapter stable |
| W2 | Crypto + persistence | root | W1 contract | crypto, `db.js`, migration tests | exact write | focused tests PASS | stored envelope stable |
| W3 | Service + protected routes | root | W1/W2 | service/router/index/contracts | exact write | two-user/parity PASS | API stable |
| W4 | Frontend client + dialog/page | root | W3 | API client, dialog, page, UI tests | exact write | Vitest/typecheck PASS | UI stable |
| W5 | Browser + full QA | root | W1-W4 | E2E/ignored artifacts/plan results | exact write/runtime | oracle + qa PASS | completion |

### Последовательные этапы одного владельца

- Зафиксировать shared adapter contract до persistence/API.
- Зафиксировать crypto envelope и schema до route/UI.
- Интегрировать UI только после API contract tests.
- Выполнить runtime preview/browser после deterministic checks.
- Не выполнять merge/publish/deploy/cleanup без отдельной conveyor-команды.

## Шаги реализации

### Task 1: Вынести общий Time Doctor API adapter

**Files:**
- Create: `backend/src/timeDoctorApi.js`
- Modify: `scripts/time-doctor-companion-lib.mjs`
- Test: `scripts/time-doctor-companion.test.ts`

- [x] Написать/адаптировать failing contract test, который импортирует общий backend adapter и подтверждает legacy JWT header без вывода токена.
- [x] Запустить failing test до создания модуля; получен ожидаемый `MODULE_NOT_FOUND`.
- [x] Перенести `CompanionError`, API client, catalog/report/date normalization в CommonJS module с экспортами:

```js
module.exports = {
  TimeDoctorApiError,
  createTimeDoctorApiClient,
  loadTimeDoctorCatalog,
  loadTimeDoctorReport,
  MAX_REPORT_DAYS,
  MAX_REPORT_ROWS,
};
```

- [x] Оставить в companion lib Keychain read и ESM re-export/adaptation; не дублировать API алгоритм.
- [x] Повторить companion + API source tests: `1` Node contract test и `26` Vitest tests PASS; `git diff --check` PASS.

### Task 2: Добавить authenticated-encryption envelope

**Files:**
- Create: `backend/src/timeDoctorCredentialCrypto.js`
- Create: `backend/tests/contracts/time-doctor-credential-crypto.test.mjs`

- [x] Написать failing tests: round-trip, разные IV, wrong key, damaged tag, missing/invalid base64 key, token redaction.
- [x] Запустить `node --test backend/tests/contracts/time-doctor-credential-crypto.test.mjs`; получен ожидаемый FAIL module-not-found.
- [x] Реализовать минимальный API:

```js
const createTimeDoctorCredentialCrypto = ({ encodedKey }) => ({
  encrypt(token) {},
  decrypt(envelope) {},
});
```

- [x] Формат envelope: `{ version: 1, ciphertext, iv, tag }`, все binary поля base64; key — ровно 32 decoded bytes.
- [x] Запустить crypto tests: 4/4 PASS; `node --check` и `git diff --check` PASS.

### Task 3: Добавить migration и principal-scoped persistence

**Files:**
- Modify: `backend/src/db.js`
- Modify: `backend/tests/contracts/db-migrations.test.mjs`
- Create: `backend/tests/contracts/time-doctor-connection-store.test.mjs`

- [x] Добавить failing migration assertion для `20260729_time_doctor_connections` и колонок `username_key`, `envelope_json`, `auth_type`, `account_label`, timestamps/status.
- [x] Добавить failing store tests для normalized principal lookup, atomic upsert и exact-owner delete.
- [x] Запустить оба Node test файла; получены ожидаемые FAIL: migration отсутствует, CRUD не экспортирован.
- [x] Добавить новый migration id без изменения прежних ids и индексированный schema:

```sql
CREATE TABLE IF NOT EXISTS time_doctor_connections (
  username_key TEXT PRIMARY KEY,
  envelope_json TEXT NOT NULL,
  auth_type TEXT NOT NULL,
  account_label TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_verified_at TEXT NOT NULL,
  reconnect_required INTEGER NOT NULL DEFAULT 0
);
```

- [x] Экспортировать узкие `get/upsert/delete/markReconnectRequired` функции; raw database handle не экспортирован.
- [x] Запустить migration/store/crypto/adapter tests: 11/11 PASS; `git diff --check` PASS.

### Task 4: Добавить connection service и protected route parity

**Files:**
- Create: `backend/src/timeDoctorConnectionService.js`
- Create: `backend/src/routes/timeDoctor.js`
- Modify: `backend/src/index.js`
- Modify: `backend/docker-compose.yml`
- Modify: `backend/.env.example`
- Modify: `DEPLOY.md`
- Create: `backend/tests/contracts/time-doctor-routes.test.mjs`
- Modify: `backend/tests/contracts/route-parity.test.mjs`

- [x] Написать failing tests для auth-off fail-closed, two-user isolation, valid connect, invalid replacement atomicity, redaction, catalog/report selectors, reconnect status, disconnect и обоих prefixes.
- [x] Запустить route/service tests; получены ожидаемые FAIL route-not-found и module-not-found.
- [x] Реализовать service methods `getStatus`, `connect`, `disconnect`, `loadCatalog`, `loadReport`, принимающие только server principal.
- [x] Реализовать router endpoints `GET/PUT/DELETE connection`, `GET catalog`, `POST report` с safe `{ error: { code, message } }`.
- [x] Dependency-inject service через `createApp`; production default читает `TIME_DOCTOR_CREDENTIALS_KEY_BASE64` только на operation path.
- [x] Добавить env template/compose pass-through без реального значения и deployment activation note.
- [x] Запустить adapter/crypto/store/service/route/parity/auth/body-limit/migration tests: 45/45 PASS; внутренние errors дополнительно redacted.

### Task 5: Добавить typed frontend server client

**Files:**
- Create: `src/lib/timeDoctorConnection.ts`
- Create: `src/lib/timeDoctorConnection.test.ts`
- Modify: `src/lib/api.ts`

- [x] Написать failing tests для status/connect/catalog/report/disconnect, credentials include, selector body и safe error mapping.
- [x] Запустить client test; получен ожидаемый FAIL module-not-found.
- [x] Экспортировать из `api.ts` только общий authenticated fetch/base URL helper, необходимый integration client.
- [x] Реализовать typed client без token persistence и без логирования response bodies.
- [x] Запустить frontend client + existing API source tests: 16/16 PASS; typecheck PASS.

### Task 6: Перевести dialog/page на персональное подключение

**Files:**
- Modify: `src/app/_components/TimeDoctorConnectDialog.tsx`
- Create: `src/app/_components/TimeDoctorConnectDialog.test.tsx`
- Modify: `src/app/page.tsx`
- Modify: `src/lib/timeDoctorCompanion.test.ts`

- [x] Написать failing SSR markup tests для `disconnected`, `connected`, `reconnect_required`, token field masking и replace/disconnect controls; focus/close interactions оставить browser oracle.
- [x] Запустить component test; после исправления repo test glob получены 3 ожидаемых markup FAIL.
- [x] Добавить connection state/token input/actions в dialog, сохранив project/date controls и accessibility; token очищается после успешного connect.
- [x] Заменить page transport calls на server client; stale catalog invalidation и current planner handoff сохранены.
- [x] Legacy companion client оставить без удаления, но production button больше не вызывает loopback.
- [x] Запустить component/client/API source tests (19/19), service/route tests (9/9), `typecheck`, `lint`, `git diff --check`: PASS.

### Task 7: Расширить E2E и выполнить финальный Goal Loop

**Files:**
- Modify: `tests/e2e/pr-smoke.spec.ts`
- Modify: `plans/2026-07-29-1536-time-doctor-personal-api.md`
- Runtime only: `.agent-optimization/outputs/browser-oracles/20260729-time-doctor-personal-api/`

- [x] Перевести старый loopback smoke на backend API mock и добавить connect/reopen/invalid replace/disconnect.
- [x] Добавить numbered artifact plan для critical points и token absence assertions.
- [x] Запустить targeted E2E через isolated task QA; после двух browser-discovered race/focus fixes получен PASS.
- [x] Запустить полный `npm run qa:agent`; task regressions отсутствуют.
- [x] Выполнить Codex applicability check: mandatory rules остаются в `AGENTS.md`/`.memory-bank/*`, `.cursorrules` не является единственным источником.
- [x] Записать QA results, browser URL/evidence, changed files, TRIZ-вклад, migration activation gates и final status в этот plan.

## План для агента

- Контекст реализации: approved design document, current task branch, clean baseline 13 Vitest + 28 backend contracts.
- Порядок действий: Task 1 → 2 → 3 → 4 → 5 → 6 → 7; после каждого task — ближайший deterministic check.
- Технические ограничения: один writer; built-in crypto; no secrets; migration new id; route parity; existing planner; no production actions.

## План QA

### Baseline до изменений

- [x] `npm run task:test -- src/lib/timeDoctorCompanion.test.ts src/lib/import/timeDoctorApiSource.test.ts --run` — 13/13 PASS.
- [x] `node --test backend/tests/contracts/auth.test.mjs backend/tests/contracts/db-migrations.test.mjs backend/tests/contracts/route-parity.test.mjs backend/tests/contracts/request-body-limit.test.mjs` — 28/28 PASS.

### Автоматические проверки

- [x] Crypto contract.
- [x] Migration/store contract.
- [x] Time Doctor service/routes + parity/auth/body limits.
- [x] Frontend client/dialog/API source/import seam.
- [x] Typecheck, lint, build.
- [x] `npm run qa:agent`.

Ручные проверки:

- [x] Task-scoped browser oracle по 8 critical points.
- [x] Token absence in DOM после сохранения, URL, storage и responses; secret scan PASS.
- [x] Preview frontend/backend exact URLs записаны.

Смежные варианты для регрессии:

- [x] Legacy CSV import.
- [x] Legacy companion tests.
- [x] Auth-off local runtime fail-closed только для personal integration.
- [x] Wrong key/corrupted envelope не повреждают запись.
- [x] Multiple companies and timezone/date validation.

Ожидаемые результаты:

- [x] Ни одного plaintext secret artifact.
- [x] Один canonical Time Doctor adapter и один planner/finalize seam.
- [x] Все deterministic/browser gates PASS.

## QA results

- `task:qa:agent`: PASS; lint, typecheck, 154 Vitest files (`928` PASS, `2` skipped), production build PASS.
- Полный isolated PR smoke: `21` PASS, `5` штатно skipped; персональный Time Doctor flow включён и PASS.
- Финальный targeted browser oracle: Chromium, `http://127.0.0.1:53729`, backend `http://127.0.0.1:53730`, `1/1` PASS.
- Task preview: frontend `http://localhost:3127/gant`, backend health `http://localhost:4127/api/health`.
- Backend contracts: `97/97` PASS.
- Security gate: secret scan PASS; dependency audit high=`0`, critical=`0`.
- Critical coverage: schedule `82.16%`, scenarios metrics `86.98%`, resource schedule `89.63%`, segments `92.24%`; PASS.
- Critical perf: `2/2` PASS.
- `git diff --check`: PASS после нормализации preview-only `tsconfig` drift и trailing blank line runtime TRIZ entry.
- Codex applicability: новые/изменённые mandatory rules отсутствуют; `AGENTS.md`/`.memory-bank/*` остаются SSOT, `.cursorrules` не менялся.

## Browser evidence

- Gitignored plan/action evidence: `.agent-optimization/outputs/browser-oracles/20260729-time-doctor-personal-api/plan.md`.
- Проверены: focus, Escape/reopen, masked input, valid connect, invalid atomic replacement, disconnect/reconnect, catalog/report, existing preview, token absence after save.
- Реальные Time Doctor credentials не использовались.

## Изменённые файлы

- Backend: `backend/src/timeDoctorApi.js`, `backend/src/timeDoctorCredentialCrypto.js`, `backend/src/timeDoctorConnectionService.js`, `backend/src/routes/timeDoctor.js`, `backend/src/db.js`, `backend/src/index.js`.
- Backend contracts/config: новые Time Doctor contract tests, migration/parity tests, `backend/.env.example`, `backend/docker-compose.yml`, `DEPLOY.md`.
- Frontend: `src/lib/timeDoctorConnection.ts`, `src/lib/api.ts`, `TimeDoctorConnectDialog.tsx`, `src/app/page.tsx` и focused tests.
- Совместимость: `scripts/time-doctor-companion-lib.mjs` теперь использует общий backend adapter; legacy companion остаётся доступным.
- Browser: `tests/e2e/pr-smoke.spec.ts`; ignored oracle artifact.

## TRIZ-вклад

- Separation in time/structure реализована: plaintext существует только в request-scoped backend operation, а at-rest состояние — AES-256-GCM envelope по authenticated principal.
- Один shared adapter устраняет расхождение companion/server transport; planner/finalize не дублирован.
- Browser QA дополнительно выявил и устранил два state-race дефекта: focus до появления token input и конфликт request-id между status/catalog.

## Production activation gates

- Не выполнены в этой задаче: production deploy, production migration и создание/установка реального encryption key.
- Перед активацией обязательны backup/status, ручная миграция `20260729_time_doctor_connections`, безопасная установка стабильного `TIME_DOCTOR_CREDENTIALS_KEY_BASE64` (ровно 32 decoded bytes), backend restart и live read-back.
- Потеря/замена encryption key требует переподключения пользователей; удаление encrypted rows не выполнялось.

Финальный статус: реализация и QA завершены в task worktree; commit/publish/merge/deploy/cleanup ожидают отдельной conveyor-команды владельца.

Проверка UX/Safety правил:

- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в плане отсутствуют.
- [x] Реальные чувствительные данные не читались и не раскрывались.
- [x] Diff-first формат соблюдается.
- [x] Удаление данных/функционала не выполнялось.

## Риски и откат

- Риски: неверная конфигурация encryption key, pending production migration, token leakage через error/log, principal normalization mismatch, upstream rate limits, UI state race.
- Откат кода: отключить новые routes/UI feature и вернуть loopback transport, не удаляя таблицу и ciphertext.
- Откат данных: encrypted rows остаются неактивными; их удаление возможно только отдельной explicit data-cleanup операцией.
- Откат migration: DDL не откатывается автоматически; новая таблица изолирована и не меняет существующие project facts.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: владелец GanttBB
Подтверждено в: 2026-07-29, сообщение «согласован план - делай»
