# Context Hygiene

This file stores reusable context, language, and token-hygiene rules for this project. Product identity remains in `.memory-bank/product-charter.md`.

## Shared Starter Baseline Rules — synced 2026-05-18

- `starter.context.concise-responses`: Ответы агента должны быть короткими и по делу; подробности добавляются только когда они нужны для решения, проверки, owner decision или safety.
- `starter.context.english-progress-russian-final`: Короткие промежуточные progress updates агента можно писать на English для token hygiene; финальные ответы пользователю, plans, operator-facing docs, governance docs и product-facing decisions остаются на русском. Owner approval questions допускаются на русском.
- `starter.agent.adaptive-subagent-workflow`: Полный contract живёт в `.memory-bank/subagent-workflow.md`: после fail-closed Triviality Gate root применяет Delegation Eligibility Gate; `PASS 7/7` автоматически выбирает `parallel/hybrid` с 2–3 bounded workers depth `1`, а failed/unknown condition или недоступная role фиксирует `single/sequential` fallback.
- Главный чат получает structured result: findings, evidence, risks, unresolved и recommended next step. Subagents не принимают product decisions, не расширяют scope и не мутируют shared files без exact ownership.
- Portable governance описывает роли и boundaries без provider/model names; фактическая mapping требует runtime evidence.
- `starter.context.markdown-first-inputs`: Входные текстовые материалы по умолчанию переводятся или сохраняются как Markdown/plain text, если задача не про layout fidelity. PDF, DOCX, HTML и другие шумные форматы используются напрямую только когда формат, layout или визуальная fidelity являются частью результата.
