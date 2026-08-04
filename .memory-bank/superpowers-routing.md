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

## OpenAI Codex practices adapter

OpenAI's `How OpenAI uses Codex` is treated as a trusted practice source, but not as a new mandatory rule hierarchy. For GanttBB it is adapted through `.memory-bank/codex-operating-playbook.md`.

- `Ask Mode` maps to read-only recon for broad/risky/systemic work: find the seam, data flow, existing checks, prior same-class cases, and smallest safe slice before code.
- `Structure your prompt as a Github Issue` maps to Goal Seed / handoff quality: literal user request plus affected paths/modules, existing pattern, DoD, checks, browser oracle when relevant, and stop conditions.
- `Task queue as lightweight backlog` maps to follow-up task seeds, not silent scope expansion inside the current task.
- `Iteratively improve Codex's development environment` maps to durable dependency, preview, port, SQLite, route-origin, and QA runner hardening when failures repeat.
- `Improving test coverage` maps to edge-case scouting and reusable guards on shared seams; detailed QA ownership stays in `.memory-bank/qa-playbook.md`.
- `Performance optimization` maps to `$complexity-optimizer` report-first routing for perf/scale/hot-path work.
- `Best of N` maps to comparing 2-3 approaches only for high-impact choices; do not use it as ceremony for small clear tasks.

If an OpenAI practice appears to conflict with GanttBB safety, data, preview, QA, production migration, local `main`, or secret-handling rules, keep the GanttBB rule and document the safe adaptation.

## Matt Pocock skills adapter

`mattpocock/skills` рассматривается как внешний набор инженерных практик, а не как новый source of truth для GanttBB. Его нельзя импортировать целиком, запускать `setup-matt-pocock-skills` как обязательный repo setup или копировать его структуру (`CONTEXT.md`, `docs/adr/`, issue labels, pre-commit hooks) поверх существующих правил без отдельного owner-approved task.

Разрешённый полезный слой:

- `diagnose`: использовать как усиление bugfix/perf-regression работы внутри локального `systematic-debugging` маршрута. Практическая добавка: сначала построить быстрый воспроизводимый feedback loop, затем записать 3-5 falsifiable hypotheses, использовать tagged temporary instrumentation и удалить его перед финалом. Это не заменяет browser oracle, defect class, shared seam guard, `qa:agent` и TRIZ triggers.
- `grill-with-docs`: использовать только для уточнения high-impact product/architecture ambiguity. В GanttBB feature-level вопросы и решения идут через charter, проблему, JTBD, гипотезу, нужные Job Stories/capabilities, сценарии, scope, AC и метрики в `plans/_feature_template.md`; executable task plans сохраняют одну Job Story. `CONTEXT.md`/ADR из внешнего skill не создаются по умолчанию.
- `improve-codebase-architecture`: использовать как read-only architecture review для повторяющихся дефектов, shallow modules, testability friction или больших hotspots. Кандидаты на refactor сначала показываются owner'у; implementation начинается отдельной задачей через managed worktree и локальные QA gates.
- `to-issues`: использовать только после approved plan/spec, чтобы нарезать работу на вертикальные slices для Linear/agent-ready flow. Не вводить новый issue tracker, label vocabulary или GitHub Issues process, если это не согласовано отдельно.
- `tdd`: брать только принцип vertical tracer bullet (`one behavior -> one test/check -> one implementation`). В свежем task worktree targeted проверки идут через `npm run task:test -- ...`; финальный gate остаётся `npm run qa:agent`.
- `handoff`: использовать только для временного handoff вне task conveyor. Для новых Codex task chats source of truth остаётся Goal Seed из `task:start`.

Не использовать без отдельного явного решения:

- `setup-pre-commit`, `git-guardrails-claude-code`, `setup-matt-pocock-skills`: могут конфликтовать с текущим conveyor, локальными git gates и Codex Desktop workflow.
- `to-prd` как прямой publish в issue tracker: для GanttBB product-facing specs сначала применяется `plans/_feature_template.md`, owner согласует продуктовый результат один раз, а BMAD/technical decomposition после approval остаётся agent-owned. Shared plans живут в `plans/` на русском.
- `triage` как замена `STAR + profile data + repo-RAG`, TRIZ triggers, `Docs/qa-baseline.md` classification или Linear orchestrator state.

## OpenClaw Skill Cleaner adapter

`steipete/agent-scripts/skills/skill-cleaner` используется в GanttBB только как read-only hygiene audit для локальной Codex/OpenClaw skill-среды. Локальный вход: `npm run agent-skills:audit`; он пишет advisory report в ignored `.agent-optimization/reports/` и не удаляет skills, не редактирует `~/.codex/config.toml`, не меняет plugin cache и не применяет suggested descriptions автоматически.

Разрешённый полезный слой:

- `Skill Budget`: оценить стартовую цену model-visible skill list и увидеть, сколько места занимают descriptions.
- `Description Candidates`: найти длинные descriptions и получить короткие candidate-формулировки для ручного review.
- `Duplicates`: найти одинаковые names/body hash между личными Codex skills, plugin cache и repo-local `.agents/skills`.
- `Unused Candidates`: включать только через явный `--include-logs`, потому что чтение локальных Codex/OpenClaw logs является приватным heuristic evidence, а не доказательством disposable skill.
- `Trust Cards`: проверить, что все найденные skills имеют review-карточки в `.agent-optimization/skill-cards/`; high-attention targets остаются отдельным счетчиком риска.
- `--write-cards`: создать только недостающие карточки со статусом `generated-review`, не перезаписывая ручные карточки и не меняя исходные skill roots.
- `agent-skills:monitor`: постоянный read-only контроль после установки или обновления skills/plugins; смотрит изменение инвентаря, coverage и missing-счетчики без чтения session logs и без tracked-мутаций.
- `agent-skills:health`: task-worktree режим, который дополнительно создает недостающие карточки.
- `Root Summary`: понять, откуда именно загрузились skills и какие roots стоит проверить вручную.

Не использовать без отдельного явного решения:

- авто-delete/disable skills;
- bulk edits в `~/.codex/skills`, `.codex/plugins/cache`, `.agents/skills` или `~/.codex/config.toml`;
- публикацию полного отчета наружу, если он построен с `--include-logs`;
- трактовку trust card как доказательства абсолютной безопасности или разрешение обходить eval/QA/owner review;
- перенос upstream `SKILL.md` как mandatory GanttBB workflow без локального eval/spec покрытия.

## Маршрутная матрица

| Ситуация | Основной Superpowers-навык | Локальное правило GanttBB | Ожидаемый результат |
| --- | --- | --- | --- |
| Новая фича, UX-поведение, изменение продукта | `brainstorming` | Feature-level product plan: charter, проблема, JTBD, гипотеза, нужные Job Stories/capabilities, сценарии, scope, AC, metrics; один product approval до technical work | Согласованный продуктовый результат, который агент сам декомпозирует и реализует |
| Многошаговая реализация с уже согласованным продуктовым результатом | `writing-plans` | Technical plan и one-Job-Story task plans agent-owned; отдельный owner approval не требуется | Порядок работ, checks и риск-контроль без повторного согласования технических деталей |
| Старт изолированной работы | `using-git-worktrees` | Использовать только `npm run task:start`; dirty source tree блокирует старт | Managed `codex/*` worktree с task state/history |
| Баг, регрессия, QA failure, неожиданный runtime/UI симптом | `systematic-debugging` | `reproduce -> fix -> verify`; искать defect class, invariant и shared seam | Исправлен класс дефекта, добавлен guard или явно отмечена exception |
| Производительность, масштаб данных, complexity/perf hotspot | `$complexity-optimizer` как соседний Codex skill; при баге дополнительно `systematic-debugging` | Автозапуск только по perf/scale триггерам или hot-path изменениям; режим по умолчанию read-only report-first, без правок кода | Top findings с риском, сложностью, безопасной рекомендацией и нужными проверками |
| Фича или bugfix с кодом | `test-driven-development` | TDD preferred when practical; targeted baseline через `npm run task:test -- ...` | Минимальный тест/guard перед или вместе с fix |
| Реализация утверждённого продуктового плана | `executing-plans` | Агент сам оркестрирует task slices; после каждого логического batch запускает релевантный deterministic check и в финале сверяет основной план | Инкрементальная реализация без второго technical approval и с evidence по исходной проблеме/AC |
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
- Для новой фичи или behavior change в любом режиме сначала действует feature-level product gate. После точного product approval агент не останавливается на BMAD/spec/task-plan checkpoint и не просит согласовать технические подробности; material product drift возвращает owner choice.
- Если задача передается в новый task worktree, `task:start` должен авто-сформировать Goal Seed из исходного запроса: `/goal` допускается как transport command, но seed обязан оставаться полноценным обычным prompt при недоступности slash-команды.
- Не поднимать frontend/backend preview для governance, ops, docs, scripts-only, tests-only и других non-runtime задач; preview/browser evidence нужен только когда это проверяет конкретное UI/API/runtime поведение.
- Для UI-задач до кода определить browser oracle: пользовательский flow, ожидаемый видимый результат, состояние, failure symptoms, console/runtime status.
- Для governance/agent-behavior изменений добавить или обновить eval spec в `.memory-bank/eval-specs/`.
- Для `$complexity-optimizer` scanner output считать leads, а не доказательством: фильтровать generated/low-signal paths, проверять контекст GanttBB, существующие tests и product correctness до рекомендации. Код менять только по явному запросу на конкретную optimization recommendation.
- При использовании идей Matt Pocock skills явно назвать локальный GanttBB flow, который остаётся главным, и не создавать внешние файлы/labels/hooks/config без отдельного owner-approved task.
- Для BMAD Quick Dev реализаций фиксировать нетривиальные решения в `## Implementation Notes` текущего spec-файла: только неоднозначности, отклонения, tradeoff и follow-up risks; не создавать отдельный `implementation-notes.*` и не дублировать QA/task history.
- Для deploy/support запросов Superpowers не должен обходить `deploy:agent`, ручной статус production migrations и preflight clean `main`.
- Для секретов, SQLite, production данных и local `main` действуют stop conditions из `AGENTS.md`; Superpowers не ослабляет эти границы.

## Критерии приемки

- По типу запроса можно однозначно выбрать Superpowers-навык и локальный GanttBB flow.
- Новая фича проходит один feature-level product approval, после которого technical decomposition, implementation и verification выполняются агентом автономно.
- Feature-level план допускает несколько обоснованных Job Stories, а каждый executable task plan содержит одну.
- Новые task-сессии получают Goal Seed с charter/JTBD, DoD, checks, stop conditions и fallback-смыслом как plain prompt.
- Никакой Superpowers-навык не требует обходить `AGENTS.md`, `.memory-bank/*`, task conveyor или QA playbook.
- Идеи Matt Pocock skills применяются только как точечные усилители диагностики, уточнения, architecture review, slicing или handoff; они не создают второй процесс управления проектом.
- Для agent-behavior изменений существует eval spec с good answer, failure mode, edge cases, golden prompts, comparison method и minimum pass threshold.
- BMAD Quick Dev notes живут в spec-файле и остаются decision-log, а не progress-log или QA-log.
- `$complexity-optimizer` запускается автоматически только для perf/scale/hot-path запросов и остается report-first, если пользователь не просит внедрить конкретную рекомендацию.
- Для UI/code changes финальный статус опирается на deterministic/browser evidence, а не на модельное рассуждение.

## Метрика успеха

Меньше поздних продуктовых переделок и ложных завершений: feature intent согласован до technical work, агент не создаёт повторный technical approval, UI закрывается только после browser evidence, баги — через воспроизведение и guard, governance — с eval spec, а routine work не уходит напрямую в `main`.
