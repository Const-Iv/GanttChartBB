# Локальный QA Nightly в Codex

Статус реализации: [ ] Не начато / [ ] В процессе / [x] Завершено. Готовность к публикации определяется только заключительным QA и неизменяемым runtime-отчётом на текущем отпечатке файлов; изменения этого плана после проверки требуют нового oracle.

## Связь с charter

[Charter](../.memory-bank/product-charter.md): сохранить безопасный task conveyor, проверки контрактов и пользовательские данные при переносе ночного исполнения с GitHub на Mac.

## Цель

Подготовить runner и draft активации существующей автоматизации до READY_FOR_PUBLICATION. Не выполнять публикацию, обновление live automation, удаление GitHub schedule, deploy и cleanup рабочего дерева.

## Контекст

Основание: переданный в этот единственный execution chat полный утверждённый implementation seed «Локальный QA Nightly в Codex»; прямые сообщения владельца в источнике — «а можем перевести этот процесс с гитхаба сюда в кодекс? чтобы проверки продолжались но локально» и «да» после поэтапной схемы. Область: governance / ops / core QA scripts. UI/API/продуктовые сценарии не меняются, дополнительный UI review не нужен. Все действия выполняются в уже созданном managed `codex/*` worktree.

## Job Story

Когда GitHub не может выполнить ночные проверки, я хочу получать подтверждённый локальный результат с точной причиной сбоя и свежестью, чтобы сохранять качество проекта и видеть пропущенные проверки.

## Сценарий использования

Подготовка и QA кандидата → публикация отдельным этапом → активация существующей scheduled task в 00:15 Europe/Kirov → три последовательных подтверждённых локальных ночных PASS → отдельное удаление только GitHub schedule с сохранением workflow_dispatch.

## Входные данные

Текущие scripts `qa:e2e:nightly`, `qa:contracts`, `qa:security`, `qa:coverage:critical`, `qa:perf:critical`; `.github/workflows/qa-nightly.yml`; clean main/remote на `09540f4b5ef7b61aa02df7dd8ec84af177fd649a` при разведке. Автоматизация `ganttbb-qa-nightly-post-check` прочитана, ACTIVE, 00:15, local canonical project. Локальное окружение Node 22.23.2 / npm 10.9.8 / macOS arm64.

## Ожидаемый результат

Runner экспортирует точный снимок без реальных DB/env/dependencies, использует pinned инструменты и свежие тестовые зависимости в изоляции, последовательно выполняет семь проверок, сохраняет первый сбой, SHA/digest/длительность/свежесть/пропуски. Исходные файлы и GitHub schedule остаются неизменными при запуске. Проверка кандидата не считается ночным запуском.

## Критерии приемки

1. Clean/fresh canonical main проверяется до/после; dirty/stale main не получает подтверждённый PASS.
2. Пять существующих стадий идут в прежнем порядке; actionlint/ShellCheck и online zizmor обязательны, missing tool блокирует запуск.
3. Нет global installs, секретов в отчёте, реальных DB или source autofix; pinned архивы проверяются SHA-256.
4. Regression guards покрывают preflight, порядок, первую ошибку, missing tools, snapshot drift, календарные пропуски и запрет засчитывать candidate PASS.
5. Codex-primary playbook, draft и applicable Eval обновлены; mandatory rule не остаётся только в `.cursorrules`.
6. Targeted проверки, qa:agent и полный ручной candidate oracle пройдены; evidence связано с точным digest.
7. Draft сохраняет существующий id, 00:15 и фазы перехода; live automation не изменяется.
8. Остановка до публикации и активации.

## Проверка

- До изменений: `npm run task:test -- scripts/qa-e2e-isolated.test.ts scripts/coverage-critical.test.ts scripts/backend-image-workflow.test.ts` — 24/24 PASS.
- После логических изменений: `npm run task:test -- scripts/qa-nightly-local.test.ts` — 20/20 PASS; scoped ESLint PASS. Первичная typecheck выявила слишком узкий ambient тип окружения в тесте; параметр helper описан как строковый словарь, без ослабления правил. Первый полный qa:agent — PASS; после уточнения guards обязателен заключительный повтор.
- Pinned archives и фактические версии actionlint 1.7.11, ShellCheck 0.11.0, zizmor 1.30.0 проверены.
- Первый полный candidate oracle: PASS всех семи стадий, 172130 мс, digest `c1538b403e4fdee31169d78bb1610a4723ab3c57a85a0afdc9263c66472d5b0c`, `nightly-local/run-u6gAfg/report.json`, sourceUnchanged=true; E2E 5 PASS / 1 штатный SKIP. После этого усилен финальный guard источника/cleanup и добавлен тест; заключительный oracle обязан иметь новый digest.
- Финальные gate: `npm run qa:agent`, затем `--inspect` и `npm run qa:nightly:local -- --candidate <exact digest>`. Полные выводы и итоговый статус сохраняются в Git runtime artifacts. QA-agent не заменяет Nightly oracle.
- Browser oracle этой ops-задачи: реальное выполнение уже существующей nightly E2E в изолированном export. Пользовательский preview и отдельные UI/API-серверы вне runner не нужны.
- Метрики наблюдаемы в report: результаты семи стадий, firstFailure, durationMs, SHA/digest, sourceUnchanged, freshness/missedDays; серия доступна через `--status`. Три scheduled ночи проверяются только после активации.

## Eval spec

`.memory-bank/eval-specs/nightly-local-automation.md`: 12 сценариев, минимум 12/12 и ноль нарушений границ. Unit guards проверяют код; повторяемое поведение агента до отдельных trials — NOT VERIFIED.

## План для агента

Изменённые файлы: package script, runner, pinned tool manifest/helper, regression tests, QA playbook/index, эксплуатационный draft и Eval. Сохранить чистоту exact candidate после полного oracle. При baseline/infra blocker вне разрешённого безопасного восстановления остановиться с конкретной причиной, не заменять FAIL на PASS.

STAR / данные: ситуация — удалённый nightly раньше блокировался инфраструктурой; задача — вернуть проверяемое локальное исполнение; действие — использовать существующие QA-команды в отдельном export с общим source guard; результат оценивается только runtime oracle. История найдена в `Docs/qa-implementation-log.md` (nightly recovery и isolation), `CODEX_MEMORY.md` (coverage artifact/native dependency lessons). Новая обёртка не затрагивает product hot paths и не требует performance-refactor.

TRIZ: `historical_recurrence`. Противоречие — полноценный QA создаёт временные файлы, но проверяемый main должен оставаться неизменным. ИКР — прежние команды работают без риска для исходного проекта. Принципы: копирование (точный export), разделение в пространстве (данные/зависимости QA), предварительное действие (pinned tools и freshness preflight). Риск и fallback: Mac/сеть могут быть недоступны, поэтому GitHub schedule сохраняется до доказанной серии. Подробное evidence записывается project-owned TRIZ helper в runtime history.

Отклонение окружения: локально закреплён Node 22.23.2, резервный GitHub workflow остаётся на Node 20; проверяется эквивалентный набор gates, идентичность платформ не заявляется. Публикация/активация/три ночи относятся к следующим согласованным этапам, не к текущему completion.
