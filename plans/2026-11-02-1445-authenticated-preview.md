# Авторизация локального preview

- [ ] Не начато
- [x] В процессе
- [ ] Завершено

## Связь с charter

[Product Charter](../.memory-bank/product-charter.md): безопасный доступ к рабочим проектам и сохранённым данным.

## Цель

Текущий и следующие task preview требуют вход. Прямое разрешение владельца: «Включи авторизацию локально и проверь вход в браузере. И исправь запуск preview, чтобы дальше авторизация включалась сразу».

## Контекст

Запуск preview передавал только порты, обходя существующий `dev:full`. Backend разрешал anonymous session. Файл локальных аккаунтов уже существует; его содержимое и production не меняются. Ранее одобренные подписи кнопок сохраняются.

## Job Story

Когда владелец открывает локальную проверку проекта, он хочет входить привычной учётной записью, чтобы проверять приложение с действующей защитой доступа.

## Сценарий использования

Запуск → проверка приватных настроек → frontend/backend на loopback → форма входа → валидный вход → проекты → reload → выход.

## Входные данные

Точное сообщение владельца; существующий приватный env; `dev:full`, task preview helper и browser auth scenario. Пароли владельца агенту неизвестны: успешный автоматический вход проверяется тестовой записью только в изолированном QA, основной preview сохраняет существующие аккаунты.

## Ожидаемый результат

Общий загрузчик credentials, shared ignored ссылка на файл, отказ anonymous startup/reuse, работающая форма входа в текущем preview.

## Критерии приёмки

- Текущий preview без cookie возвращает 401 и показывает вход.
- Следующие worktree используют общую local config; без неё запуск останавливается.
- Неверный пароль отклоняется; вход, reload и logout проходят в реальном изолированном браузере.
- Секреты не выводятся и не изменяются; production, main и пользовательские данные не затрагиваются.

## Проверка

Baseline: 11 focused tests PASS. После правки: 19 focused tests PASS. Далее browser auth, общий QA и read-back текущих серверов. Все результаты ниже фиксируются отдельно от критериев.

## Карта выполнения

Nontrivial; sequential: общий security seam и один live runtime, поэтому execution delegation не подходит. Root владеет реализацией и перезапуском; возможен один read-only review после интеграции. Scope: scripts/ops/tests, существующая форма входа не меняется.

## План для агента

Reuse `dev:full` loader; shared ignored config с путём вместо копии секретов; startup/reuse auth probe; focused tests; restart exact owned process; browser auth; общий QA. TRIZ: безопасность требует настроек, быстрый preview не должен иметь отдельный упрощённый auth-путь; разрешение — общий валидатор и приватная ссылка. История `CODEX_MEMORY.md` от 2026-08-19 подтверждает существующий защищённый runtime.

## QA результаты

- `task:test` для preview/full-runtime/qa-server: PASS, 19 тестов.
- `typecheck`: PASS. Полный `qa:agent`: lint PASS, typecheck PASS, 2515 тестов PASS; FAIL только два прежних `scripts/release-bundle.test.ts` (`Path is a directory`), build runner пропустил. Публикация и task QA checkpoint не выполнялись.
- Повторный `qa:smoke:pr -- --grep 'Password gate'`: PASS, exit 0. Браузер: `http://127.0.0.1:56552/gant/`, отказ неверного пароля → успешный вход тестовой записью → reload → QA-данные → logout. Временные QA-проекты и БД убраны runner; две его production-сборки также прошли.
- Текущий owner preview: `http://127.0.0.1:3187/gant/` HTTP 200, session и projects без cookie HTTP 401; реальная вкладка показывает «Вход в GanttBB». Аккаунты владельца не изменялись, вход от имени владельца не выполнялся. Новый runtime PID 74227, ignored receipt: `_bmad-output/implementation-artifacts/td-labels-local-preview-runtime-auth.json`.
- Browser oracle выполнен; метрика — HTTP 401 без cookie и успешный auth-flow — наблюдаема. Изменения остаются в текущей task-ветке до отдельной публикации.
- Codex applicability: правило в `.memory-bank/qa-playbook.md`, Eval в `.memory-bank/eval-specs/authenticated-task-preview.md`; обязательных правил только в `.cursorrules` нет.
- Pre/post review fingerprint: source/runtime/config/SQLite без drift; единственный drift `tsconfig.json` — exact generated QA includes, удалены точечной правкой после завершения runner.
- Независимый review нашёл три проблемы reuse: отсутствие сверки выбранной auth-конфигурации, сохранение anonymous runtime после отказа и повторное чтение credentials после stop. Исправлены через безопасный auth fingerprint, замену только task-owned runtime и единый проверенный env snapshot. Добавлены lifecycle tests: focused 23/23 PASS; typecheck PASS.
- Реальный native startup после исправления: legacy runtime заменён, второй вызов с той же конфигурацией переиспользовал новый PID 44656. Receipt `_bmad-output/implementation-artifacts/td-labels-local-preview-runtime-auth-v2.json`. Финальный общий QA запущен повторно.
- Итоговый guard дополнительно проверяет process group и точную command текущей task-папки до stop. При чужом/неизвестном PID — отказ без сигнала и нового запуска. Lifecycle test покрывает переиспользованный чужим сервисом PID; targeted suite 24/24 PASS.
- Финальный native restart с этим guard и subsequent matching reuse прошли; актуальный PID 9954, receipt `_bmad-output/implementation-artifacts/td-labels-local-preview-runtime-auth-v3.json`. Браузер после этого перезапуска снова показывает форму входа; session и projects без cookie возвращают 401.
- Итоговый `qa:agent` (точный финальный source): lint PASS, typecheck PASS, 2520 тестов PASS, 10 skipped; FAIL ровно два прежних теста release-bundle. Независимый повторный review: конкретных дефектов не найдено; pre/post fingerprint без drift. Generated tsconfig включает только временные preview paths и приведён к исходному виду точечной правкой.

## Итог

Исходный сценарий восстановлен: авторизация включена в текущем локальном runtime, browser auth-flow проверен на isolated QA, конфигурация будущих task preview связана с существующим приватным файлом. Учётные данные владельца не изменялись; пользовательский вход от имени владельца не имитировался. Правки запуска находятся в текущей ветке; остальные ветки получат их после публикации. Общий QA блокирует завершение конвейера из-за независимых тестов релизов; commit, merge и deploy не выполнялись.

## Дополнение: пароль владельца в локальном preview

После первичной проверки владелец прямо разрешил найти и исправить отказ своего локального пароля без изменения production и передал существующий пароль через буфер. Детерминированная проверка подтвердила: этот пароль не соответствует прежней локальной записи `c.ivshin.hq@bbooster.io`. Сам аккаунт присутствовал и загружался backend.

Исходный credential-файл сохранён без правок. В Git-common ignored preview-каталоге создан новый приватный файл с правами 600, содержащий новый проверочный хеш только владельца. Другие аккаунты и настройки, включая session secret, сохранены. Ссылка local-auth.json переключена точечной правкой; предыдущая ссылка сохранена в rollback backup. Новый runtime PID 83483 загружает эту конфигурацию автоматически; исходный пароль не записывался в файлы или логи.

Проверка после этого разрешённого изменения: API login/session/projects HTTP 200 для владельца; реальный браузер вошёл под его аккаунтом и сохранил сессию после reload. Evidence без секретов: `_bmad-output/implementation-artifacts/owner-local-login-result.json`. Предыдущее утверждение о том, что вход владельца не выполнялся, относится к первичной проверке до этого дополнения.

Production не изменялся. Прямое сравнение с его хешем не выполнено: SSH отклонил ключ, HTTPS endpoint не ответил. Подтверждён пароль, скопированный владельцем, а не независимо прочитанная запись системной Связки ключей. Постоянная ссылка на новый приватный файл обеспечивает этот пароль в следующих preview данного репозитория.

## Публикация по прямому вызову worktree-finish

Владелец разрешил публикацию текущего результата вызовом `$worktree-finish`. Scope: exact task `20261102-112533-553f`, ветка `codex/20261102-112533-553f-test`, исходный SHA `c7d0dace46928b65eedda4f9fdf45931ee96b58c`; 11 source/test/doc файлов. Приватные credentials, local-auth pointer, SQLite и runtime receipts остаются локально. Cleanup и production rollout не входят в разрешение.

Первый native finish заблокирован теми же двумя тестами release-bundle на Node 24.12.0. Код release-bundle в этой задаче не менялся. На уже установленном bundled Node 24.22.1 targeted `scripts/release-bundle.test.ts` проходит 23/23 без изменения кода или ослабления проверок. Штатный finish повторяется с этим Node в PATH; его task/main QA, commits, история и authoritative read-back определяют итог публикации.
