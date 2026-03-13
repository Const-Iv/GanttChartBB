Название задачи: Усиление governance-правил для security и безопасных изменений
Тип задачи: behavior-change
Дата создания: 2026-03-13 12:25

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Нормализовать и закрепить enforceable-правила для security warning, безопасной альтернативы, destructive file safety, refactor test baseline и secret-bearing files в Codex-primary источниках.

Область:
- `AGENTS.md`
- `.memory-bank/code-rules.md`
- `.memory-bank/qa-playbook.md`
- `CODEX_MEMORY.md`
- `plans/2026-03-13-1225-security-governance.md`

Вне scope:
- Создание `CLAUDE.md`.
- Добавление автоматических enforcement-скриптов, хуков, линтер-плагинов.
- Изменение продуктовых API, схем данных и runtime-логики приложения.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Создать plan-файл по шаблону, зафиксировать scope, QA и пользовательское подтверждение.
- [x] Шаг 2: Обновить `AGENTS.md`, `.memory-bank/code-rules.md` и `.memory-bank/qa-playbook.md` новыми mandatory-правилами без конфликтов с текущим workflow.
- [x] Шаг 3: Добавить краткую operational note в `CODEX_MEMORY.md`.
- [x] Шаг 4: Выполнить статическую верификацию, `npm run qa:agent`, Codex applicability check и локальный preview; записать результаты.

План QA:
Автоматические проверки:
- [x] `npm run qa:agent`:
- [x] `rg -n "WARNING:|unsafe|read-only|destructive|refactor" AGENTS.md .memory-bank/code-rules.md .memory-bank/qa-playbook.md CODEX_MEMORY.md`:
- [x] `rg -n "WARNING:|read-only|refactor" .cursorrules`:

Ручные проверки:
- [x] Проверить, что правило destructive operations не блокирует обычный patch-edit.
- [x] Проверить, что read-only правило не распространяется на `.env.example`, фикстуры и шаблоны с placeholder-значениями.
- [x] Проверить, что “после каждого изменения” трактуется как логический пакет изменений, а не каждый edit keystroke.

Ожидаемые результаты:
- [x] Новые mandatory-правила присутствуют в `AGENTS.md` и/или `.memory-bank/*`.
- [x] В `.cursorrules` нет уникальных mandatory-правил по новой теме.
- [x] `npm run qa:agent` завершается успешно.
- [x] Локальный preview поднимается, либо причина сбоя зафиксирована фактически.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
  - Дублирование или противоречие существующим governance-правилам.
  - Слишком широкая формулировка может по ошибке распространить read-only на example/template-файлы.
  - Слишком буквальная трактовка refactor QA может сделать workflow непрактичным.
- Шаги отката:
  - Откатить изменения в governance-файлах обратным patch.
  - Перепроверить `.cursorrules` mirror и восстановить согласованность источников правил.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате
Подтверждено в: 2026-03-13 12:25

Лог выполнения:
- [x] Начато: 2026-03-13 12:25
- [x] Завершено: 2026-03-13 12:29

Результаты QA:
Автоматические проверки:
- Команда: `npm run qa:agent`
  - Ожидалось: deterministic gate проходит без ошибок.
  - Факт: `PASS`; dependency preflight автоматически выполнил `npm ci` для отсутствующих root QA executables, затем `lint/typecheck/tests/build` завершились успешно. `lint` прошёл с baseline warnings only (`0 errors`, `150 warnings`).
- Команда: `rg -n "WARNING:|unsafe|read-only|destructive|refactor" AGENTS.md .memory-bank/code-rules.md .memory-bank/qa-playbook.md CODEX_MEMORY.md`
  - Ожидалось: новые правила находятся в канонических источниках.
  - Факт: `PASS`; поиск нашёл новые формулировки в `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md` и operational note в `CODEX_MEMORY.md`.
- Команда: `rg -n "WARNING:|read-only|refactor" .cursorrules`
  - Ожидалось: `.cursorrules` не содержит уникальных mandatory-правил по новой теме.
  - Факт: `PASS`; `rg` вернул `no matches`, новых mirror-only mandatory-правил не добавлено.

Ручные проверки:
- Проверка: destructive rule не мешает обычному patch-edit.
  - Ожидалось: правило явно ограничено whole-file destructive actions.
  - Факт: `PASS`; формулировка ограничена `delete/truncate/full overwrite/rename-replace`, обычные patch-based edits явно разрешены.
- Проверка: secret-file rule не задевает `.env.example` и placeholder-шаблоны.
  - Ожидалось: правило ограничено файлами с реальными секретами/учётными данными.
  - Факт: `PASS`; в `AGENTS.md` и `.memory-bank/code-rules.md` явно исключены example/template files with placeholder values.
- Проверка: refactor reruns не требуют запусков после каждого символа.
  - Ожидалось: правило использует формулировку logical change-batch.
  - Факт: `PASS`; в `AGENTS.md` и `.memory-bank/qa-playbook.md` зафиксирован `logical change batch`, а не каждый save/keystroke.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: `PASS`; canonical sources обновлены, `.cursorrules` не содержит уникальных mandatory-правил по новой теме.

Изменённые файлы:
- `AGENTS.md`
- `.memory-bank/code-rules.md`
- `.memory-bank/qa-playbook.md`
- `CODEX_MEMORY.md`
- `Docs/qa-implementation-log.md`
- `plans/2026-03-13-1225-security-governance.md`
