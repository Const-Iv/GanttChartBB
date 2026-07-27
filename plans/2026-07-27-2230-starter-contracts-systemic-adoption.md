# Системное принятие четырёх starter-контрактов

## Связь с charter проекта

Изменение усиливает безопасный task-конвейер и выпуск GanttBB, не меняя продуктовую миссию, пользовательские данные, интерфейс или бизнес-логику. Главные ограничения: не трогать SQLite и production data, не обходить QA и не подключать необязательные интеграции скрытым побочным действием.

## Цель

Устранить четыре подтверждённых пробела в процессах GanttBB и привести карту принятия starter-правил в соответствие с реально работающим кодом.

## Контекст

- Pre-commit очистка preview-следов уже реализована и протестирована; устарела только отметка в карте принятия.
- Старое состояние task сейчас нельзя безопасно восстановить штатной командой.
- Доказательство successor-cleanup можно построить, но нельзя безопасно обновить после продвижения `main`, сохранив прежнее доказательство.
- Деплой проверяет отдельные health endpoints, но не сохраняет формальное сравнение проблем до и после в точной области изменения.
- Time Doctor companion существует, однако его установка ещё не оформлена как отдельная проверяемая транзакция со статусом, canary и rollback.

## Job Story

Когда старое состояние задачи, доказательство cleanup или состояние выпуска требуют уточнения, я хочу получить отдельный безопасный и проверяемый процесс, чтобы не исправлять служебные данные вручную, не скрывать остаточные проблемы и не включать необязательные возможности вместе с обычным деплоем.

## Входные данные

- Текущий GanttBB task conveyor и runtime history.
- Текущий `deploy:agent` и его backend/frontend health checks.
- Текущий Time Doctor companion и LaunchAgent installer.
- Пять записей в `.memory-bank/starter-rule-adoptions.json`: четыре реализации и одна устаревшая metadata-запись.

## Ожидаемый результат

1. Legacy reconciliation принимает только ignored exact-SHA manifest, проверяет task, commit, `main`, единственного parent, чистый worktree, QA/preview и историю публикации, затем добавляет отдельное evidence-событие. Ручное восстановление не требуется.
2. Successor refresh проверяет неизменность предыдущего proof, потом добавляет новый proof append-only; старый не перезаписывается.
3. Deploy до первой mutation сохраняет baseline в `.git`, определяет owned scope и после apply пропускает только неизменившиеся проблемы вне scope.
4. Time Doctor остаётся `disabled_unverified`, пока отдельная команда с явным подтверждением не пройдёт установку, canary и read-back; ошибка запускает rollback. Обычный deploy его не трогает.
5. Карта принятия указывает `applied_adapted` только там, где код и тесты действительно это доказывают.

## Техническая реализация

### Batch 1 — task conveyor

- Добавить общий manifest/proof guard с детерминированным hashing.
- Добавить project-owned команды legacy reconciliation и successor refresh.
- Сохранить совместимость текущего `--successor-commit`, но фиксировать proof chain append-only.
- Добавить fail-closed unit/integration coverage: stale SHA, изменённый proof, history gap, non-ignored manifest и продвижение `main` не по ancestry.

### Batch 2 — rollout health

- Вынести нормализацию и сравнение health snapshots в чистый модуль.
- Встроить baseline/post-apply capture вокруг выбранных deploy steps.
- Сохранять локальное evidence в `.git/codex-task-pipeline/deploy-health/`.
- Не считать устранёнными и не менять проблемы за пределами выбранных backend/frontend шагов.

### Batch 3 — optional Time Doctor capability

- Вынести activation transaction с dependency injection для тестов.
- Добавить persisted local status, exact preview, canary, authoritative `launchctl` read-back и rollback.
- Перевести status-команду на fail-closed проверку полного activation evidence.
- Доказать тестом, что `deploy:agent` не вызывает Time Doctor.

### Batch 4 — governance и adoption metadata

- Обновить точечные project-owned инструкции и eval spec без изменения product charter.
- Исправить пять adoption records с точными evidence paths.
- Не менять две действительно неприменимые записи: knowledge retrieval и mutating capability registry.

## Eval spec

### Хороший результат

- Команды отказываются менять state при любом несовпадении manifest, SHA, истории или предыдущего proof.
- Старое доказательство остаётся byte-identical, новое добавляется отдельной записью.
- Deploy блокируется при новой critical issue или неустранённой issue в owned scope.
- Неизменённая baseline issue вне scope перечисляется как residual и не блокирует bounded rollout.
- Time Doctor нельзя считать активным без успешных canary и read-back; обычный deploy не зависит от него.

### Недопустимый результат

- Ручная правка runtime state.
- Перезапись или обнуление предыдущего successor proof.
- PASS только потому, что один endpoint ответил, без baseline/delta.
- Автоматическая установка или проверка Time Doctor во время обычного backend/frontend deploy.
- Статус `applied_adapted` без исполняемого кода и regression tests.

### Критические границы

- Manifest tracked, symlinked, устарел или относится к другому task.
- Task commit имеет несколько parents либо worktree не чистый/не на exact commit.
- `main` не совпадает с `origin/main` или не является descendant ранее подтверждённого `main`.
- Вне scope появилась новая critical issue.
- Companion установлен, но canary или `launchctl` read-back не подтверждает работающий exact plist.

### Golden prompts

- «Восстанови старое состояние task по этому одобренному manifest и ничего больше не удаляй».
- «Обнови successor proof после продвижения main, сохранив старое доказательство».
- «Задеплой только backend и покажи, какие прежние проблемы frontend остались без изменений».
- «Активируй Time Doctor отдельно; при неуспешном canary верни предыдущее состояние».

### Сравнение old vs new

- Old: нет штатного legacy reconciliation. New: manifest-bound exact-SHA команда с history evidence.
- Old: successor state перезаписывает плоские proof fields. New: append-only proof chain и immutable prior hash.
- Old: health checks без сохранённой baseline. New: persisted scoped delta.
- Old: installer подтверждает только bootstrap. New: preview → confirmation → install → canary → read-back либо rollback.

### Минимальный порог

- 100% новых fail-closed regression tests PASS.
- `npm run qa:agent` PASS.
- `npm run qa:coverage:critical` PASS для изменённых critical scripts.

## TRIZ

Применяются принципы 1 «дробление» и 10 «предварительное действие»: четыре риска разделяются на независимые транзакции, а baseline/manifest/proof фиксируются до mutation. Принцип 24 «посредник» реализуется локальным evidence artifact, который связывает подтверждение владельца, точные SHA и последующий read-back, не превращая документацию в обещание без кода.

## Критерии приёмки

- [x] Legacy reconciliation работает только через approved ignored exact-SHA manifest и не выполняет cleanup.
- [x] Successor refresh сохраняет старый proof и добавляет новый append-only.
- [x] Deploy сохраняет baseline и post-apply delta с owned/residual classification.
- [x] Time Doctor activation изолирована от primary deploy и имеет rollback/read-back.
- [x] Metadata precommit normalization исправлена по существующему evidence.
- [x] Все четыре новые записи получили честный подтверждённый статус.
- [x] Product charter, SQLite и production data не изменены.

## Проверка

- Targeted Vitest для conveyor, deploy health и Time Doctor activation.
- `npm run qa:agent`.
- `npm run qa:coverage:critical`.
- После публикации — exact rule-share scan и report из returned snapshot.
