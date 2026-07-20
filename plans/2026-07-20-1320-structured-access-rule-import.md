# Перенос правила structured access

## Связь с charter проекта

GanttBB сохраняет безопасный task conveyor, deterministic QA и локальную продуктовую специфику. Правило меняет только порядок доступа агента к внешним источникам и не затрагивает UI, API, SQLite или доменную логику.

## Цель

Перенести из New Project Starter только `starter.access.structured-first-ui-last` и зафиксировать его одинаково в canonical и mirror governance surfaces.

## Контекст

- Starter HEAD: `9ce333fb16bf8b81e18c04e41225b8dfdf81b01f`.
- Rule-share snapshot: `runtime/rule-share/scans/rule-share-2026-07-20-101811456Z.json`.
- Проект имеет статус `ready`; это единственный missing rule.
- Finish, merge и publish не входят в текущий этап.

## Job Story

Когда агенту GanttBB нужно получить данные из внешнего сервиса, я хочу, чтобы он сначала использовал самый точный структурированный и безопасный канал, чтобы не тратить время на UI-навигацию и не превращать browser в скрытый runtime fallback.

## Входные данные

- Portable policy и registry entry из New Project Starter.
- Существующие product charter, governance mirrors и QA gates GanttBB.

## Ожидаемый результат

- Добавлен canonical policy.
- Rule id зарегистрирован ровно один раз с downstream traceability.
- Canonical и mirror surfaces синхронизированы.
- Product charter, adapters, profiles, SQLite и runtime state не изменены.

## Критерии приёмки

- [x] Импорт ограничен `starter.access.structured-first-ui-last`.
- [x] URL сам по себе не выбирает Chrome.
- [x] Browser и Computer Use допустимы только после установленного gap/oracle.
- [x] Product runtime сохраняет project-native adapter.
- [x] External writes сохраняют approval/read-back gate.
- [x] Targeted regression и полный project QA проходят.

## План проверки

1. Запустить focused policy/registry test.
2. Запустить `npm run qa:agent`.
3. Проверить diff на отсутствие product/runtime/data изменений.
4. Проверить rule id и required fragments focused regression-тестом; внешний scan по canonical `main` повторяется после отдельного publish gate.

## Eval spec

`.memory-bank/eval-specs/structured-access-policy.md`.

## План для агента

- [x] Прочитать charter и routed governance.
- [x] Добавить policy, registry entry, mirrors и Eval spec.
- [x] Добавить deterministic regression guard.
- [x] Выполнить QA и записать evidence.
- [x] Остановиться до finish/merge/publish.
