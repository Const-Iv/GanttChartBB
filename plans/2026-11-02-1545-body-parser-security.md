# Исправление уязвимости body-parser

## Связь с charter

[Product Charter](../.memory-bank/product-charter.md): рабочие проекты должны оставаться доступными, а обработка входных данных — безопасной.

## Цель

Закрыть GHSA-27r3-jxmh-p828, проверить результат и опубликовать исходники без изменения production. Прямое разрешение владельца: «Исправь уязвимость body-parser, прогони проверки и опубликуй исправление. Прод пока не трогай».

## Контекст

Express 4.22.3 использует body-parser 1.20.8 через backend lockfile. Исправленная совместимая версия — 1.20.9. Штатный task:continue создал cycle 2: задача `20261102-124539-de46`, ветка `codex/20261102-124539-de46-test`, база `c1892b631c379ceadedc1bc778519f5ef8cf1dfe`, та же рабочая папка. Прежний цикл неизменяем.

## Job Story

Когда сервер получает повреждённый сжатый запрос, владелец хочет, чтобы приложение продолжало отвечать и рабочие проекты оставались доступны.

## Сценарий использования

Обычный gzip JSON принимается; запрос с лишними байтами после сжатого тела не завершает процесс; следующий health-запрос получает 200. Проверка выполняется только на изолированном loopback-сервере.

## Входные данные

Официальное advisory GHSA-27r3-jxmh-p828 и релиз body-parser 1.20.9, backend lockfile, существующие request-body contracts. Baseline: 7 request-body tests PASS; npm audit backend обнаруживает body-parser high.

## Ожидаемый результат

Минимальное обновление backend lockfile в текущей совместимой ветке; reusable regression test; backend audit без этой уязвимости; исходники опубликованы в main/origin-main.

## Критерии приёмки

- Уязвимая версия исключена из фактического backend dependency graph.
- Regression воспроизводит сбой старой версии и проходит после обновления; обычные gzip JSON не ломаются.
- Backend audit, root security gate, contracts и полный qa:agent проходят.
- Native publication подтверждена state/history и чистыми main/origin-main.
- Production, credentials, пользовательская SQLite и рабочий preview не изменяются; cleanup не выполняется.

## Проверка

Node 24.22.1 из уже установленного runtime. Baseline → isolated crash reproducer → targeted lock update → install/read-back → regression и contracts → audit/security → native finish с task/main QA → authoritative read-back. Preview владельцу не требуется: интерфейс не меняется, API проверяется отдельным contract-сервером.

## Карта выполнения

Nontrivial, sequential: один dependency graph и связанная цепочка reproduce/fix/verify/publish. Root владеет lockfile/test и runtime; один изолированный read-only reviewer допустим после интеграции. Делегирование записи не требуется.

## План для агента

STAR: ситуация — parser падает на хвосте сжатого тела; задача — сохранить доступность; действие — upstream patch в рамках Express 4 и regression guard; результат — process survives и audit 0. Repo-RAG: предыдущие security dependency fixes требуют сохранить версии основных библиотек и отдельно проверить backend audit, поскольку root qa:security проверяет только root graph. TRIZ: безопасность и совместимость обеспечиваются исправленной patch-версией без отключения сжатых запросов и без перехода на Express 5.

## QA результаты

Baseline regression на 1.20.8 воспроизвёл завершение child backend с Z_DATA_ERROR. После обновления и чистой backend-установки targeted 8/8 PASS, contracts 292 PASS + 1 skipped, backend audit 0. Независимый review минимального backend diff: дефектов нет, pre/post source/SQLite fingerprint без drift. Полный qa:agent для исходного body-parser patch PASS. Новые governance/agent rules не вводятся; Codex-primary источники сохраняются. Итог публикации определяется native state/history; production activation запрещена прямым запросом владельца.

## Дополнительное согласование корневых зависимостей

Root qa:security выявил независимые уязвимости: Next critical, Vite high, Zod high. Владелец прямо выбрал «Обновить также Next.js, Vite и Zod» в ответ на вопрос о расширении scope перед повторными проверками и общей публикацией. Исправление: Next 16.4.3, Vite 7.3.7, Zod не ниже 4.6.6; lockfile разрешил совместимый Zod 4.6.7. Основные версии библиотек не меняются; production исключён. ESLint сохраняет прежний eslint-config-next 16.3.8 и действующие правила: его обновление не требуется для устранения advisory и включало 100 новых ошибок в существующем UI. Независимые Babel/browser-data обновления исключены после read-only review; проверка кода не ослабляется.

Для безопасной чистой root-установки допускается остановка и повторный запуск только доказанного локального preview этой папки. Его база и приватная auth-конфигурация сохраняются. Из-за обновления Next добавлена проверка интерфейса в реальном изолированном браузере; новый продуктовый UI/поведение не проектируются.

После чистой установки npm graph корректен, root qa:security PASS (high=0, critical=0), backend regression PASS. В root graph остаются 19 moderate advisories; их устранение не входит в согласованное расширение. Owner preview восстановлен на прежних localhost-портах через существующий dev:full, auth env читается из прежней общей ссылки; исходный пароль не копируется и не изменяется. Итог full QA и публикации фиксируется native task state/history для текущего cycle, без подмены PASS моделью.

Дополнительно проверяется реальная загруженная версия каждого исправленного пакета и её соответствие lockfile. Это закрывает случай, когда main получил новый lockfile, но его node_modules остались старыми: обычный QA теперь останавливается до публикации; восстановление — чистая npm ci по уже объединённому lockfile и штатный publish retry. Пороги проверок не ослабляются, source/main вручную не объединяются.
