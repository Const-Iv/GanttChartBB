Название фичи: Локальное переключение вкладок без автосохранения
Тип плана: behavior-change
Дата создания: 2026-08-19 11:15

Статус продуктового плана:
- [ ] Не начато
- [ ] На согласовании
- [x] Согласовано
- [x] Выполнено и проверено

## Связь с charter

- GanttBB остаётся плотным рабочим инструментом планирования: обычная навигация не выглядит как изменение данных проекта.
- Защита задач, сроков, ресурсов и других business-данных не ослабляется.

## Цель

- Переключение вкладки не переводит save-state в `dirty/saving`, не отправляет `PATCH /api/state` и не меняет view revision.
- Остальные сохраняемые UI preferences и business edits продолжают работать через существующий autosave.

## Контекст и основная проблема

- `activeTab` входит в общий persisted `viewState`, поэтому обычный tab switch попадает в autosave diff.
- В результате header показывает техническое сохранение, а сервер получает лишнюю запись, хотя данные проекта не менялись.
- Полное удаление поля из persistence-контракта затронуло бы restore/export и principal-scoped view-state, поэтому изменение должно быть локализовано в autosave seam.

## Job Story

Когда я переключаю раздел проекта только для просмотра, я хочу сразу продолжить работу без сигнала об изменении и фоновой записи, чтобы save-state означал реальное сохраняемое изменение.

## Сценарий использования

1. Пользователь открывает сохранённый проект со статусом `Сохранено`.
2. Переключает вкладку.
3. Активная вкладка меняется локально, save-state остаётся `Сохранено`, PATCH не отправляется.
4. Пользователь меняет название проекта или другую сохраняемую настройку.
5. Обычный `dirty -> saving -> saved` выполняется как раньше.

## Границы и риски

### В scope

- Не учитывать runtime `activeTab` в autosave signature и autosave payload.
- Сохранить поле `activeTab` в API/restore/export schema для обратной совместимости.
- Сохранить manual named save/restore без изменения контракта.

### Вне scope

- Новое localStorage-хранилище последней вкладки.
- Изменение backend, API, SQLite, revision semantics или debounce.
- Перенос остальных UI preferences в другой persistence-контур.

### Риски

- Текущая вкладка может случайно попасть в payload вместе с другим view edit.
  - Guard: autosave сериализует вкладку из стабильного loaded baseline, а не из runtime view.
- Фикс tab switch может отключить все view-state saves.
  - Guard: browser oracle отдельно подтверждает сохранение реального view/business edit.

## Критерии приёмки

- **AC-1.** Tab switch меняет активный раздел, но save-сегмент остаётся `saved` и PATCH count остаётся `0` после debounce-window.
- **AC-2.** Последующее business edit проходит `dirty/saving/saved` и отправляет PATCH.
- **AC-3.** Autosave payload при любом другом view edit сохраняет baseline `activeTab`, а не текущую runtime-вкладку.
- **AC-4.** Error/retry и conflict recovery остаются рабочими и запускаются реальным сохраняемым изменением.
- **AC-5.** Backend/API/SQLite и manual restore/export contracts не меняются.

## Метрики результата

- PATCH после чистого tab switch: `0`.
- Ложные `dirty/saving` после чистого tab switch: `0`.
- Сохраняемые business edits: `1+` подтверждённый PATCH и возврат в `saved`.

## Согласование

- **Статус:** согласовано владельцем.
- **Источник:** комментарий владельца к рекомендации «для одной только вкладки не сохранять `activeTab` как проектное изменение»: «давай еще это исправим».
- **Связанный review:** `/gant/design-review/version-conflicts/`; решение является узким follow-up к уже внедрённому разделению business/view conflicts.

## План для агента

- [x] Добавить чистый autosave serializer, сохраняющий baseline `activeTab`.
- [x] Подключить его только к project autosave diff/payload.
- [x] Обновить browser oracle: tab switch без PATCH, сохраняемый view/business edit с PATCH, error/conflict через сохраняемое изменение.
- [x] Запустить focused tests, `npm run qa:agent`, task preview и desktop/390 browser oracle.

## Результаты проверки

- Focused Vitest: `4 files / 32 tests` — PASS.
- `npm run typecheck` — PASS.
- Усиленный Chromium oracle: `1/1` — PASS; tab switch выдержал `750 ms` без PATCH, последующий view edit отправил `dictTab=admin` с baseline `activeTab=gantt`, desktop и `390 px`, business save, `500` retry и `409` recovery прошли без неожиданных runtime errors.
- `npm run qa:agent` — PASS: lint без ошибок, `252` test-файла, `1567` тестов, typecheck и production build.
- `npm run task:qa:agent` — PASS: `32 passed / 3 skipped` PR smoke, saved-state perf `1/1`, project-open perf `2/2`; task preview подготовлен на `http://localhost:3475/gant`.
- Три независимых BMAD review-а нашли один story finding: отсутствовал integration guard тела последующего PATCH. Guard добавлен и повторно проверен; остальные замечания относились к сохранённому параллельному staged-loading diff.

## Изменённые файлы

- `src/lib/workspace-store/model.ts`
- `src/lib/workspace-store/model.test.ts`
- `src/app/page.tsx` — только autosave active-tab baseline hunks.
- `tests/e2e/pr-smoke.spec.ts`
- `plans/2026-08-19-1115-active-tab-local-navigation.md`

## Codex applicability check

- Новых или изменённых process/governance-правил нет; обязательные правила не переносились в `.cursorrules`.
- Backend, API, SQLite, debounce, revision semantics и worker math не менялись.
