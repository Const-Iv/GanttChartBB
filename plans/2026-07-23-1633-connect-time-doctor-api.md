Название задачи: Connect Time Doctor через локальный companion
Тип задачи: feature
Дата создания: 2026-07-23 16:33

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Итог: реализация, интеграция с актуальным `main`, QA и live read-only проверка завершены; GanttBB переиспользует тот же JWT из Keychain, что и Agent_Const, без копирования или повторного входа.

## Коротко

- Рядом с `Импорт Time Doctor` появится `Connect Time Doctor`: до импорта владелец выбирает проект Time Doctor и период, GanttBB получает только относящиеся к ним строки через локальный процесс на Mac и показывает существующий экран проверки импорта без ручного CSV.

## Связь с charter проекта

- Изменение сокращает ручную подготовку фактических трудозатрат и помогает владельцу быстрее актуализировать план проекта на основе проверяемых данных.
- Решение остаётся в границах GanttBB: Time Doctor — входной адаптер, а правила сопоставления, preview и применение данных остаются в текущем ядре импорта.

## Цель

- Подключить Time Doctor API без передачи секрета опубликованному сайту или серверу и без создания второй логики импорта.

## Контекст

### Как работает сейчас

- `Импорт Time Doctor` принимает CSV, строит preview с тремя таблицами и применяет подтверждённые изменения существующим finalize-контуром.
- JWT уже хранится в macOS Keychain и читается локальным клиентом; live-проверка 2026-07-24 подтвердила одну компанию и 354 проекта через authorization-first контур.

### Проблема

- Владелец вынужден отдельно получать и сохранять CSV, хотя API может отдать те же исходные строки напрямую.

### Где и кем используется результат

- Владелец работает на `https://vibe.bbooster.io/gant/` на своём Mac, выбирает проект-источник Time Doctor и даты, а затем импортирует фактические трудозатраты в уже открытый проект GanttBB.

## Job Story

Когда нужно обновить открытый проект GanttBB фактическими трудозатратами, владелец хочет до импорта выбрать нужный проект Time Doctor и даты, а затем проверить полученные данные в привычных таблицах, чтобы не смешать работу разных проектов, не готовить CSV вручную и не подвергать токен риску.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| Time Doctor API v1 | authorization, projects, users, activity/worklog | адаптер реализован; `/authorization` — основной источник доступных компаний, `/companies` — fallback |
| macOS Keychain | существующий read-only JWT Agent_Const | чтение и API-доступ подтверждены; секрет не копировался и не выводился |
| Текущий CSV import | заголовки, preview, решения, finalize | подтверждено кодом и тестами |
| Решение владельца | опубликованный сайт + локальный companion | подтверждено 2026-07-23 |

## Допущения и неизвестные данные

- Первая версия ориентирована на Chromium/Chrome с разрешением Local Network Access.
- По умолчанию используется одна найденная компания; при нескольких компаниях требуется выбор.
- Под «проектом» в этом плане понимается проект-источник Time Doctor; целевым остаётся уже открытый проект GanttBB.
- Проект Time Doctor всегда выбирается пользователем явно, даже если доступен только один вариант. Идентичность определяется `projectId`, название служит только подписью.
- Диапазон дат включительный, по умолчанию — вчера, один календарный день в часовом поясе компании.
- Реальная установка companion и deploy не входят в реализацию без отдельного подтверждения владельца.

## Ожидаемый результат

1. Кнопка `Connect Time Doctor` открывает диалог с обязательным выбором проекта Time Doctor и диапазона дат.
2. Companion возвращает только строки выбранного `projectId` за выбранный период; нормализованные строки преобразуются в канонический виртуальный CSV и передаются текущему planner.
3. Пользователь видит и подтверждает те же три таблицы, что при ручном CSV, а изменения применяются к уже открытому проекту GanttBB.
4. JWT остаётся в Keychain и не попадает в браузер, удалённый backend, файлы или логи.

## Критерии приёмки

- **AC-1.** При доступном companion пользователь до импорта видит и выбирает проект Time Doctor и даты; без обязательного выбора запуск невозможен.
- **AC-2.** Импорт за вчера открывает существующий preview только со строками выбранного `projectId`; эквивалентные CSV и API-строки дают одинаковые решения planner и итоги.
- **AC-3.** Companion доступен только через loopback и отклоняет неверные `Host`, `Origin`, метод, тело и диапазон.
- **AC-4.** Ошибка любого API batch приводит к атомарному отказу без открытия частичного preview и без изменения проекта.
- **AC-5.** Реальный browser oracle подтверждает видимость, clickability, focus/close, загрузку и отсутствие console/runtime errors.
- **AC-6.** Выбор проекта фильтруется по `projectId`, поэтому одинаковые названия проектов не объединяются, а недоступный выбранный проект даёт безопасный отказ.

## Метрика успеха

- Один сценарий `Connect Time Doctor` от выбора проекта Time Doctor и вчерашнего дня до preview проходит без ручного файла; в preview нет строк других проектов; parity-тест не показывает различий с CSV-контуром; секретов в payload/logs нет.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1, AC-5 | Chromium на task preview | Проект и даты выбираются до импорта, диалог и существующий preview работают | browser oracle |
| AC-2, AC-6 | Unit filter/parity test | В preview только выбранный `projectId`; planner result совпадает для эквивалентных входов | вывод Vitest |
| AC-3, AC-4 | Companion unit/integration tests | Невалидные запросы отклонены, batch атомарен | вывод Vitest |
| Все | `npm run task:qa:agent` | Полный gate PASS | task QA checkpoint |

## Eval spec

**Применимо:** нет

- Если Eval не применим, причина: изменение не меняет поведение AI/agent или рекомендации; это продуктовый data adapter и UI flow.

## Echo-test

**Применимо:** да

- Minimal scenario: прочитать JWT из Keychain без вывода секрета, получить компании/проекты/пользователей и один день worklog для выбранного проекта.
- Expected observable result: каталог проектов доступен, worklog фильтруется по стабильному `projectId`, API может вернуть как вложенные группы worklog, время задано секундами.
- Evidence path / actual result: live companion вернул одну компанию, 354 проекта и отчёт из 18 нормализованных строк за выбранный день без вывода имён, ID или секрета.
- Decision: proceed.

## Ограничения

- Не менять удалённый backend и SQLite.
- Не дублировать логику сопоставления, preview или finalize.
- Не передавать и не логировать JWT; не слушать внешний сетевой интерфейс.
- Не устанавливать launchd-службу и не выполнять deploy без отдельного разрешения.

## Техническая часть

### Definition of Done
- [x] Цель пользователя достигнута в пользовательском сценарии.
- [x] Релевантные deterministic checks прошли.
- [x] Browser oracle выполнен на живом интерфейсе и результат совпал с ожиданием.
- [x] Остаточные риски/долг явно записаны: установка companion/LaunchAgent и deploy остаются отдельными rollout-действиями по подтверждению владельца.

Область:
- ui, local adapter, core import boundary.

Вне scope:
- Time Doctor Auth v2/OAuth, удалённое хранение credentials, backend route/DB migration, автоматический deploy.

Класс дефекта / системный риск:
- Расхождение двух источников данных при дублировании import business logic; смешение строк разных Time Doctor проектов; утечка локального JWT через браузер или сервер.

Инвариант:
- Источник может меняться, но построение preview и применение импорта остаются едиными; companion отдаёт строки только явно выбранного `projectId`; секрет не покидает локальную trust boundary.

Общий seam / точка системного исправления:
- Канонический CSV-контракт перед `buildTimeDoctorImportPreview`.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по стоп-условию.

## Stop conditions
- [ ] Высокорисковая продуктовая неоднозначность.
- [ ] Destructive/data/prod/secret/main-worktree действие.
- [ ] Нет доступа: валидный Keychain JWT получает пустой список компаний Time Doctor.
- [ ] Merge/conflict требует человеческого выбора.
- [ ] QA уперся в baseline/infra blocker вне scope.
- [ ] Есть несколько валидных продуктовых исходов.

UI browser oracle:
- UI impact: yes
- Пользовательский flow: открыть проект GanttBB -> нажать `Connect Time Doctor` -> выбрать проект Time Doctor -> увидеть вчера по умолчанию/изменить даты -> загрузить отчёт -> проверить существующий preview -> закрыть/подтвердить.
- Ожидаемый видимый результат: обе кнопки доступны рядом; проект и даты расположены до кнопки запуска; без проекта запуск недоступен; диалог имеет корректные слои/focus/close; preview содержит только выбранный проект и совпадает по структуре с CSV.
- Данные/state для проверки: изолированный QA-проект и mock companion без реального JWT; отдельный read-only live smoke companion без изменения проекта.
- Проверить слои/interaction: visibility, clickability, focus/close behavior, console/runtime errors, фактическое состояние preview.
- Browser evidence source: isolated Playwright или task preview browser.
- URL/base URL: будет записан после `task:qa:agent`.
- Итог browser oracle: PASS на `http://localhost:3269/gant`; обязательный проект, даты, слои, focus/close, общий preview и console проверены.

Шаги реализации:
- [x] Зафиксировать baseline тестов текущего импорта.
- [x] Реализовать и проверить companion/provider.
- [x] Реализовать API-source adapter и parity-тест.
- [x] Добавить UI-кнопку, диалог и общий вызов preview.
- [x] Выполнить targeted tests, `task:qa:agent`, browser oracle и live read-only smoke; live каталог и отчёт подтверждены через общий Agent_Const JWT.

## План для агента

- Контекст реализации: каталог показывает проекты Time Doctor для выбранной компании; worklog запрашивается/фильтруется по точному `projectId`; API отдаёт `time` в секундах, worklog бывает плоским или вложенным; рекомендуемое окно запроса не более семи дней.
- Порядок действий: baseline -> companion -> тест -> API adapter -> parity test -> UI -> targeted checks -> full QA -> browser/live smoke.
- Технические ограничения: маленькие batch пользователей и дат, ограниченный retry `429`/временных ошибок, атомарный результат, timezone компании, без тяжёлой новой зависимости.

## План QA

### Автоматические проверки
- [x] Existing planner baseline.
- [x] Companion security/normalization/batching tests.
- [x] API-to-CSV escaping/time/date/parity tests.
- [x] Typecheck/lint/build/full `task:qa:agent`.

Ручные проверки:
- [x] Read-only Time Doctor echo-test без вывода PII/секрета: Keychain доступен, `/authorization` вернул одну компанию, каталог — 354 проекта, отчёт — 18 строк и 88 594 секунды.
- [x] UI browser oracle.

Смежные варианты для регрессии:
- [x] Исходный `Импорт Time Doctor` через CSV покрыт существующим smoke и planner tests.
- [x] Пустой период и недоступный companion покрыты тестами и безопасным UI-отказом.
- [x] Flat/nested worklog, несколько компаний/проектов, одинаковые названия проектов, недоступный projectId, архивный пользователь, переход полуночи покрыты targeted tests.

## Риски и откат

- Риски: браузер запретит Local Network Access; API ограничит запросы; timezone-агрегация исказит дату; launchd укажет на устаревший worktree.
- Шаги отката: удалить новую кнопку/адаптер/companion; исходный CSV-контур и данные проекта остаются неизменными. Установленный companion удаляется отдельной безопасной командой только после подтверждения.

Подтверждение:
- [ ] Ожидает подтверждения скорректированного плана
- [x] Подтверждено пользователем
Подтвердил: владелец
Подтверждено в: 2026-07-23; проект Time Doctor и даты выбираются до импорта, остальные условия сохранены

Лог выполнения:
- [x] Начато: 2026-07-23 16:33
- [x] Завершено: 2026-07-24

## Фактические результаты

### Автоматические проверки
- `npm run task:test -- scripts/time-doctor-companion.test.ts src/lib/timeDoctorCompanion.test.ts src/lib/import/timeDoctorApiSource.test.ts src/lib/import/timeDoctorImportPlanner.test.ts` — PASS, 79/79 до дополнительного empty-catalog guard.
- `npm run task:test -- src/lib/calendarDatePicker.test.ts` — PASS, 5/5.
- `npm run task:test -- src/lib/timeDoctorCompanion.test.ts` — PASS, 6/6 после live empty-catalog guard.
- `npm run task:qa:agent` на интеграции с актуальным `main` — финальный PASS: lint, typecheck, 860 tests (2 skipped), build, Chromium smoke 18 passed / 5 skipped.

Ручные проверки:
- UI browser oracle: PASS; после интеграции live-диалог показал 355 проектов, обе даты по умолчанию — `2026-07-23`, без выбора проекта submit заблокирован, после выбора доступен, Escape закрывает окно, ошибок консоли нет. Отдельный API-мок подтвердил открытие прежнего preview через единый import-контур; импорт отменён.
- Live companion: PASS; общий JWT Agent_Const дал `companyCount=1`, `projectCount=354`; реальный `/report` вернул 18 строк и 88 594 секунды, выбранные project/date selectors сохранены.
- Интеграционный конфликт в `src/app/page.tsx` разрешён с сохранением обоих актуальных контрактов: `sourceHash` из SSOT-ветки и `projectNameOverride` для Time Doctor API. API-источник по-прежнему передаёт виртуальный CSV в общий preview/finalize-контур.
- Adversarial/edge/acceptance review: пять patch-level замечаний исправлены; intent/spec gap отсутствуют. Добавлены loopback URL guard, timezone validation, stale-catalog regression, canonical-main install guard и потоковая агрегация worklog.

Codex applicability check:
- [x] Новые mandatory-правила не создавались; изменение продуктового адаптера не требует правок `AGENTS.md`/`.memory-bank/*`.
- [x] Mandatory-правила в рамках задачи не добавлялись только в `.cursorrules`.
- Итог: применимость проверена, governance-изменений нет.

Изменённые файлы:
- `src/app/page.tsx`, `src/app/_components/TimeDoctorConnectDialog.tsx`, `src/app/_components/InlineDatePicker.tsx`.
- `src/lib/timeDoctorCompanion.ts`, `src/lib/import/timeDoctorApiSource.ts` и соответствующие тесты.
- `scripts/time-doctor-companion*.mjs`, `package.json`, `README.md`.
