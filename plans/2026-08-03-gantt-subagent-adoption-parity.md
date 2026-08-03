# Parity adoption для Adaptive Subagent Workflow

Название задачи: Исправить exact/adapted classification и детерминированный test budget
Тип задачи: governance follow-up
Дата создания: 2026-08-03

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

## Связь с charter проекта

- Follow-up сохраняет deterministic governance GanttBB и не меняет product charter, UI, API, SQLite, deployment или runtime behavior.

## Цель

- Зафиксировать фактический статус project-local adoption без ложного exact-claim и вернуть полный QA в детерминированный диапазон без изменения production-кода.

## Контекст — проблема 1

- Rule-share snapshot подтвердил полный workflow/Eval и все обязательные смысловые фрагменты в GanttBB.
- Adoption был помечен `applied_exact`, хотя compact mirrors и project-owned QA/finish формулировки осознанно адаптированы под GanttBB.

## Job Story 1

Когда владелец проверяет перенос единого subagent workflow между проектами, он хочет видеть точный статус adoption, чтобы rule-share не блокировал уже внедрённое правило из-за ложного exact-claim.

## Контекст — проблема 2

- Filesystem-heavy integration test реального finish recovery отдельно проходит примерно за 2,2 секунды, но в полном параллельном suite четыре раза превысил implicit 5-second budget; тот же timeout воспроизводится на неизменённом canonical `main`.

## Job Story 2

Когда владелец запускает полный GanttBB QA, он хочет, чтобы реальный Git recovery fixture имел измеренный явный budget, чтобы resource contention не маскировался под regression и при этом test logic не ослаблялась.

## Ожидаемый результат

1. Adaptive adoption имеет статус `applied_adapted` и evidence на canonical workflow, Eval и template.
2. Deterministic test защищает статус и project-local rationale.
3. Product/runtime surfaces не меняются; повторный exact rule-share snapshot классифицирует adaptive rule как present.
4. Только real-recovery integration test получает явный timeout `15_000`; остальные test budgets неизменны.

## Критерии приёмки

- **AC-1.** В adoption map ровно один adaptive id со статусом `applied_adapted`.
- **AC-2.** Все три evidence references существуют, а тест проверяет adapted rationale.
- **AC-3.** Focused test, lint и полный `qa:agent` проходят; diff product charter и runtime code пуст.
- **AC-4.** Повторный rule-share scan не оставляет adaptive rule в `blockedRules` GanttBB.
- **AC-5.** Exact recovery test и полный suite проходят с прежними assertions; production finish implementation не меняется.

## Карта выполнения

- **Классификация:** `nontrivial`
- **Triviality Gate:** FAIL 3 и 4 — меняются governance evidence и deterministic QA budget.
- **Delegation Eligibility Gate:** FAIL 2, 3 и 7 — один task с общим QA/finish gate, один writer и последовательная публикация.
- **Режим:** `sequential`
- **Root owner:** `/root`
- **Максимум одновременно активных subagents:** `0`
- **Максимальная глубина:** `1` для уже выполненного read-only review.
- **Ожидаемый эффект:** точная rule-share классификация без новых rules.
- **Ожидаемое влияние на total usage:** минимальное; parallel work не применяется.
- **Fallback:** остановиться при registry drift, product/runtime diff или failed QA.

## План для агента

- [x] Исправить adoption status/note.
- [x] Обновить deterministic assertion.
- [x] Установить explicit `15_000` timeout только real-recovery integration test.
- [x] Выполнить focused/full QA и подготовить exact task result к последовательным finish/merge/publication/read-back.

## План проверки

- `node --test tests/unit/plan-template.test.mjs`.
- `node ./node_modules/vitest/vitest.mjs run scripts/worktree-finish-core.integration.test.ts -t "runs real already-published finish recovery through push failure, retry, and idempotent cleanup"`.
- `npm run qa:agent`.
- `git diff -- .memory-bank/product-charter.md src backend` должен быть пустым.
- Повторный starter `rule-share:scan` по exact трём проектам.

## Риски и откат

- Риск: скрыть отсутствующий contract за adapted status или замаскировать медленный regression слишком широким timeout.
- Снижение: evidence fragments проверяют оба gate/routing/result contract; timeout меняется ровно у одного реального Git fixture, assertions и production implementation неизменны.
- Откат: revert exact follow-up commit и повторить rule-share self-check.

## Фактические результаты

- Adaptive adoption focused suite: 4/4 PASS.
- Exact real-recovery integration test: PASS с прежними assertions, фактическое время около 2,3 секунды.
- `npm run qa:agent`: lint/typecheck/build PASS; 991 tests PASS, 2 SKIP.
- Diff product charter, `src/` и `backend/` пуст; production implementation не менялся.
- Finish, merge, publication и exact rule-share read-back выполняются sequential после создания task commit.

## Подтверждение

- [x] Владелец подтвердил реализацию единого правила и разрешил закрыть найденные QA/blocker gaps 2026-08-03.
- [x] Владелец отдельно разрешил explicit `15 секунд` для exact integration test и direct-main operational mirror cleanup 2026-08-03.
