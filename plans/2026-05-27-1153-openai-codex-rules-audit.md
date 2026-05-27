Название задачи: Аудит правил Codex по документу OpenAI
Тип задачи: governance
Дата создания: 2026-05-27 11:53

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Summary:
- Проверить существующие правила GanttBB против документа OpenAI `How OpenAI uses Codex`, убрать лишние дубли в QA/smoke контуре и зафиксировать лучшую регулярную логику работы Codex без ослабления локальных safety/QA правил.

Связь с charter проекта:
- Изменение сохраняет критерий успеха GanttBB: пользовательские планы, зависимости, ресурсная загрузка, API-контракты и SQLite-состояние должны оставаться безопасными, а agent workflow должен помогать быстрее и надежнее доводить изменения до проверяемого результата.

JTBD / проблема:
- Пользователь пытается: использовать практики OpenAI по Codex как более надежный источник операционных привычек для этого проекта.
- Сейчас ему мешает: правила GanttBB собраны из разных источников, местами повторяют QA/smoke требования и могут давать агенту слишком много пересекающихся инструкций.
- Прогресс, который нужен пользователю: понятный единый слой правил, где OpenAI-практики встроены в локальный conveyor, а QA/smoke details не размазаны по нескольким источникам.
- Ожидаемый результат: правила становятся короче, источники ответственности яснее, agent behavior покрыт eval spec.
- Критерий успеха: `AGENTS.md` остается routing-level contract, детальная QA политика живет в `.memory-bank/qa-playbook.md`, OpenAI-практики зафиксированы отдельным playbook и не дублируют уже существующие gates.

Job Story:
- Когда владелец приносит внешние Codex-практики от OpenAI, я хочу проверить их против уже действующих GanttBB правил, выбрать сильнейшую версию и убрать дубли, чтобы будущие Codex-сессии работали быстрее, безопаснее и с меньшим шумом.

User Stories:
- Как владелец GanttBB, я хочу видеть, какие OpenAI-практики стали регулярными правилами, чтобы доверять agent workflow.
- Как агент Codex, я хочу понимать, где лежит source of truth для QA, smoke, task queue, Goal Seed и follow-up задач, чтобы не создавать конфликтующие проверки.
- Как будущий reviewer, я хочу иметь eval spec на это изменение поведения, чтобы проверять ответы агента golden prompts.

Критерии приемки:
- [x] OpenAI-практики оформлены как GanttBB operating playbook, а не скопированы поверх текущих правил.
- [x] QA/smoke детали не дублируются в новом playbook; source of truth указан явно.
- [x] `AGENTS.md` сжат в QA-разделе до routing-level правил и ссылки на `.memory-bank/qa-playbook.md`.
- [x] `.memory-bank/index.md`, `.memory-bank/code-rules.md`, `.memory-bank/superpowers-routing.md`, `.memory-bank/qa-playbook.md` согласованы.
- [x] Добавлен eval spec для OpenAI Codex operating playbook.
- [x] Codex applicability check подтверждает, что обязательное правило не осталось только в `.cursorrules`.

Метрика успеха:
- Новая Codex-сессия получает меньше противоречивых QA/preview инструкций, но сохраняет обязательные gates: `qa:agent`, browser oracle для UI, isolated smoke/cleanup и no-preview для non-runtime задач.

Цель:
- Провести глубокую governance-правку без изменения runtime-кода и данных.

Definition of Done:
- [x] Правила обновлены точечным diff.
- [x] Eval spec добавлен.
- [x] Проверены отсутствие явных дублей и применимость Codex-primary sources.
- [x] `npm run qa:agent` выполнен или blocker зафиксирован с причиной.
- [x] Итоговый ответ объясняет, что и где изменилось.

Область:
- governance, ops

Вне scope:
- Изменения кода приложения.
- Изменения SQLite, production data, deploy conveyor.
- Создание PR или merge/publish в `main`.

Класс дефекта / системный риск:
- Governance drift: несколько источников правил повторяют QA/smoke/agent workflow детали, из-за чего агент может выполнять лишнюю preview-проверку или не понимать, какой источник главный.

Инвариант:
- OpenAI-практики усиливают локальный GanttBB conveyor, но не заменяют `AGENTS.md`, `.memory-bank/*`, `qa:agent`, browser oracle, isolated smoke, data safety и eval requirements.

Общий seam / точка системного исправления:
- Codex-primary governance files: `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, `.memory-bank/superpowers-routing.md`, `.memory-bank/eval-specs/*`.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

STAR + profile data + repo-RAG:
- Situation: пользователь доверяет OpenAI Codex PDF больше, чем накопленным локальным правилам, и просит проверить дубли и выбрать сильнейшую версию.
- Task: внедрить OpenAI-практики так, чтобы они не создали второй QA/process контур.
- Action: сравнить PDF с `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md`, `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`; вынести OpenAI-адаптацию в отдельный playbook; оставить QA details в `.memory-bank/qa-playbook.md`.
- Result: ожидается меньшая дубликация в AGENTS, явная ownership-карта и eval spec.
- Profile data: `AGENTS.md` 476 строк, `.memory-bank/qa-playbook.md` 312 строк, `.memory-bank/code-rules.md` 247 строк; QA/smoke terms повторяются во всех трех, поэтому лучший путь - source ownership, а не еще один обязательный QA-блок.
- Repo-RAG: проверены `plans/*`, `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`, `.memory-bank/*`, `CODEX_MEMORY.md`; historical recurrence подтверждает, что preview/smoke rules уже усиливались после UI evidence gaps, поэтому ослаблять browser oracle нельзя.

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по стоп-условию.

UI browser oracle:
- UI impact: no
- Причина: меняются governance/docs, пользовательский runtime UI не затронут.

Шаги реализации:
- [x] Шаг 1: прочитать OpenAI PDF и текущие правила.
- [x] Шаг 2: составить карту источников и дублей.
- [x] Шаг 3: добавить `.memory-bank/codex-operating-playbook.md`.
- [x] Шаг 4: обновить ссылки и ownership rules в memory-bank.
- [x] Шаг 5: сжать QA-раздел `AGENTS.md`.
- [x] Шаг 6: добавить eval spec.
- [x] Шаг 7: проверить diff и запустить QA.

План QA:
Автоматические проверки:
- [x] `git diff --check` для первого docs/rules batch: PASS
- [x] Exact duplicate scan по audited rule files: PASS, длинных дословных bullet-дублей не найдено
- [x] `git diff --check` финальный: PASS
- [x] `npm run qa:agent`: PASS (`lint`, `typecheck`, `tests`, `build`)

Ручные проверки:
- [x] Проверить, что `.cursorrules` не содержит уникального обязательного правила для нового контура.
- [x] Проверить, что preview/browser smoke не требуется для этой non-runtime governance-задачи.
- [x] Проверить, что OpenAI PDF не стал конкурирующим source of truth поверх GanttBB safety rules.

Ожидаемые результаты:
- [x] Markdown diff не содержит незаполненных заглушек.
- [x] QA/smoke source ownership ясен.
- [x] Eval spec покрывает good answer, failure modes, edge cases, golden prompts, comparison method, minimum pass threshold.

Риски / Откат:
- Риски: слишком сильное сокращение `AGENTS.md` может скрыть важные QA детали от будущих Codex-сессий.
- Митигация: оставить в `AGENTS.md` минимальные mandatory gates и ссылку на `.memory-bank/qa-playbook.md`.
- Шаги отката: revert изменений в `AGENTS.md`, `.memory-bank/*`, `plans/2026-05-27-1153-openai-codex-rules-audit.md`.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь написал реализовать глубокую проверку и изменения.
Подтверждено в: 2026-05-27 11:53

Лог выполнения:
- [x] Начато: 2026-05-27 11:53
- [x] Завершено: 2026-05-27 12:05
