# Agent Optimization

## Связь с charter проекта

GanttBB должен сохранять надежный локальный conveyor, QA-gates и проектные правила, которые помогают безопасно развивать планирование без потери пользовательских данных. Этот каталог хранит проверяемые агентные улучшения для Codex, но не заменяет product charter, `.memory-bank/*`, `AGENTS.md` или runtime state.

## JTBD / проблема

Когда локальная Codex-среда быстро обрастает skills и plugin skills, пользователь хочет видеть дубли, длинные descriptions, примерную цену стартового skill-list в контексте и кандидатов на ручную чистку, чтобы не держать лишний шум в агентной среде.

## Job Story

Когда я добавляю или обновляю Codex/OpenClaw skills, я хочу запустить безопасный локальный аудит и получить отчет, чтобы решить, что укоротить, отключить или удалить вручную.

## Skill Cleaner Audit

Базовый запуск не читает session logs и не делает выводов о неиспользуемых skills:

```bash
npm run agent-skills:audit
```

Отчет пишется в ignored runtime folder:

```text
.agent-optimization/reports/skill-cleaner-YYYY-MM-DD.md
```

Если нужны heuristic unused candidates, включайте чтение локальных logs явно:

```bash
npm run agent-skills:audit -- --include-logs --months 3
```

Для OpenClaw/archived logs используйте расширенный режим только когда это действительно нужно:

```bash
npm run agent-skills:audit -- --deep-logs --months 6 --max-log-mb 800
```

Дополнительные roots подключаются вручную:

```bash
npm run agent-skills:audit -- --root ~/extra/skills
```

## Safety Rules

- Отчет является advisory only: команда не удаляет skills, не меняет `~/.codex/config.toml` и не редактирует plugin cache.
- `Unused Candidates` появляются только при явном `--include-logs`; отсутствие usage в logs не является доказательством, что skill можно удалить.
- `Trust Cards` показывают, есть ли review-карточки для всех найденных skills; high-attention targets показываются отдельным счетчиком.
- Перед удалением или отключением skill нужно вручную проверить kept copy, source of truth и наличие repo-local policy/live-ops смысла.
- Runtime outputs из `.agent-optimization/profile/`, `responses/`, `reports/`, `state/` и `outputs/` остаются ignored.
- `.agent-optimization/outputs/` является exact disposable task scratch в finish-profile: при подтверждённом cleanup конвейер фиксирует digest/reason/file count, повторно сверяет snapshot и удаляет root вместе с worktree. Повторно полезный browser script нужно до finish перенести в tracked `tests/e2e/*` или существующий QA seam; постоянную вторую копию runtime output не создавать.

## Skill Trust Cards

Skill trust card - это простой паспорт навыка: зачем он нужен, откуда взят, что ему разрешено, что запрещено, какие риски есть и чем проверять допуск.

Шаблон хранится здесь:

```text
.agent-optimization/skill-card-template.md
```

Карточки лежат здесь:

```text
.agent-optimization/skill-cards/
```

Сгенерировать недостающие карточки для всех найденных skills можно так:

```bash
npm run agent-skills:audit -- --write-cards
```

Генератор создает только отсутствующие карточки и не перезаписывает ручные карточки. Новые карточки получают статус `generated-review`: это означает "есть паспорт для инвентаря, но владелец еще не просмотрел источник вручную".

Текущий аудит показывает два уровня coverage:

- `skill_targets`: все skills, которые сейчас видит аудит.
- `high_attention_targets`: проектные candidate skills из `.agent-optimization/skills/` и repo-local skills с исполняемыми helper-файлами или `scripts/`.

Карточка не делает навык автоматически безопасным. Она только фиксирует понятный review contract перед тем, как навык использовать шире или переносить в governance.

## Постоянный health-check

Короткий режим для создания недостающих карточек в task-worktree:

```bash
npm run agent-skills:health
```

Он делает безопасный audit без чтения session logs, создает недостающие карточки, пишет полный отчет в ignored `.agent-optimization/reports/skill-health.md` и хранит локальный отпечаток инвентаря в ignored `.agent-optimization/state/skill-health-state.json`.

Минимальный ожидаемый вывод:

```text
Skill health: PASS
Skills: 102
Coverage: 102/102
Missing: 0
Inventory changed: no
Manual attention: no
```

Если после установки или обновления skills/plugins появилось `Inventory changed: yes`, нужно смотреть только новые/измененные карточки и любые `Missing`/`High-attention missing` счетчики. Это не требует читать весь полный отчет.

Для постоянной автоматизации на стабильном workspace используется read-only monitor:

```bash
npm run agent-skills:monitor
```

Он не создает карточки и не меняет tracked файлы. Monitor только замечает изменение инвентаря после установки/обновления skills/plugins и пишет ignored `.agent-optimization/reports/skill-monitor.md` + `.agent-optimization/state/skill-monitor-state.json`. Если monitor сообщает `Inventory changed: yes` или ненулевые missing-счетчики, следующий безопасный шаг - открыть task-worktree и запустить `npm run agent-skills:health`.

## Критерии приемки

- Команда показывает budget, inventory, description candidates, duplicates, unused candidates only with explicit logs, and root summary.
- Команда показывает trust-card coverage для всех найденных skills и отдельный счетчик для high-attention targets.
- После `npm run agent-skills:audit -- --write-cards` отчет должен показывать `missing_skill_targets: 0`.
- После установки или обновления skills/plugins запуск `npm run agent-skills:monitor` должен показать, изменился ли инвентарь, без tracked-мутаций в стабильном workspace.
- В task-worktree запуск `npm run agent-skills:health` должен создать недостающие карточки без ручного копипаста.
- Ни один запуск не меняет личные Codex/OpenClaw skill roots.
- Для изменений в agent behavior есть eval spec в `.memory-bank/eval-specs/`.
