# Универсальный конвейер задач (bugfix + feature) с preview-gate, merge в локальный `main` и publish в `origin/main`

## Краткое резюме

1. Конвейер подходит для багов, фич, рефакторинга и docs.
2. Перед завершением задачи всегда запускается локальный preview (`npm run dev:all`) с ссылками для ручной проверки.
3. `Заверши задачу` после commit/push task-ветки выполняет lock-секцию: merge в локальный `main` -> `qa:agent` на `main` -> push в `origin/main`.
4. Если publish в `origin/main` падает, cleanup блокируется до явного `--publish-main retry`.
5. `deploy:agent` теперь выполняет только rollout-шаги (`1 -> 2`) без git sync/push.

## Инструкция для пользователя (кратко и по шагам)

| Этап | Что делаете вы | Что происходит автоматически | Когда вы нужны |
| --- | --- | --- | --- |
| 1. Старт задачи | Пишете: `Создай новый worktree "..."` | Создается `codex/*`-ветка и worktree от `origin/main`, пишется `START`, открывается новый чат и туда отправляется seed-message | Только если не сработал автопереход в новый чат |
| 2. Реализация | Пишете задачу в новом чате | Агент делает изменения, проверки и промежуточный QA | Нужны только продуктовые уточнения |
| 3. QA в процессе | Ничего дополнительно не вводите | Через `task:qa:agent` фиксируется checkpoint `qaLastPassSha` | Не нужны |
| 4. Preview перед finish | Пишете: `Заверши задачу` | Запускается `npm run dev:all`, выводятся ссылки: `http://localhost:3000/gant` и `http://localhost:4000/api/health` | Подтверждаете `--preview ok` или `--preview skip` |
| 5. Завершение ветки | После preview подтверждаете finish | QA (reuse или чанки по 3), commit/push в `origin/codex/*`, lock-секция (`merge -> qa:agent(main) -> push origin/main`), затем cleanup yes/no | Нужны решения в контрольных точках (`retry/skip`, `--publish-main retry`, `cleanup yes/no`) |
| 6. Merge в `main` (fallback) | Пишете: `Слей в main` | Отдельно запускается fallback merge+publish: `fetch/pull -> merge -> qa:agent -> push origin/main` | Только при конфликте merge, падении QA или ошибке push |
| 7. Деплой | Пишете: `сделай деплой` | `deploy:agent` выполняет только rollout шагами `1 -> 2` (backend/frontend) | Нужны только при ошибке шага |

## Что проверить тебе как пользователю

1. На `Заверши задачу` появляется preview-gate и команды `--preview ok|skip`.
2. После finish commit задачи попадает в локальный `main` и публикуется в `origin/main`.
3. При падении publish конвейер просит явный retry: `npm run task:finish:core -- --publish-main retry`.
4. Команда `Слей в main` выполняет merge+publish как fallback recovery.
5. `deploy:agent` запускает только rollout (`1 -> 2`) и не пушит git.
