# Context Hygiene

This file stores reusable context, language, and token-hygiene rules for this project. Product identity remains in `.memory-bank/product-charter.md`.

## Shared Starter Baseline Rules — synced 2026-05-18

- `starter.context.concise-responses`: Ответы агента должны быть короткими и по делу; подробности добавляются только когда они нужны для решения, проверки, owner decision или safety.
- `starter.context.english-progress-russian-final`: Короткие промежуточные progress updates агента можно писать на English для token hygiene; финальные ответы пользователю, plans, operator-facing docs, governance docs и product-facing decisions остаются на русском. Owner approval questions допускаются на русском.
- `starter.agent.read-only-subagent-summary`: Для больших read-only анализов, ревью и независимых проверок можно использовать субагентов, когда текущая платформа и рабочий контракт это разрешают. Главный чат получает structured summary: findings, risks, checked files/sources, recommended next step. Субагенты не принимают product decisions за owner'а и не мутируют shared files без отдельного write scope.
- `starter.agent.adaptive-subagent-workflow`: Полный contract живёт в `.memory-bank/subagent-workflow.md`: каждый нетривиальный plan/spec проходит семиусловный fail-closed Triviality Gate, выбирает `single | sequential | parallel/hybrid`, запрещает overlapping writers и параллельные live actions и возвращает `findings`, `evidence`, `risks`, `unresolved`, `recommended next step`.
- `starter.context.markdown-first-inputs`: Входные текстовые материалы по умолчанию переводятся или сохраняются как Markdown/plain text, если задача не про layout fidelity. PDF, DOCX, HTML и другие шумные форматы используются напрямую только когда формат, layout или визуальная fidelity являются частью результата.
