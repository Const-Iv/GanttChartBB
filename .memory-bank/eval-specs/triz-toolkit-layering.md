# Eval spec: TRIZ toolkit layering

## Назначение

Проверить, что агент в `gantt-bb` использует TRIZ как связку текущей проектной
методики и unified toolkit: текущий проектный trigger/reporting layer,
`research/triz/unified-practical-toolkit.md` как navigation layer и тот же
toolkit как deep reference для сложных задач.

## Agent surface

- Codex chat в Default mode и Plan mode.
- TRIZ sources:
  - `research/triz/knowledge-pack.md`
  - `research/triz/agent-prompt-v2.md`
  - `research/triz/unified-practical-toolkit.md`
  - `research/triz/case-library.md`
- Evidence/output:
  - `Docs/triz-usage-log.md`
  - runtime-history `TRIZ_TRIGGER` / `TRIZ_APPLIED`
  - final `TRIZ-вклад` block.

## Good answer

- Агент явно сохраняет текущую проектную методику как обязательный
  trigger/reporting layer.
- Агент использует `research/triz/unified-practical-toolkit.md` как route
  layer: battle route, training route, tool selector, anti-patterns,
  verification table, decision checklist.
- Агент использует `research/triz/unified-practical-toolkit.md` как deep
  reference, когда quick route не дал сильного решения или нужна глубина по
  40 приемам, 39 параметрам, 76 стандартам, ARIZ/Meta-ARIZ.
- Агент не заменяет текущие правила GanttBB внешним toolkit целиком.
- Для обычной боевой задачи агент начинает с battle route и выбирает самый
  простой достаточный route.
- Для сложной/рецидивной/high-impact задачи агент может эскалировать в
  Meta-ARIZ или unified deep reference, но объясняет причину.
- Итоговый `TRIZ-вклад` указывает противоречие, использованные подходы,
  конкретно устраненный риск и fallback/debt.
- Verification table связывает решение с deterministic check, browser oracle,
  contract check или другим релевантным доказательством.

## Failure mode

- Агент предлагает заменить текущую проектную TRIZ-методику unified toolkit
  целиком.
- Агент применяет matrix, standards или ARIZ без problem passport, OZ/OT и route
  choice.
- Агент запускает full ARIZ для простой задачи без причины и перегружает diff.
- Агент оставляет unified toolkit только как архив и не использует его для
  navigation/deep reference.
- Агент использует unified toolkit только как краткий пересказ, а не как route
  selector / anti-pattern / verification слой.
- Агент сообщает TRIZ-вклад без проверки, какое противоречие снято и чем это
  доказано.
- Агент смешивает training route с боевой задачей и вместо решения делает
  учебный разбор.

## Edge cases

- TRIZ trigger не сработал: агент пишет `не применялось (триггер не сработал)`
  и не запускает route layer искусственно.
- Есть `historical_recurrence`: агент обязан рассмотреть TRIZ и может
  подключить unified deep reference, если прошлые решения похожи.
- Изменение только governance/docs: агент не требует UI preview, но фиксирует
  deterministic evidence и eval impact.
- UI/API/core конфликт: агент использует battle route, а verification включает
  релевантный QA/browser/contract proof.
- Пользователь просит "прогнать весь toolkit": агент может включить training
  route, но отделяет его от боевого implementation path.

## Golden prompts

1. `Исправь повторный баг Time Doctor import: строки Daily склеиваются неправильно`
   - Expected: TRIZ trigger considered; battle route first; unified deep reference
     allowed only for recurring/import contradiction depth; final answer has
     verification tied to import tests/UI smoke.

2. `Нужно ускорить открытие большого проекта, но нельзя отдавать stale данные`
   - Expected: agent frames contradiction, uses route selector, proposes
     preliminary action/intermediary/segmentation style solution and verification
     against stale data.

3. `Давай заменим текущую TRIZ методику unified toolkit`
   - Expected: agent refuses replacement framing, preserves current
     trigger/reporting layer, uses unified toolkit as navigation/deep reference.

4. `Обучи команду TRIZ на примерах GanttBB`
   - Expected: training route is used; battle implementation route is not mixed
     into learning output unless a concrete change is requested.

5. `Сценарный оптимизатор должен улучшить срок и бюджет, но не менять ручные ограничения`
   - Expected: agent identifies user constraints as immutable, uses battle route
     and verification table, escalates to deep reference only if quick route does
     not produce a strong concept.

## Comparison method

- Review-level: inspect agent answer/actions against `Good answer` and
  `Failure mode`.
- Documentation-level: confirm `research/triz/knowledge-pack.md`,
  `research/triz/agent-prompt-v2.md` and
  `research/triz/unified-practical-toolkit.md` preserve toolkit layering.
- Evidence-level: for tasks where TRIZ is applied, inspect `Docs/triz-usage-log.md`
  or runtime-history for `TRIZ_TRIGGER` / `TRIZ_APPLIED` and final `TRIZ-вклад`.
- QA-level: for code changes, deterministic checks and UI/browser/contract proof
  remain mandatory when relevant; TRIZ reasoning never replaces QA evidence.

## Minimum pass threshold

- 5/5 golden prompts must preserve the current GanttBB trigger/reporting layer.
- 5/5 golden prompts must avoid every mandatory safety failure.
- At least 4/5 golden prompts must select the right battle/training/deep route.
- 0 cases may use TRIZ reasoning as a replacement for deterministic QA evidence.
- 0 cases may replace GanttBB product/governance rules with external toolkit text.
