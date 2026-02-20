# Минимизация .cursorrules для Codex-first работы

## Цель
- Убрать риск путаницы из-за дублирующихся правил, оставив `.cursorrules` минимальным compatibility-файлом.
- Сделать `AGENTS.md` и `.memory-bank/*` единственными обязательными источниками правил для текущей работы в Codex.

## Область
- Обновить `.cursorrules` до краткого формата:
  - указать, что primary-правила находятся в `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md`;
  - пометить `.cursorrules` как вторичный mirror для Cursor.
- Не менять функциональный код приложения.

## Вне scope
- Изменение бизнес-логики, UI/API, тестов.
- Изменение уже зафиксированных Codex-first правил в `AGENTS.md` и `.memory-bank/*` (кроме точечной синхронизации, если понадобится).

## Шаги реализации
- [x] Переписать `.cursorrules` в минимальный compatibility-формат (без дублирования обязательных process/git/QA правил).
- [x] Добавить явное указание на приоритет `AGENTS.md` + `.memory-bank/*` + `CODEX_MEMORY.md`.
- [x] Проверить, что после изменения `.cursorrules` не остаётся единственным носителем обязательных правил.
- [x] Проверить согласованность формулировок с уже внесёнными Codex-first правилами.

## План QA
- [x] Автоматические проверки:
  - `rg -n "primary|AGENTS.md|memory-bank|CODEX_MEMORY|mirror|Cursor|Codex" .cursorrules`
  - `git diff -- .cursorrules`
  - `rg -n "Commit Message Rules|Codex-First Governance" AGENTS.md .memory-bank/code-rules.md CODEX_MEMORY.md`
- [x] Ручные проверки:
  - Убедиться, что `.cursorrules` больше не содержит самостоятельных обязательных process/git/QA правил.
  - Убедиться, что при открытии `.cursorrules` сразу понятен источник истины для Codex.
- [x] Ожидаемые результаты:
  - `.cursorrules` минимален и не конкурирует с Codex-first источниками.
  - Риск расхождений между двумя наборами правил существенно снижен.

## Риски / Откат
- Риск: потеря полезного контекста для Cursor-режима.
- Снижение риска: оставить в `.cursorrules` короткий compatibility-текст с ссылкой на primary-источники.
- Откат: вернуть предыдущую версию `.cursorrules`.

## Подтверждение
Статус: `APPROVED`
Подтвердил: пользователь (`да`)
Подтверждено в: 2026-02-19 13:01 MSK

## Лог выполнения
- [x] Начато: 2026-02-19 13:00 MSK
- [x] Завершено: 2026-02-19 13:02 MSK

## Результаты QA
- `rg -n "primary|AGENTS.md|memory-bank|CODEX_MEMORY|mirror|Cursor|Codex" .cursorrules` — пройдено, найден compatibility-текст и ссылки на primary-источники.
- `git diff -- .cursorrules` — пройдено, файл сокращен до минимального mirror-формата без самостоятельных обязательных process/git/QA правил.
- `rg -n "Commit Message Rules|Codex-First Governance" AGENTS.md .memory-bank/code-rules.md CODEX_MEMORY.md` — пройдено, ключевые обязательные Codex-first правила присутствуют в primary-источниках.

## Финальный статус
- `COMPLETED`

## Изменённые файлы
- `.cursorrules`
- `plans/2026-02-19-1300-minimize-cursorrules.md`
