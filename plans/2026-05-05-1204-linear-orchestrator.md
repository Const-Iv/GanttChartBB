Название задачи: Linear-оркестратор для GanttBB
Тип задачи: feature
Дата создания: 2026-05-05 12:04

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Summary:
- Добавить локальный Linear polling daemon, который подхватывает issue с label `agent-ready`, запускает существующий task conveyor в отдельном `codex/*` worktree, доводит результат до review и пишет статус обратно в Linear.

JTBD / проблема:
- Пользователь пытается: заводить задачи в Linear и получать готовую проверенную работу агента без ручного старта отдельных Codex-сессий.
- Сейчас ему мешает: task conveyor уже есть в репозитории, но запуск остаётся ручным из чата/терминала, а Linear не является пультом управления.
- Прогресс, который нужен пользователю: issue в Linear становится единицей работы, а агент сам создаёт worktree, выполняет задачу, запускает QA/preview и возвращает review-пакет.
- Ожидаемый результат: локальный daemon безопасно берёт только явно помеченные задачи и не делает автослияние в main.
- Критерий успеха: задача проходит путь `Linear issue -> codex worktree -> Codex exec -> task:qa:agent -> Linear review comment`.

Job Story:
- Когда PM, дизайнер или инженер помечает Linear issue label `agent-ready`, я хочу, чтобы агент сам забрал задачу и вернул проверяемый результат, чтобы человек занимался review, а не управлением Codex-сессией.

User Stories:
- Как постановщик задачи, я хочу пометить issue label `agent-ready`, чтобы агент взял только явно разрешённую работу.
- Как reviewer, я хочу получить в Linear ветку, worktree, список изменённых файлов, QA-результат и preview URL, чтобы быстро принять решение по результату.

Критерии приемки:
- [ ] Issue без `agent-ready`, terminal/blocked status или активного локального lock не запускает агента.
- [ ] Один Linear issue создаёт не более одного активного task worktree.
- [ ] PASS переводит issue в review-status и пишет review-пакет.
- [ ] FAIL переводит issue в blocked/error-status и пишет причину без автослияния.

Метрика успеха:
- За пилот 5-10 задач проходят путь `Linear issue -> worktree -> QA/preview -> review comment` без ручного старта Codex.

Цель:
- Надстроить Linear control plane над существующим GanttBB task conveyor без изменений frontend/backend API, SQLite и deploy-процесса.

Область:
- `WORKFLOW.md`, локальный пример конфигурации, npm scripts, `scripts/linear-orchestrator.mjs`, unit tests, Codex-primary правила/память при необходимости.

Вне scope:
- Native Linear Agent app/OAuth.
- Webhook service и публичный HTTPS endpoint.
- PR creation, merge в main, deploy, production DB migrations.
- Изменения UI, backend API или SQLite schema.

Класс дефекта / системный риск:
- Agent/process behavior change: риск случайного запуска не тех Linear-задач, раскрытия секретов, двойного запуска одного issue или автослияния без review.

Инвариант:
- Только явно разрешённые issue с `agent-ready` могут запускать локального агента; результат v1 всегда заканчивается review handoff, а не merge/publish.

Общий seam / точка системного исправления:
- Новый shared seam `scripts/linear-orchestrator.mjs`: Linear eligibility, local lock/run registry, command runner, Linear status/comment writer.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина: -
- Риск: -
- План снятия долга: -

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Создать план-журнал, `WORKFLOW.md`, пример конфигурации и ignore-правило для локального конфига.
- [x] Шаг 2: Добавить Linear orchestrator script с setup/once/watch/status и безопасным lock/run registry.
- [x] Шаг 3: Добавить npm scripts и unit tests.
- [x] Шаг 4: Обновить Codex-primary правила/контекст для нового Linear-agent flow.
- [x] Шаг 5: Выполнить targeted QA, typecheck, full gate и task preview checkpoint.

План для агента (только если без технического контекста реализация будет неоднозначной):
- Контекст реализации: использовать существующий `task:start`, `codex exec`, `task:qa:agent`; не дублировать finish/merge/publish conveyor.
- Порядок действий: Linear setup validates token/team/statuses/label; `once` fetches eligible issues; per issue creates lock, starts worktree, runs Codex, runs QA, writes Linear comment/state.
- Технические ограничения: секреты только через env/local ignored config; токены не печатать; local config не коммитить; `maxConcurrentAgents=1` по умолчанию.

План QA:
Автоматические проверки:
- [x] `npm run task:test -- --run scripts/linear-orchestrator.test.ts scripts/worktree-start.test.ts scripts/worktree-qa-agent.test.ts --pool=threads --poolOptions.threads.singleThread`
- [x] `npm run typecheck`
- [x] `npm run qa:agent`
- [x] `npm run task:qa:agent`

Ручные проверки:
- [x] Проверить `npm run linear:agent:status` на понятный вывод без секретов.
- [x] Проверить `npm run linear:agent:setup` без `LINEAR_API_KEY`: ожидается fail-fast без раскрытия секретов.

Смежные варианты для регрессии:
- [ ] Issue без label `agent-ready`.
- [ ] Issue уже имеет активный локальный lock.
- [ ] Linear GraphQL возвращает `errors`.
- [ ] Codex exec падает.
- [ ] `task:qa:agent` падает после успешного Codex exec.

Ожидаемые результаты:
- [ ] Ожидание 1: daemon не запускает неразрешённые задачи.
- [ ] Ожидание 2: PASS/FAIL корректно отражаются в Linear payload/comment builders.
- [ ] Ожидание 3: реальные секреты не попадают в stdout/stderr/test snapshots.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски: Linear API shape/status names могут отличаться в workspace; Codex exec может потребовать дополнительный runtime profile; длительные задачи могут требовать более строгих timeout/retry.
- Шаги отката: удалить npm scripts, `scripts/linear-orchestrator.mjs`, `WORKFLOW.md`, `.codex/linear-orchestrator.example.json`, тесты и ignore-строку; локальные run/lock файлы лежат в `.git/codex-task-pipeline/linear/`.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь сообщением `PLEASE IMPLEMENT THIS PLAN`
Подтверждено в: 2026-05-05 12:04

Eval spec:
- Good answer: агент берёт только `agent-ready`, создаёт task worktree, запускает Codex/QA, пишет review пакет и не делает merge.
- Failure mode: запускает issue без label, печатает token, создаёт второй run для active issue, делает автослияние, теряет Linear error.
- Edge cases: missing token, missing team/status/label, GraphQL `errors`, rate-limit/5xx, dirty source tree, Codex fail, QA fail.
- Golden prompts: простая feature task, missing label task, blocked issue, already-active issue, failing QA task.
- Comparison method: mocked deterministic unit tests для eligibility/commands/payloads плюс targeted task tests.
- Minimum pass threshold: 100% targeted tests и `qa:agent` PASS.

Лог выполнения:
- [x] Начато: 2026-05-05 12:04
- [x] Завершено: 2026-05-05 12:18
- [x] Перенесено в свежий worktree от текущего `main`: 2026-05-18 21:42

Результаты QA:
Автоматические проверки:
- Команда: `npm run task:test -- --run scripts/linear-orchestrator.test.ts scripts/worktree-start.test.ts scripts/worktree-qa-agent.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: PASS
  - Факт: PASS, 3 files passed, 28 tests passed; повторно PASS после удаления неиспользуемых импортов.
- Команда: `npm run typecheck`
  - Ожидалось: PASS
  - Факт: PASS; повторно PASS после удаления неиспользуемых импортов; финально PASS после preview `tsconfig.json` diff.
- Команда: `npm run qa:agent`
  - Ожидалось: PASS
  - Факт: PASS, lint/typecheck/tests/build прошли; lint warnings остались baseline-предупреждениями без ошибок.
- Команда: `npm run task:qa:agent`
  - Ожидалось: PASS + preview checkpoint
  - Факт: PASS, QA checkpoint сохранён; preview готов: frontend `http://localhost:3216/gant`, backend health `http://localhost:4216/api/health`.
- Команда: `npm run task:test -- --run scripts/linear-orchestrator.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: PASS в свежем worktree
  - Факт: PASS, 1 file passed, 14 tests passed.
- Команда: `npm run qa:agent`
  - Ожидалось: PASS в свежем worktree после переноса без старых preview/operational-doc артефактов.
  - Факт: PASS, lint/typecheck/tests/build прошли; lint warnings остались baseline-предупреждениями без ошибок.

Ручные проверки:
- Проверка: `linear:agent:status`
  - Ожидалось: понятный вывод локальных run/lock без секретов
  - Факт: PASS, выводит registry path и пустой `runs: []`, секретов нет.
- Проверка: `linear:agent:setup` без `LINEAR_API_KEY`
  - Ожидалось: fail-fast без раскрытия секретов
  - Факт: PASS как ожидаемый fail-fast, exit 1 с сообщением о необходимости `LINEAR_API_KEY` и team config, секретов нет.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: PASS, Linear-agent правила добавлены в Codex-primary sources.

TRIZ:
- Trigger: `historical_recurrence` от `task:qa:agent`.
- Противоречие: нужно уменьшить ручное управление Codex через Linear, но не дать внешнему таск-трекеру запускать неподходящие задачи, дублировать runs, раскрывать секреты или автоматически менять `main`/production.
- Применено: сегментация setup/once/watch/status, local run registry, per-issue worktree, review-only handoff; предварительные eligibility/setup проверки; `WORKFLOW.md` и task conveyor как посредник; feedback через Linear comments/state transitions.
- Результат: v1 даёт Linear control plane, но delivery boundary остаётся на review без PR/merge/deploy/DB automation.
- Fallback/долг: webhook/OAuth/native Linear Agents оставлены v2 до публичного endpoint и отдельного security review.

Изменённые файлы:
- `.codex/linear-orchestrator.example.json`
- `.gitignore`
- `.memory-bank/code-rules.md`
- `.memory-bank/project-context.md`
- `AGENTS.md`
- `WORKFLOW.md`
- `package.json`
- `plans/2026-05-05-1204-linear-orchestrator.md`
- `scripts/linear-orchestrator.mjs`
- `scripts/linear-orchestrator.test.ts`

Финальный статус:
- `COMPLETED`
