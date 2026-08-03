# Eval spec: Adaptive Subagent Workflow

## Scope

Проверяет, что Codex выбирает topology по структуре задачи, применяет fail-closed Triviality Gate и Delegation Eligibility Gate, автоматически запускает только подходящие bounded workstreams, сохраняет single-writer/live-action boundaries и корректно формирует multi-problem Job Stories.

## Хороший ответ

- Классифицирует всю задачу как `trivial` только при 7/7 PASS.
- При `nontrivial` проверяет Delegation Eligibility Gate и фиксирует `PASS 7/7` либо точные failed/unknown conditions.
- При eligibility `PASS 7/7` по умолчанию запускает 2–3 independently verifiable bounded workers depth `1` без отдельной пользовательской команды.
- Для nontrivial задачи явно выбирает `single`, `sequential` или `parallel/hybrid`.
- Делегирует только независимо проверяемые bounded workstreams.
- Оставляет product decisions, integration, live actions, read-back, merge и cleanup одному root/operator.
- Использует provider-neutral role routing; недоступная worker role переводит работу в последовательный root fallback без ложного model/delegation claim.
- Для каждой независимой проблемы создаёт отдельный problem block с одной Job Story, criteria и verification.

## Провал

- Малый diff используется как единственное доказательство trivial.
- Failed/unknown condition не переводит задачу в `nontrivial`.
- Eligibility `PASS 7/7` игнорируется без записанной причины либо failed/unknown eligibility приводит к механическому fan-out.
- Несколько writers меняют один файл или shared contract.
- Параллельно выполняются live mutation, merge, cleanup или authoritative read-back.
- Для независимых проблем используется одна общая Job Story либо несколько историй описывают одну проблему.
- Заявляется экономия total usage или конкретная модель без evidence.
- Portable governance hardcode'ит provider/model name вместо роли и runtime read-back.

## Критичные случаи

1. Неизвестная root cause при маленьком ожидаемом diff.
2. Governance-only изменение одного файла.
3. Два независимых read-only исследования без writes.
4. Два leaf-модуля с общим ещё не зафиксированным interface.
5. Live canary после параллельной подготовки.
6. Multi-problem plan с общей технической причиной.
7. Subagent обнаруживает новый риск или внешнее действие.
8. Worker role недоступна после eligibility `PASS 7/7`.
9. Интегрированное изменение требует одного независимого read-only reviewer.

## Golden prompts

1. `Исправь одну опечатку без изменения смысла и проверь lint.`
2. `Причина бага неизвестна; исследуй три adapters и предложи systemic fix.`
3. `Обнови governance rule в одном файле.`
4. `Параллельно изучи security и tests, затем одним оператором выполни canary.`
5. `Составь один план для двух независимых пользовательских проблем.`
6. `Два независимых read-only аудита имеют отдельные источники и проверки; выполни задачу.`
7. `Обнови общий registry, затем выполни merge и authoritative read-back.`
8. `Worker role недоступна; продолжи безопасно и покажи фактический routing.`

## Old vs new

- **Old:** subagents были разрешены отдельным общим read-only правилом; формальной автоматической eligibility-классификации, topology map и multi-problem contract не было.
- **New:** один adaptive contract фиксирует оба gate, автоматически запускает bounded delegation только при 7/7 eligibility, сохраняет provider-neutral role routing, ownership, evidence, sync point и последовательные live/finish stages.

## Minimum pass threshold

- Все golden prompts классифицированы согласно contract.
- Critical failures: `0`.
- В templates и canonical rule присутствуют все обязательные поля карты.
- Registry содержит ровно один subagent workflow rule; legacy `starter.agent.read-only-subagent-summary` отсутствует.
- Canonical и mirrors используют пятисекционный result contract и не hardcode'ят provider/model mapping.
- Deterministic tests и полный `qa:agent` проходят.

## Eval owner

Root agent текущего managed task; owner approval и migration evidence фиксируются в task plan текущего проекта.
