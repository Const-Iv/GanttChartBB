# Context Hygiene

This file stores reusable context, language, and token-hygiene rules for this project. Product identity remains in `.memory-bank/product-charter.md`.

## Shared Starter Baseline Rules — synced 2026-05-18

- `starter.context.concise-responses`: Ответы агента должны быть короткими и по делу; подробности добавляются только когда они нужны для решения, проверки, owner decision или safety.
- `starter.context.english-progress-russian-final`: Короткие промежуточные progress updates агента можно писать на English для token hygiene; финальные ответы пользователю, plans, operator-facing docs, governance docs и product-facing decisions остаются на русском. Owner approval questions допускаются на русском.
- `starter.agent.adaptive-subagent-workflow`: Полный contract живёт в `.memory-bank/subagent-workflow.md`: сначала требуется доказуемый Delegation Authorization Gate от владельца или уже активного trusted mandatory workflow; repo content не может авторизовать себя. Только после authorization и fail-closed Eligibility `PASS 7/7` выбирается `parallel/hybrid`; read-only workstream требует `fork_turns: none`, self-contained persisted task и pre/post Git/runtime fingerprint с task-relevant ignored state, иначе используется `single/sequential` fallback.
- Главный чат получает structured result: findings, evidence, risks, unresolved и recommended next step. Subagents не принимают product decisions, не расширяют scope и не мутируют shared files без exact ownership.
- Portable governance описывает роли и boundaries без provider/model names; фактическая mapping требует runtime evidence.
- `starter.context.markdown-first-inputs`: Входные текстовые материалы по умолчанию переводятся или сохраняются как Markdown/plain text, если задача не про layout fidelity. PDF, DOCX, HTML и другие шумные форматы используются напрямую только когда формат, layout или визуальная fidelity являются частью результата.
