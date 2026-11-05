# Product Charter: GanttBB

## Миссия продукта

GanttBB помогает командам Business Booster планировать и контролировать проектные работы в одном рабочем контуре: видеть структуру задач, сроки, зависимости, загрузку ресурсов, критический путь и сценарии оценки до переноса в рабочий план.

## Для кого продукт

- Руководители проектов, которым нужно быстро понять сроки, риски и критический путь.
- Операционные менеджеры, которым важно видеть загрузку сотрудников и календарные ограничения.
- Команды внедрения, которым нужно переводить предварительные сценарии оценки в исполнимый проектный план.

## JTBD / проблема

Когда проект состоит из взаимосвязанных задач, ресурсов, календарей и вариантов оценки, пользователь хочет собрать реалистичный план, увидеть конфликтные места до начала работ и безопасно сохранить состояние проекта, чтобы управлять сроками и загрузкой без ручного сведения данных в таблицах.

## Ожидаемый прогресс пользователя

1. Создать или открыть проект.
2. Описать работы как группы, эпики, задачи и сегменты.
3. Настроить сроки, зависимости, календари, ресурсы и нормы.
4. Увидеть диаграмму Ганта, таймлайн, загрузку и критический путь.
5. Проверить сценарии оценки и перенести выбранный вариант в проект.
6. Сохранить изменения в SQLite-backed persistence и вернуться к ним позже.

## Критерий успеха продукта

Пользователь может из одного интерфейса получить рабочий план проекта с понятными сроками, зависимостями, ресурсной загрузкой и сохранённым состоянием, а изменения в плане не теряют данные и не ломают API-контракты между фронтендом, backend и SQLite.

## Границы продукта

### Входит в продукт

- Project list и project-level persistence.
- Диаграмма Ганта, timeline/helicopter views и task-pane.
- Иерархия групп, эпиков, задач и сегментов.
- Плановые даты, ручные рабочие даты, break dates и constraints.
- Зависимости задач, critical path и проверки конфликтов.
- Загрузка ресурсов и календарные ограничения.
- Scenario estimation и перенос сценариев в проектный план.
- REST API, route parity для `/api/*` и `/gant/api/*`, SQLite persistence.
- Локальный task conveyor, QA-gates и preview flow для безопасной разработки.

### Не входит по умолчанию

- Замена полноценной ERP/HR/финансовой системы.
- Автоматическое применение production DB migrations.
- Массовые операции с production-данными вне QA-managed smoke.
- Обновление продуктовых правил GanttBB из starter без ручного отбора.

## Продуктовые инварианты

- Для сотрудника на календарный день проекта действует одна ставка. Явное назначение новой ставки на уже существующий день полностью заменяет ставку этого дня, а расчёт использует новую сумму с этого дня до начала следующей ставки. Ставки других дат, включая будущие, сохраняются. Редактор, история, импорт и API применяют одно правило; дату начала действия и порядок строк снимка нельзя выдавать за порядок назначения для разрешения накопленных неоднозначных дублей.

- Данные пользователя важнее удобства автоматизации: нельзя удалять или перезаписывать проекты, задачи и SQLite-состояние без явной команды и rollback path.
- UI должен показывать те же сроки и нагрузки, которые сохраняются через API; preview, Gantt, timeline и backend state не должны расходиться.
- Любое изменение API должно сохранять паритет `/api/*` и `/gant/api/*`.
- Project-page layout, navigation, collapse и visibility изменения требуют живого browser smoke поверх deterministic QA.
- Governance rules из starter можно переносить только как reusable правила; миссия, границы продукта и доменные правила GanttBB остаются локальной правдой этого репозитория.
- Rule-share import не должен затирать product charter wording, доменные документы, adapters/profiles, local rules, credentials, SQLite data или runtime state GanttBB.

## Метрики успеха

- `npm run qa:agent` проходит перед завершением code/governance changes.
- Для релевантных UI/API/state изменений проходит task-scoped preview и обязательный smoke по diff-зонам.
- Rule-share scanner распознаёт проект как starter-baseline compatible по безопасным признакам, не требуя ручной проверки.
- После изменений в планировании пользовательские проекты открываются, сохраняются и повторно загружаются без потери структуры, дат, сегментов и зависимостей.

## Связанные источники

- Технический контекст: `.memory-bank/project-context.md`.
- Архитектурная карта: `.memory-bank/architecture-map.md`.
- Правила кода и governance: `.memory-bank/code-rules.md`.
- QA-процедуры: `.memory-bank/qa-playbook.md`.
- Актуальное описание архитектуры: `ARCHITECTURE.md`.

## Shared Starter Baseline Rules

- `starter.project-intake.full-gate-before-feature-work`: Новый downstream-проект сначала проходит Project Intake Gate: миссия, видение, цель, целевая аудитория, `JTBD`, продуктовые ограничения, сценарии использования, метрики успеха, границы core/adapters/profiles, stack/runtime choices, echo-testing для unknown root technology, integration/review path, QA/release choices, agent/eval ownership, source-of-truth files, rules/memory ownership и applicable capability decisions должны быть заполнены и явно согласованы owner'ом до первой feature/refactor/behavior-change реализации в соответствующей зоне.
- `starter.project-intake.integration-review-path`: Integration / review path в Project Intake фиксирует, как изменения попадают в основной проект: managed task conveyor, Pull Request review или hybrid. Pull Request review является явным owner/team choice для risky, broad, external-review или team-review работы и не должен обходить deterministic QA, source-of-truth governance, task finish и merge gates.

## Shared Starter Baseline Rules — synced 2026-05-18

- `starter.product-charter.project-identity-unique`: Product charter каждого проекта уникален: mission, vision, goal, target audience, `JTBD`, product constraints and success criteria нельзя импортировать, шарить или подменять из другого проекта. `starter-rule-import` и `starter-rule-share` могут переносить только отдельные approved reusable governance blocks; если такой блок должен жить в product charter, он добавляется как отдельный project-local block/guard и формулируется для конкретного проекта без замены charter identity.
