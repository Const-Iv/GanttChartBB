Название фичи: Конфликты версий только для значимых данных
Тип плана: behavior-change
Дата создания: 2026-08-05 15:17

Статус продуктового плана:
- [ ] Не начато
- [ ] На согласовании
- [x] Согласовано
- [x] Выполнено и проверено

## Коротко

- Предупреждение «Конфликт версии» должно защищать общие бизнес-данные проекта, но не мешать сотрудникам независимо переключать вкладки, фильтры, сортировки и раскрывать строки.

## Связь с charter проекта

- GanttBB должен безопасно сохранять проект и не терять изменения, одновременно оставаясь рабочим инструментом для нескольких сотрудников.
- Изменение сохраняет главный инвариант charter: задачи, сроки, ресурсы, ставки, часы и выплаты нельзя молча перетирать устаревшей записью.
- Интерфейсное состояние не является бизнес-данными проекта и не должно блокировать параллельную работу.

## Цель

- Убрать ложные конфликты версий при параллельных изменениях интерфейса, сохранив строгую защиту значимых данных.

## Контекст

### Как работает сейчас

- Production-кейс от 05.08.2026: вкладка проекта была открыта с `viewRevision 743`, сервер успел перейти на `viewRevision 754`, после переключения интерфейса frontend получил `VIEW_REVISION_CONFLICT` и показал красную плашку «Конфликт версии».
- `projectRevision` и `viewRevision` уже разделены, но backend одинаково блокирует устаревшие записи обоих типов.
- В view-контур входят активная вкладка, фильтры, сортировки, ширины, выбранные аналитические параметры и collapse-состояния верхнеуровневых групп/эпиков.

### Почему изменение нужно сейчас

- Несколько сотрудников могут одновременно смотреть один проект. Их действия с интерфейсом не должны восприниматься как конкурирующее редактирование задач или ставок.

## Основная проблема

- **Кто:** руководители проектов и сотрудники, совместно работающие с одним проектом.
- **Ситуация:** один сотрудник оставил страницу открытой, пока другой менял только состояние интерфейса.
- **Что не получается:** при следующем переключении интерфейса появляется блокирующая плашка конфликта и требуется перезагрузка.
- **Последствие:** безопасный guard выглядит как потеря данных, прерывает работу и снижает доверие к автосохранению.

## JTBD

Когда несколько сотрудников параллельно просматривают один проект, каждый хочет свободно настраивать свой рабочий экран, чтобы работать без ложных конфликтов и при этом быть уверенным, что реальные изменения проекта защищены от перезаписи.

## Гипотеза

Если отделить политику сохранения интерфейсного состояния от строгого optimistic-lock бизнес-данных, то view-only действия перестанут вызывать красный конфликт, а устаревшие изменения задач, ставок и других общих сущностей продолжат безопасно отклоняться.

## Job Stories уровня фичи

### JS-1. Параллельная работа с интерфейсом

Когда другой сотрудник одновременно смотрит тот же проект, пользователь хочет переключать вкладки, фильтры и раскрытие строк без конфликта, чтобы интерфейс не блокировал его работу.

### JS-2. Защита значимых изменений

Когда два сотрудника меняют общие данные проекта из разных версий, пользователь хочет увидеть явный конфликт, чтобы более старая запись не перетёрла задачи, сроки, ставки, часы, выплаты или назначения.

## Пользовательские возможности

1. Сотрудник может менять интерфейс проекта параллельно с коллегами без красного предупреждения.
2. Сотрудник получает предупреждение, если его устаревшая запись действительно затрагивает общие бизнес-данные.
3. После перезагрузки выбранная модель интерфейсных предпочтений ведёт себя предсказуемо и не меняет бизнес-данные.

## Сценарии использования

### Основной сценарий

1. Два сотрудника открывают один проект.
2. Первый переключает вкладку или фильтр, второй меняет свой интерфейс из более старой view-версии.
3. Оба продолжают работу без «Конфликта версии»; задачи, ставки и другие бизнес-данные не меняются.

### Альтернативные и ошибочные сценарии

| Ситуация | Ожидаемое поведение | Безопасный результат |
| --- | --- | --- |
| Две сессии меняют только view-состояние | Красная плашка не появляется | Бизнес-ревизия и данные проекта неизменны |
| Устаревшая сессия меняет задачу, ставку, назначение, часы или выплату | Появляется значимый конфликт | Более свежие данные сервера не перезаписаны |
| Один запрос содержит и UI-, и бизнес-изменение | Действует строгий business conflict gate | Смешанная устаревшая запись применяется атомарно либо отклоняется целиком |
| Неоднозначное изменение сущности нельзя надёжно классифицировать | Fail-safe: считать значимым | Ложное разрешение перезаписи исключено |

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| Product Charter | Безопасное сохранение проекта и отсутствие потери данных | подтверждено |
| Production `/gant/p/project-1778828177834-6p4dc` | Реальный `View revision conflict. Expected 743, current 754.` | подтверждено 05.08.2026 |
| `backend/src/db.js` | Сервер уже классифицирует business/view и проверяет две ревизии | подтверждено |
| `backend/tests/contracts/db-project-changes-noop.test.mjs` | Collapse-only уже отделён от business, stale view сейчас отклоняется | подтверждено, baseline 15/15 |
| `src/app/page.tsx` | Frontend показывает одну красную плашку для обоих типов конфликта | подтверждено |

## Границы первой версии

### В scope

- Не показывать и не блокировать автосохранение из-за устаревшей view-ревизии.
- Сохранить строгий конфликт для задач, групповых бизнес-полей, сроков, зависимостей, ресурсов, ставок, загрузки, часов, выплат, расходов, импортов и project metadata.
- Включить в интерфейсный контур вкладки, фильтры, сортировки, ширины, диапазоны, раскрытие групп/эпиков и другие текущие view preferences.
- Проверить поведение в двух параллельных браузерных контекстах.

### Вне scope

- Real-time совместное редактирование бизнес-данных и field-level merge задач.
- Изменение расчётов, бюджета, Time Doctor, ставок или выплат.
- Автоматическое применение production-миграции или деплой.
- Новый дизайн header или предупреждения значимого business-конфликта.

## Существенные риски и допущения

- **Риск:** простое last-write-wins уберёт предупреждение, но сотрудники продолжат перезаписывать общие настройки интерфейса.
  - **Как снижаем:** владелец выбирает между shared last-write-wins, local browser state и user-scoped server state через интерактивный review.
- **Риск:** collapse хранится внутри сущностей и может скрывать реальные бизнес-изменения.
  - **Как снижаем:** серверная классификация остаётся fail-safe; mixed/ambiguous patch всегда проходит через business conflict gate.
- **Допущение:** авторизованный username пригоден как стабильный ключ сотрудника только в варианте user-scoped server state.
  - **Как проверяем:** до миграции подтвердить auth/guest поведение и совместимость существующих записей.

## Ожидаемый результат

1. View-only параллельные действия больше не показывают «Конфликт версии».
2. Значимые устаревшие изменения по-прежнему отклоняются до записи.
3. Пользователь понимает, что красная плашка означает реальный риск перезаписи данных, а не обычное переключение экрана.

## Критерии приёмки

- **AC-1.** Две параллельные сессии выполняют минимум по три разных view-only действия без `VIEW_REVISION_CONFLICT` и без красной плашки.
- **AC-2.** View-only действия не меняют `projectRevision`, задачи, ставки, часы, выплаты и другие business-поля.
- **AC-3.** Устаревшее изменение каждого проверяемого business-класса отклоняется `PROJECT_REVISION_CONFLICT` и не перезаписывает свежие данные.
- **AC-4.** Смешанный или неоднозначный patch остаётся на строгом fail-safe пути.
- **AC-5.** `/api/state` и `/gant/api/state` сохраняют одинаковый контракт и поведение.
- **AC-6.** Реальный browser oracle подтверждает отсутствие view-конфликта и наличие business-конфликта без console/runtime errors.

## Метрики результата

| Метрика | Baseline или способ его получить | Target | Источник данных | Окно наблюдения |
| --- | --- | --- | --- | --- |
| Ложные view-конфликты в двухсессионной матрице | Сейчас воспроизводится на stale `viewRevision` | 0 из 6 view-only действий | Contract test + Playwright | QA перед релизом |
| Защита stale business writes | Текущий contract guard | 100% проверяемых business-классов отклонены | Backend contracts | QA перед релизом |
| Потеря business-данных из-за view flow | Текущий кейс не затронул business data | 0 изменений | Snapshot/read-back | QA перед релизом |

## Согласование продуктового плана

- **Статус:** продуктовый scope и модель `project + authenticated user` согласованы; ожидается обязательный opt-in и implementation prompt из design-review.
- **Источник решения:** сообщение владельца 05.08.2026: «конфликт версии предупреждения [должен возникать] только в случае переизменения значимых позиций… переключение интерфейса … не вызывает конфликт версии»; вариант «отдельно для каждого сотрудника на сервере» подтверждён комментарием «ок».
- **Согласовано в:** 2026-08-05 15:17 MSK.
- **Зафиксированный продуктовый scope:** view-only действия не конфликтуют; business changes остаются под строгим optimistic-lock.

## План выполнения для агента

Этот раздел agent-owned и не является вторым owner-approval gate.

### Definition of Done

- [x] Продуктовая цель достигнута в согласованных сценариях.
- [x] Выбран и зафиксирован вариант хранения view preferences.
- [x] Каждый критерий приёмки имеет фактическое evidence.
- [x] Метрики проверены на contract и browser seam.
- [x] Targeted tests, contracts, route parity и `npm run qa:agent` прошли.
- [x] Выполнен двухсессионный browser oracle на task-scoped preview.
- [x] Отклонения от продуктового плана отсутствуют или явно зафиксированы ниже.

### Декомпозиция

| Task | Одна Job Story | Зона | Зависит от | Проверяемый результат |
| --- | --- | --- | --- | --- |
| T1. Выбрать модель UI preferences | JS-1 | ui / api / core | product scope | Exact implementation prompt из task-scoped review |
| T2. Разделить concurrency policy | JS-1 | api / core | T1 | Stale view-only write не блокируется и не меняет business data |
| T3. Сохранить business guard | JS-2 | api / core / ui | T2 | Stale business и mixed writes отклоняются и показывают значимый conflict |
| T4. Доказать двухсессионное поведение | JS-1 / JS-2 | ui / api | T2, T3 | Contract matrix + real browser oracle |

### Порядок выполнения и проверки

1. Получить exact выбранный вариант из `/gant/design-review/version-conflicts/`.
2. Зафиксировать defect class, invariant, shared seam и TRIZ-решение для `ui/api/core`.
3. Реализовать server/client изменения небольшими партиями с targeted contract checks.
4. Проверить route parity, полный `qa:agent` и task-scoped browser oracle в двух сессиях.
5. Сверить итог с проблемой, сценариями, AC и метриками этого плана.

### Browser oracle

- Сессии A и B открывают один QA-managed проект на task preview.
- A и B поочерёдно меняют active tab, фильтр и collapse из stale view state.
- Ожидаемо: нет `workspace-save-status[data-save-status="conflict"]`, оба экрана интерактивны, business snapshot и `projectRevision` неизменны.
- Затем A меняет business-поле, B из stale business revision меняет то же или соседнее защищённое поле.
- Ожидаемо: B видит «Конфликт версии», сервер сохраняет более свежую запись A, console/runtime errors отсутствуют.

### Stop conditions

- Выбранная модель требует иной identity/privacy boundary, чем показано в review.
- Material drift меняет список business/view данных или критерии приёмки.
- Production migration/deploy требует отдельного явного действия.
- Baseline/infra blocker вне scope после документированного recovery.

## Фактические результаты

### Выполненные задачи

- Product plan согласован исходным сообщением владельца.
- Baseline до изменений: frontend/design-review tests 14/14; backend revision contracts 15/15.
- Подготовлена migration `20260805_project_user_views`: персональный `view_state`, `view_revision` и idempotency receipts по `project + principal`; production migration и deploy не выполнялись.
- Authenticated username нормализуется в персональный principal; auth-disabled dev/QA использует отдельный `system:local`.
- Группы и top-level epics сохраняют collapse в персональном view state; nested task collapse остаётся business/fail-safe.
- `/api/state` и `/gant/api/state`, raw workspace import и named snapshots используют тот же principal scope.
- Временный browser-oracle проект удалён после проверки; task preview оставлен доступным владельцу.

### Проверка основного плана

| Объект | Ожидалось | Факт | Evidence |
| --- | --- | --- | --- |
| Проблема / JTBD | Ложные view-конфликты отделены от business-конфликтов | выполнено: view-only stale записи разрешены, business/mixed остаются strict | backend contracts + browser oracle |
| Сценарии | Две view-сессии без конфликта; stale business блокируется | 6/6 view-only действий без conflict; stale business показал плашку и не перезаписал свежие данные | Playwright CLI, desktop + 390 px |
| Критерии | AC-1—AC-6 | выполнены совокупностью principal-scoped contracts, route parity и реального браузера | 38 backend contracts; 27 browser smoke; отдельный oracle |
| Метрики | 0/6 view conflicts, 100% business guard | 0/6 view conflicts; stale business/mixed/ambiguous guards зелёные; business snapshot не изменён view flow | contract + API read-back + Playwright |

### Evidence по критериям приёмки

| AC | Результат | Evidence |
| --- | --- | --- |
| AC-1 | Выполнен | Две параллельные browser-сессии: по три view-only действия, 6/6 без красной плашки; contract test отдельно доказывает разные normalized authenticated principals и reload/read-back собственных preferences. |
| AC-2 | Выполнен | Browser: `projectRevision` осталась `0`, `viewRevision` выросла `3 -> 9`; backend snapshot/contract подтверждает отсутствие изменений business-данных. |
| AC-3 | Выполнен | Stale project metadata в браузере вернула HTTP 409, показала «Конфликт версии» и сохранила свежее имя; contracts проверяют strict task/business write до записи. |
| AC-4 | Выполнен | Contracts: mixed collapse + business, ambiguous task, delete+upsert и missing collapse entity остаются на business fail-safe пути. |
| AC-5 | Выполнен | Route parity 13/13, включая principal-scoped state/cache/ETag/receipts на обоих mounts. |
| AC-6 | Выполнен | Desktop и `390x844`: view conflict отсутствует, preferences переживают reload; business conflict видим; page errors отсутствуют. Единственная console error-запись business-сценария — ожидаемый HTTP 409 conflict response. |

### QA и browser evidence

- Targeted backend: `38/38` (`db-project-changes-noop`, `route-parity`, `db-migrations`).
- Targeted frontend: `projectViewState` — `9/9`; `npm run typecheck` — PASS; `git diff --check` — PASS.
- `npm run qa:agent`: lint PASS, typecheck PASS, tests `1060 passed / 2 skipped`, build PASS.
- `npm run task:qa:agent`: browser smoke `27 passed / 3 skipped`; task preview `http://localhost:3277/gant`, backend health `http://localhost:4277/api/health`.
- Desktop collapse/read-back: `projectRevision 0`, `viewRevision 1 -> 2`, collapse arrays восстановлены после reload, conflict отсутствует, console errors `0`.
- Narrow collapse/read-back: `390x844`, `projectRevision 0`, `viewRevision 3`, `pageOverflowPx 0`, состояние восстановлено после reload, conflict отсутствует, console errors `0`.
- Две параллельные view-сессии: `viewRevision 3 -> 9`, `projectRevision 0`, все 6 действий без conflict.
- Business conflict: fresh name сохранено при `projectRevision 1`, stale name отклонено, видна плашка «Конфликт версии»; ожидаемый сетевой ответ HTTP 409, непредвиденных runtime/page errors нет.
- Codex applicability: обязательные project/process rules не менялись; новых правил только в `.cursorrules` нет, обновление `AGENTS.md`/`.memory-bank/*` не требуется.

### Оставшиеся явные границы

- Production migration, DB promotion и deploy не выполнялись; это отдельные команды владельца.
- Task preview работает без production auth и использует `system:local`; изоляция разных authenticated usernames доказана contract-level тестами, а browser concurrency — двумя локальными сессиями того же preview.
- View state внутри одного и того же principal намеренно использует last-write-wins без `VIEW_REVISION_CONFLICT`; это согласованная семантика для нескольких устройств одного сотрудника.

Изменённые файлы:
- `plans/2026-08-05-1517-business-only-version-conflicts.md`
- `backend/src/db.js`
- `backend/src/routes/state.js`
- `backend/src/routes/workspaceImport.js`
- `backend/src/routes/snapshots.js`
- `backend/tests/contracts/db-migrations.test.mjs`
- `backend/tests/contracts/db-project-changes-noop.test.mjs`
- `backend/tests/contracts/route-parity.test.mjs`
- `src/app/page.tsx`
- `src/lib/projectViewState.ts`
- `src/lib/projectViewState.test.ts`
- `src/lib/workspace-store/model.ts`
- `tests/e2e/pr-smoke.spec.ts`
- `output/playwright/version-conflicts-desktop.png`
- `output/playwright/version-conflicts-narrow-390.png`
- `output/playwright/version-conflicts-business-conflict.png`

Предсуществующие dirty-артефакты design-review (`Docs/triz-usage-log.md`, `src/app/design-review/version-conflicts/`, `src/lib/design-review/versionConflictReview*`) сохранены и не входят в implementation diff этой задачи.
