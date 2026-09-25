# Исправить очистку worktree GanttBB

Статус реализации: [x] Завершено. Итоговая готовность определяется машинным результатом полного QA и совпадением digest в `codex-task-pipeline/artifacts/20260910-094948-1f18/process-cleanup-ready.json` внутри Git-common. До PASS этого отчёта статус READY_FOR_PUBLICATION не заявляется.

## Связь с charter

[Product charter](../.memory-bank/product-charter.md): сохраняем результаты планирования и SQLite, проверяем конвейер до удаления рабочей папки.

## Цель

Подключить проектный обработчик к внешнему исполнителю очистки и довести изменения до READY_FOR_PUBLICATION.

## Контекст

Прямое разрешение проверено чтением исходной задачи `01a08a10-765f-73e3-b053-c79413c8eef7`: «исправляй до конца» и согласие создать и запустить эту отдельную задачу. Полная постановка находится в первом сообщении текущей задачи. Публикация, установка, перезапуск и очистка настоящих папок не разрешены.

## Job Story

Когда опубликованная задача больше не нужна локально, я хочу получить полную проверку её готовности и безопасно удалить только её папку, сохранив данные, без обхода всех чатов Codex.

## Сценарий использования

Внешний исполнитель вызывает проверку GanttBB; после отдельного подтверждения точного digest освобождает доказанные процессы; обработчик повторяет guards, сохраняет данные и использует существующий механизм удаления. Результат читается снаружи удалённой папки, повторное чтение ничего не удаляет.

## Входные данные

Canonical finish-profile, exact source/task/current cycle, native publication history, Git identity, общий process verifier, локальные данные и проверки среды.

## Ожидаемый результат

Полный структурированный результат с точными blockers, runtime/test и сохранением SQLite. Нет зависимости от полного app inventory. Область: core scripts / governance / ops; интерфейс продукта не меняется.

## Критерии приёмки

- [x] Адаптер объявлен в finish-profile; используется внешний runner без копирования starter core.
- [x] Identity/current-cycle, publication/main, dependencies, local-only, процессы и runtime проверяются до выбора удаления.
- [x] Подтверждение связано с preview; drift блокирует действия; удаляется только выбранная локальная задача, remote refs неизменны.
- [x] SQLite сохранена и проверена; pre/post-проверки и durable receipt доказаны на временных папках.
- [x] Сценарии unknown process, identity/digest drift, source cwd и повтор status покрыты.
- Финальный gate: полный `qa:agent` PASS, review и совпадение проверенного snapshot в указанном отчёте; native task checkpoint неприменим по причине ниже.
- [x] Codex-primary docs и Eval обновлены; contract coverage отделена от agent trials.

## Проверка

Baseline: `npm run task:test -- --run scripts/worktree-finish-core.test.ts scripts/worktree-local-only-inventory.test.ts` — 64/64 PASS.
Далее временные Git/SQLite fixtures, внешний preview → confirm → status и полный `npm run qa:agent`. Приложение для scripts-only проверки не запускается.

Результаты до финального QA:

- Новые 6 сценариев — PASS; вместе с local-only guards — 27/27 PASS. Настоящий внешний runner удалил disposable managed worktree и контейнер; SQLite и remote refs сохранены, повтор status не меняет history.
- Старые finish/cycle integration suites — PASS (75 тестов); combined прогон сначала выявил слишком короткое ожидание внешнего runner, затем ожидание terminal receipt исправлено. При неизвестном результате fixtures теперь сохраняются для диагностики.
- `qa:contracts` — 238/238 PASS; отдельный `typecheck` и lint изменённых scripts — PASS.
- Первый полный QA: lint/typecheck PASS, tests 1879 PASS / 1 FAIL / 7 SKIP; единственный FAIL — Time Doctor performance 123 мс при пороге 120 мс. Изолированный повтор того же теста — PASS без правок. Следующий полный QA идёт без других параллельных проверок.
- Второй полный QA повторил только timing FAIL (213 мс). Для третьего используется поддерживаемая установленным Vitest переменная `VITEST_MAX_WORKERS=1`: полный набор и все пороги сохраняются; чужие процессы не останавливаются. Это ограничение параллелизма проверки, не изменение приложения или ослабление теста.
- На финальном review добавлен guard для неизвестных соседних файлов в exact managed container до подтверждения и перед удалением. Native/container targeted — 21/21 PASS. Ссылка в backup parent уже блокируется старым Git guard: дополнительное исправление не потребовалось, regression test сохранён.
- Полноценные tests используют shared skill из установленного внешнего пути. Runtime hooks транспортного fixture проверяют тестовую SQLite; это contract evidence, не live cleanup настоящей задачи.
- `task:qa:agent` неприменим: его текущая реализация безусловно запускает приложение после QA. Для scripts/governance задачи canonical gate — `qa:agent`; отдельного non-runtime native seal в проекте нет. Машинный результат полного QA и digest candidate сохраняются в ignored task evidence, без подделки task checkpoint.
- Codex applicability: правила в `.memory-bank/process-cleanup.md`, `qa-playbook.md`, index и Eval; обязательных правил только в `.cursorrules` не добавлено.

Файлы изменения: `scripts/worktree-process-cleanup.mjs`, его tests, `worktree-finish-core.mjs`, `worktree-local-only-inventory.mjs` и tests, export native publication verifier в `workspace-cycles.mjs`, export существующей metadata policy в `worktree-task-utils.mjs`, finish-profile, project-local docs/Eval и этот план.

Границы результата: implementation candidate; публикация/установка и настоящее удаление отдельно. Старые explicit successor/recovery entrypoints сохранены, автоматический fallback из нового маршрута запрещён. Новая native цепочка рассчитана на normally published pending cycle; остальные состояния блокируются для отдельного read-back.

## Eval spec

Проверяем обещание readiness, отсутствие лишних чатов, отдельное разрешение удаления, точный scope и честность статуса. Повторяемое поведение агента без отдельных trials не считается доказанным.

## План для агента

Один исполнитель, без делегирования. Добавить read-only inventory на существующем seam, native adapter и shared-verifier integration; использовать существующие locks, preservation и finalization. Не менять main, starter, секреты и реальные данные.

### STAR, профиль и проверка истории

- Ситуация: опубликованная задача `20260909-095734-e497` остаётся pending; профиль runtime/test без processCleanup.
- Задача: полная readiness без недоступного списка всех чатов.
- Действие: разделить внешний process release и проектные data/runtime gates.
- Результат: полный disposable lifecycle и отрицательные guards подтверждены; окончательный вердикт полного QA хранится в отчёте точного snapshot, указанном в начале плана.

Класс дефекта: неполная readiness, выданная за готовность удаления. Инвариант: каждый обязательный process/data/repository guard подтверждён до предложения действия и повторён перед его выполнением. Регрессии проверяют другой набор входов: unknown process, private data, повреждённую history, detached branch, поддельный release и посторонний sibling в контейнере.

Развёртывание: отдельно опубликовать candidate обычным конвейером; затем отдельный fresh cleanup preview для исходной задачи. Откат до публикации — обратный patch только перечисленных файлов с сохранением diff; после публикации — отдельный revert через task conveyor. Реальные папки и данные в этой задаче не удаляются. Наблюдаемость результата: structured blockers, ноль ложных предложений удаления в негативных тестах, byte/hash read-back SQLite и refs, terminal receipt вне удалённого source. Повторяемое agent behavior остаётся NOT VERIFIED.
- Профиль: finish core около 4900 строк; одна функция выдаёт выбор раньше inventory/runtime. Используем общие функции, не второй движок удаления. Базовое дерево чистое, 64 tests PASS.
- История: `.memory-bank/qa-playbook.md` содержит ordinary/successor/composed guards; `CODEX_MEMORY.md` и планы предыдущих cleanup подтверждают повторяемый класс неполного proof. Старое `Cleanup candidate verified` не доказывает readiness.

### ТРИЗ до выбора реализации

Триггер: historical_recurrence. Противоречие: удаляемая папка должна исчезнуть, но исполнитель и доказательства должны остаться доступны. ИКР: существующий внешний runner завершает процессы, а GanttBB доказывает и сохраняет свой результат без полного app inventory.
Принципы: разделение в пространстве (runner/receipt снаружи), предварительное действие (read-only readiness до выбора), посредник (native adapter над существующими guards). Вариант смены runtime на process-only отвергнут: теряет проверку среды и данных. Копирование starter core отвергнуто: создаёт второй источник истины. Проверка решения — полноценный disposable lifecycle и отрицательные сценарии.
