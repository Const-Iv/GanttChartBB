# Исправление оставшихся moderate уязвимостей

## Связь с charter

[Product Charter](../.memory-bank/product-charter.md): безопасный локальный QA сохраняет надёжность разработки и доступность рабочих проектов.

## Цель

Прямой запрос владельца: «Исправь оставшиеся 19 уязвимостей среднего уровня, прогони проверки и опубликуй исправления. Прод пока не трогай». Root и backend audit должны показать 0 уязвимостей; исправление публикуется без production activation и cleanup.

## Контекст

Штатный task:continue создал цикл 3, task `20261102-135106-75d9`, ветку `codex/20261102-135106-75d9-test`, базу `5928ec254ea436efd1ea7d44741b51514f80b50b` в прежней папке. Baseline root audit: moderate=19, high=0, critical=0. Это две корневые причины и их зависимые пакеты: minimatch ниже 11.0.1 и @vitest/mocker ниже 4.1.12. Next, backend и интерфейс в этом цикле не обновляются.

## Job Story

Когда владелец запускает проверки проекта, он хочет пользоваться исправленными инструментами без обхода правил и потери существующих проверок.

## Сценарий использования

После чистой установки ESLint корректно находит файлы и выполняет прежние правила; Vitest запускает тесты и измеряет покрытие. Публикация сохраняет точные проверенные зависимости.

## Входные данные

GHSA-g3hv-75wg-m249, GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp; npm audit и installed graph; существующий vendor/brace-expansion-compat и его guards.

## Ожидаемый результат

Vitest/coverage/mocker 4.1.12; minimatch 11.0.1 в обеих ветках. Тонкий project-owned адаптер сохраняет callable legacy API; современный TypeScript parser получает upstream API. Старые реализации minimatch отсутствуют. Пороги security/QA не меняются.

## Критерии приёмки

- Установленные версии соответствуют lockfile; root/backend audit — 0 по всем уровням.
- Legacy/default и modern/named вызовы, glob-параметры и реальные правила ESLint проходят regression guards.
- Полный qa:agent, contracts, security, coverage и perf проходят; изолированные браузерные сценарии Nightly подтверждают работоспособность QA-инструментов.
- Чистые main/origin-main совпадают, все task paths сохранены, native task/main QA и история публикации подтверждены.
- Production, credentials и пользовательская SQLite не меняются; локальный preview при необходимости безопасно перезапускается после установки с прежней приватной auth-конфигурацией.

## Проверка

Baseline существующих guards → regression до исправления → минимальные manifest/lock/adapter изменения → clean install → targeted compatibility/lint/audit → полный QA и Nightly → read-only review → штатный finish и read-back. Работы относятся к scripts/tests/dependencies; нового UI или API поведения нет. Браузерный прогон использует только isolated QA DB, showRequired=false.

## Карта выполнения

Nontrivial, sequential: единый lockfile, зависимые reproduce/fix/verify и один локальный runtime. Запись не делегируется из-за shared mutable state; три ограниченные read-only роли после интеграции требуются BMAD review workflow. Root владеет интеграцией, QA, runtime и публикацией; максимум reviewers 3, глубина 1. До/после review сверяются source и SQLite fingerprints. PR как security review route уже предложен; владелец выбрал обычный конвейер в этом разговоре, запрос продолжает тот же security результат.

## План для агента

STAR: Situation — два advisory распространяются на 19 узлов dev graph; Task — закрыть весь graph; Action — Vitest patch и совместимость API поверх исправленного minimatch; Result — audit 0 и сохранённые проверки. Profile data: root lock ~290 KB, application hooks/lint density не меняются, baseline tree clean. Repo-RAG: Docs/qa-implementation-log.md описывает уже применённый callable facade для brace-expansion и необходимость разделять legacy/modern API. TRIZ до выбора пути: безопасность новой реализации и совместимость старых потребителей разделяются адаптером; старый движок и широкое обновление ESLint не нужны. Rollback — предыдущий опубликованный commit через новый управляемый цикл, без изменения пользовательских данных.

## QA результаты

Baseline existing compatibility/runtime guards PASS. Последующие точные команды и результаты фиксируются в task evidence и native state/history. Codex applicability: новые правила агента и обязательные требования не вводятся; AGENTS.md, CODEX_MEMORY.md и .memory-bank остаются источниками правил, .cursorrules не меняется.

Первая clean install: audit 0; targeted 44/44 и полный qa:agent PASS. Review обнаружил риск global override для неизвестных будущих потребителей. Parent-scoped file overrides не поддерживаются текущим npm корректно: vendor path интерпретируется относительно пакета-потребителя и даёт ENOENT. Рабочий root override сохранён, но guard строго перечисляет шесть фактических legacy потребителей и их проверенные версии; любой новый потребитель блокирует QA до compatibility review. TypeScript parser остаётся на upstream API; makeRe().test() проверяется реальным import boundary правилом. Дополнены реальные file enumeration/globalIgnores проверки ESLint и контроль вложенных mocker copies. Неподдерживаемые RegExp/ESM named API не объявляются общим контрактом адаптера.

Финальные targeted guards: 50/50 PASS, включая optional/peer edges и Windows glob options. Первый Nightly остановился на UND_ERR_SOCKET в auth contract; auth-код и его тесты не менялись. Отдельный auth contract 14/14 PASS, повторный полный qa:nightly PASS: browser 5 PASS + 1 skipped, contracts 292 PASS + 1 skipped, security, coverage и perf PASS. Первопричина единичного socket-сбоя не установлена. Первая попытка сохранена в tmp/moderate-nightly.log; итоговая — tmp/moderate-nightly-final.log. Все три reviewer роли завершены; их конкретные замечания закрыты guards. Точный task/main closing QA и публикация подтверждаются последующей native history, а не этими предварительными записями.
