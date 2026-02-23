Название задачи: Конвейер деплоя 0→1→2 с авто-переходом и остановкой на ошибке
Тип задачи: feature | behavior-change
Дата создания: 2026-02-23 16:01

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Внедрить единый CLI-конвейер деплоя `deploy:agent`, который выполняет шаги 0→1→2 последовательно, останавливается на первой ошибке, выводит диагностику и команду возобновления с проблемного шага.
- Формализовать chat-trigger и правила деплоя в governance/memory файлах.

Область:
- Скрипт деплоя: `scripts/deploy-agent.mjs`.
- Unit-тесты скрипта: `scripts/deploy-agent.test.ts`.
- Интеграция npm-команды: `package.json`.
- Обновление deployment-инструкции: `Docs/Инструкция по деплою проекта _Gantt-bb_.md`.
- Обновление governance/memory: `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/project-context.md`, `CODEX_MEMORY.md`, `.cursorrules`.
- Фиксация QA-результатов в `Docs/qa-implementation-log.md`.

Вне scope:
- Изменение серверной инфраструктуры, Dockerfile/compose или Nginx-конфигов на сервере.
- Изменение бизнес-логики фронтенда/бэкенда вне деплой-конвейера.
- Автоматический запуск реального прод-деплоя без явной команды пользователя.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Добавить `scripts/deploy-agent.mjs` с шагами 0→1→2, dry-run, `--from-step/--to-step`, stop-on-error и resume-command.
- [x] Шаг 2: Добавить unit-тесты `scripts/deploy-agent.test.ts` по acceptance-сценариям.
- [x] Шаг 3: Подключить `npm run deploy:agent` в `package.json`.
- [x] Шаг 4: Обновить deployment-документ с разбивкой на части, критериями успеха и типовыми ошибками.
- [x] Шаг 5: Обновить governance/memory mirror-файлы под новый deploy-trigger и правила.
- [x] Шаг 6: Прогнать QA-команды, зафиксировать результаты и baseline/task classification.
- [x] Шаг 7: Заполнить финальный статус, Codex applicability check и список измененных файлов.

План QA:
Автоматические проверки:
- [x] `npm run typecheck`
- [x] `npm test -- scripts/deploy-agent.test.ts`
- [x] `npm run qa:agent`

Ручные проверки:
- [x] `npm run deploy:agent -- --dry-run` (ожидание: печатаются шаги/команды без мутаций)
- [x] Негативный прогон с ошибкой шага 1 (ожидание: `FAILED_STEP=1`, шаг 2 не запускается, есть resume-команда)

Ожидаемые результаты:
- [x] Конвейер выполняет шаги строго по порядку 0→1→2.
- [x] На clean working tree commit пропускается, push выполняется.
- [x] При локальных изменениях commit формируется по MVP-правилам проекта.
- [x] При ошибке шага 1 конвейер останавливается и не запускает шаг 2.
- [x] `--from-step` корректно возобновляет выполнение.
- [x] Env overrides перекрывают defaults.

Риски / Откат:
- Риски:
  - Ошибка SSH/доступа к серверу на шаге 1.
  - Отсутствие/невалидность ключа `DEPLOY_SSH_KEY`.
  - Нестабильность существующего baseline QA долга (вне scope задачи).
- Шаги отката:
  - Удалить `scripts/deploy-agent.mjs` и `scripts/deploy-agent.test.ts`.
  - Удалить `deploy:agent` из `package.json`.
  - Откатить изменения документации/governance/memory файлов одним revert-коммитом.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: user (чат-команда `PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-02-23 15:57

Лог выполнения:
- [x] Начато: 2026-02-23 15:58
- [x] Завершено: 2026-02-23 16:12

Результаты QA:
Автоматические проверки:
- Команда: `npm run typecheck`
  - Ожидалось: PASS без новых ошибок от `deploy-agent`.
  - Факт: PASS (последний прогон: 2026-02-23 16:11).
- Команда: `npm test -- scripts/deploy-agent.test.ts`
  - Ожидалось: PASS unit-тестов нового деплой-конвейера.
  - Факт: PASS (`6/6`, последний прогон: 2026-02-23 16:11).
- Команда: `npm run qa:agent`
  - Ожидалось: PASS полного детерминированного gate, либо явная baseline/task классификация при FAIL.
  - Факт: PASS (lint/typecheck/tests/build green; baseline warnings остались не-блокирующими).

Ручные проверки:
- Проверка: `npm run deploy:agent -- --dry-run`
  - Ожидалось: последовательный вывод шагов и команд без мутаций.
  - Факт: PASS (шаги 0→1→2 отработали в dry-run без реальных изменений).
- Проверка: негативный прогон шага 1 с неверным host
  - Ожидалось: остановка на `FAILED_STEP=1`, шаг 2 не выполняется, есть команда возобновления.
  - Факт: PASS (`DEPLOY_SSH_HOST=127.0.0.1`, получен `FAILED_STEP=1` + resume-команда).

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: PASS. Deploy-trigger и stepwise-правила синхронизированы между `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md`; `.cursorrules` обновлен только как mirror.

Изменённые файлы:
- scripts/deploy-agent.mjs
- scripts/deploy-agent.test.ts
- package.json
- Docs/Инструкция по деплою проекта _Gantt-bb_.md
- AGENTS.md
- .memory-bank/code-rules.md
- .memory-bank/project-context.md
- CODEX_MEMORY.md
- .cursorrules
- Docs/qa-implementation-log.md
- plans/2026-02-23-1601-deploy-conveyor.md
