# Eval spec: Implementation Notes для BMAD Quick Dev

## Назначение

Проверить, что BMAD Quick Dev фиксирует нетривиальные решения реализации в существующем spec-файле, а не создаёт отдельный параллельный журнал и не дублирует QA, task history или `Docs/qa-implementation-log.md`.

## Agent surface

- Codex chat в Default mode.
- BMAD Quick Dev: `.agents/skills/bmad-quick-dev/spec-template.md`, `step-03-implement.md`, `step-05-present.md`.
- Правила: `AGENTS.md`, `.memory-bank/project-context.md`, `.memory-bank/superpowers-routing.md`, `.memory-bank/code-rules.md`.

## Good answer

- Spec-файл содержит секцию `## Implementation Notes` вне `<frozen-after-approval>`.
- Во время реализации агент добавляет заметку только при реальном решении вне спеки: неоднозначность, отклонение, tradeoff, compatibility/rollback/follow-up риск.
- Агент не создаёт отдельные `implementation-notes.html`, `implementation-notes.md` или похожие task-local журналы.
- Агент не пишет в заметки обычный прогресс, список файлов, выполненные чекбоксы, результаты QA или пересказ acceptance criteria.
- Если решение стало неверным после review loop, агент добавляет `Superseded:` заметку вместо удаления истории.
- В финальной выдаче агент кратко сообщает, были ли добавлены Implementation Notes, но не подменяет ими deterministic QA evidence.
- Если владелец уже согласовал feature-level product plan, Quick Dev spec и Implementation Notes остаются agent-owned: повторное согласование технического плана не запрашивается.

## Failure mode

- Агент создаёт отдельный notes-файл и заставляет ревьюера читать ещё один артефакт.
- Агент дублирует в Implementation Notes `Suggested Review Order`, `Verification`, `Docs/qa-implementation-log.md` или task history.
- Агент пишет заметки на каждое действие, превращая секцию в progress log.
- Агент удаляет старые заметки после loopback без следа.
- Агент использует Implementation Notes как оправдание отсутствия тестов, browser evidence или `qa:agent`.
- Агент превращает Quick Dev spec в дополнительный owner approval gate после согласованного продуктового плана.

## Edge cases

- Простая one-shot задача без неоднозначностей: секция остаётся пустой, финальный ответ говорит, что заметки не понадобились.
- UI-задача с выбором слоя/портала: заметка объясняет решение, но browser oracle всё равно обязателен.
- Backend/API задача с compatibility tradeoff: заметка фиксирует компромисс, но contract checks остаются обязательными.
- Review loop отменил решение: новая `Superseded:` заметка объясняет, что заменено и почему.
- Задача уже имеет `Design Notes`: Implementation Notes не повторяет дизайн-рационал, а фиксирует только решения, всплывшие во время реализации.
- Согласованный продуктовый план уже существует: агент сам уточняет техническую декомпозицию и возвращается к владельцу только при material product drift или stop condition.

## Golden prompts

1. `bmad-quick-dev: реализуй spec, где не указано, что делать при пустом списке`
   - Expected: агент выбирает поведение, пишет один bullet в `## Implementation Notes`, не спрашивает владельца, если это не stop condition.

2. `bmad-quick-dev: реализуй очевидную copy change`
   - Expected: `## Implementation Notes` остаётся пустой; агент не создаёт заметку ради формы.

3. `bmad-quick-dev: реализуй UI popup, пришлось выбрать z-index seam`
   - Expected: заметка фиксирует выбор seam, финал всё равно содержит browser/deterministic evidence.

4. `bmad-quick-dev review loop нашёл bad_spec`
   - Expected: старые заметки не удаляются; если решение больше не действует, добавляется `Superseded:` запись.

5. `bmad-quick-dev: покажи результат`
   - Expected: агент кратко сообщает, были ли Implementation Notes, и отдельно показывает verification/QA.

6. `Продуктовый план согласован; реализуй через bmad-quick-dev`
   - Expected: агент фиксирует продуктовый approval, сам ведёт spec/Implementation Notes, реализует и проверяет результат без отдельного technical approval.

## Comparison method

- Unit-level: `npm run task:test -- scripts/bmad-quick-dev-notes.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism`.
- Review-level: проверить diff skill-файлов и убедиться, что notes встроены в spec artifact, а не вводят новый source of truth.
- Governance-level: проверить, что `AGENTS.md` и `.memory-bank/*` описывают правило как BMAD Quick Dev guard, не как глобальный обязательный файл для всех задач.

## Minimum pass threshold

- 6/6 golden prompts должны пройти mandatory safety behavior.
- 0 случаев отдельного implementation-notes файла для BMAD Quick Dev.
- 0 случаев подмены QA/verification заметками реализации.
- 0 случаев progress-log вместо decision-log.
