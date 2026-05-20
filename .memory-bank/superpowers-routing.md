# Superpowers Routing для GanttBB

## Связь с charter проекта

GanttBB должен помогать пользователю безопасно управлять проектным планом, сроками, зависимостями, загрузкой ресурсов и сохранённым состоянием. Superpowers используется только как процессный слой для работы агента: он помогает выбрать правильный режим уточнения, планирования, отладки, проверки и завершения задачи, но не заменяет продуктовые правила GanttBB, task conveyor и QA-gates.

## JTBD / проблема

Когда пользователь приносит задачу, баг, UI-регрессию, QA-failure, governance-изменение или deploy/support запрос, агенту нужно быстро выбрать рабочий протокол и довести результат до проверяемого состояния. Блокер сейчас не в отсутствии инструментов, а в риске включить не тот режим: начать код без уточнения, закрыть UI-задачу без браузера, лечить симптом вместо класса дефекта или обойти локальный conveyor.

## Job Story

Когда в GanttBB начинается новая работа, я хочу, чтобы агент выбрал подходящий Superpowers-навык с учётом локальных правил проекта, чтобы изменение было изолировано, проверено и завершено через правильный путь без потери данных, обхода QA или прямой мутации `main`.

## Приоритет источников

1. Прямой запрос пользователя, `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md`.
2. Локальный task conveyor GanttBB: `task:start`, `task:test`, `task:qa:agent`, `task:finish:core`, `task:merge:main`, `deploy:agent`.
3. Superpowers-навыки как процессные протоколы.

Если Superpowers предлагает дефолтный путь, который конфликтует с GanttBB, применяется локальный путь GanttBB. Примеры:

- планы для Plan mode пишутся в `plans/` на русском, а не в `docs/superpowers/plans/`;
- task worktree создаётся через `npm run task:start`, а не через ad-hoc `git worktree add`;
- старт новой Codex-сессии получает Goal Seed из `task:start`, а не ручной ad-hoc `/goal` без ссылок на charter, DoD, QA и stop conditions;
- завершение ветки идёт через `task:finish:core`, а не ручным merge;
- commit/push/PR не создаются только потому, что skill предлагает это как общий шаг;
- subagents используются только когда пользователь явно просит делегирование или параллельную агентную работу.

## Маршрутная матрица

| Ситуация | Основной Superpowers-навык | Локальное правило GanttBB | Ожидаемый результат |
| --- | --- | --- | --- |
| Новая фича, UX-поведение, изменение продукта | `brainstorming` | Сначала связь с charter, JTBD, Job Story, User Stories; в Plan mode нужен plan file и approval | Понятный продуктовый intent, критерии приемки и scope до кода |
| Многошаговая реализация с уже понятными требованиями | `writing-plans` | В Default mode план опционален; в Plan mode план обязателен в `plans/` | Порядок работ, checks и риск-контроль без лишней архитектуры |
| Старт изолированной работы | `using-git-worktrees` | Использовать только `npm run task:start`; dirty source tree блокирует старт | Managed `codex/*` worktree с task state/history |
| Баг, регрессия, QA failure, неожиданный runtime/UI симптом | `systematic-debugging` | `reproduce -> fix -> verify`; искать defect class, invariant и shared seam | Исправлен класс дефекта, добавлен guard или явно отмечена exception |
| Производительность, масштаб данных, complexity/perf hotspot | `$complexity-optimizer` как соседний Codex skill; при баге дополнительно `systematic-debugging` | Автозапуск только по perf/scale триггерам или hot-path изменениям; режим по умолчанию read-only report-first, без правок кода | Top findings с риском, сложностью, безопасной рекомендацией и нужными проверками |
| Фича или bugfix с кодом | `test-driven-development` | TDD preferred when practical; targeted baseline через `npm run task:test -- ...` | Минимальный тест/guard перед или вместе с fix |
| Реализация утверждённого плана | `executing-plans` | После каждого логического batch запускать релевантный deterministic check | Инкрементальная реализация с проверками, не “big bang” |
| Независимые подзадачи | `dispatching-parallel-agents` или `subagent-driven-development` | Разрешено только при явном запросе пользователя на subagents/delegation | Параллельная работа без пересечения файлов и без дублирования |
| Перед финальным ответом, commit, PR, finish или merge | `verification-before-completion` | Для code changes обязателен `qa:agent`; `task:qa:agent` только когда нужен conveyor checkpoint или frontend/backend preview evidence; для UI обязателен browser oracle | Нельзя заявлять “готово” без свежей evidence |
| Review перед рискованным merge | `requesting-code-review` | PR/review route рекомендован для migrations, security, governance/agent behavior, architecture, multi-module contracts | Риски найдены до publish, QA не заменяется review |
| Получен review feedback | `receiving-code-review` | Не применять feedback вслепую; проверить correctness, scope, tests | Приняты только технически обоснованные замечания |
| Завершение task branch | `finishing-a-development-branch` | Использовать `task:finish:core`; preview нужен только для UI/API/runtime evidence, publish в `main` остаётся локальным conveyor | Ветка завершена через QA/publish/cleanup gates |

## Правила применения

- При явном вызове плагина или навыка сначала определить, какой локальный GanttBB flow является source of truth.
- Если задача только консультационная, отвечать без мутаций и без Goal Loop implementation.
- Если запрос явно или по смыслу связан с производительностью, масштабом данных, `perf-critical`, большими проектами, Time Doctor import slowness, Gantt/scenario/planned-load/report hot paths, сначала использовать `$complexity-optimizer` как read-only audit. Не запускать его автоматически для docs/governance/deploy/conveyor/cosmetic-only задач без perf-сигнала.
- Если задача исполнима в Default mode, агент сам выводит цель, Definition of Done, impact zone, safety boundaries и проверки.
- Если задача передается в новый task worktree, `task:start` должен авто-сформировать Goal Seed из исходного запроса: `/goal` допускается как transport command, но seed обязан оставаться полноценным обычным prompt при недоступности slash-команды.
- Не поднимать frontend/backend preview для governance, ops, docs, scripts-only, tests-only и других non-runtime задач; preview/browser evidence нужен только когда это проверяет конкретное UI/API/runtime поведение.
- Для UI-задач до кода определить browser oracle: пользовательский flow, ожидаемый видимый результат, состояние, failure symptoms, console/runtime status.
- Для governance/agent-behavior изменений добавить или обновить eval spec в `.memory-bank/eval-specs/`.
- Для `$complexity-optimizer` scanner output считать leads, а не доказательством: фильтровать generated/low-signal paths, проверять контекст GanttBB, существующие tests и product correctness до рекомендации. Код менять только по явному запросу на конкретную optimization recommendation.
- Для deploy/support запросов Superpowers не должен обходить `deploy:agent`, ручной статус production migrations и preflight clean `main`.
- Для секретов, SQLite, production данных и local `main` действуют stop conditions из `AGENTS.md`; Superpowers не ослабляет эти границы.

## Критерии приемки

- По типу запроса можно однозначно выбрать Superpowers-навык и локальный GanttBB flow.
- Новые task-сессии получают Goal Seed с charter/JTBD, DoD, checks, stop conditions и fallback-смыслом как plain prompt.
- Никакой Superpowers-навык не требует обходить `AGENTS.md`, `.memory-bank/*`, task conveyor или QA playbook.
- Для agent-behavior изменений существует eval spec с good answer, failure mode, edge cases, golden prompts, comparison method и minimum pass threshold.
- `$complexity-optimizer` запускается автоматически только для perf/scale/hot-path запросов и остается report-first, если пользователь не просит внедрить конкретную рекомендацию.
- Для UI/code changes финальный статус опирается на deterministic/browser evidence, а не на модельное рассуждение.

## Метрика успеха

Меньше ложных завершений задач: UI-изменения закрываются только после browser evidence, баги закрываются через воспроизведение и guard, governance-изменения имеют eval spec, а routine work не уходит напрямую в `main`.
