# Локальный deploy: ошибки и безопасное восстановление

Читай этот файл при blocker, retry, partial rollout или расхождении read-back. Не превращай частичное evidence в PASS.

| Симптом | Что это значит | Безопасное действие |
| --- | --- | --- |
| GitHub Actions не стартует, `runner_id=0`, billing/spending-limit | CI-инфраструктура заблокирована до QA/build | Использовать local artifact mode; не считать это product failure и не ждать GitHub artifact |
| `docker info` не отвечает | Локальный daemon выключен | Helper запускает только уже установленный Colima; ничего не устанавливать и не переключать Docker context молча |
| `docker buildx` отсутствует | Нет buildx plugin, а не Docker build capability | Использовать `docker build --platform linux/amd64`; не устанавливать plugin во время срочного deploy |
| Образ собран как `arm64` | Apple Silicon default не совпадает с production | Остановиться до archive; rebuild `linux/amd64`, затем проверить `Architecture`, OCI revision и image ID |
| В local mode видны `gh run ...` | Env local artifact mode не применился | Остановиться до server mutation; проверить оба `DEPLOY_BACKEND_ARTIFACT_*`, не подменять `gh` временным shim |
| Helper запущен из `codex/*`, main dirty или divergence не `0 0` | Backend/frontend/server могут получить разные ревизии | Остановиться, закончить/publish task через conveyor и повторить из clean synchronized `main` |
| Archive basename не содержит exact SHA | Нельзя доказать связь байтов и target revision | Пересобрать helper-командой; не переименовывать archive вручную |
| Local или remote archive digest не совпал | Archive заменён, повреждён или выбран не тот manifest | Удалять production ничего не нужно; stop, rebuild, показать новый token и получить новое подтверждение |
| `deploy:status` до staging не видит target image | Exact main image ещё не загружен на server | Если active backend/frontend health штатны, это ожидаемый pre-stage gap, а не outage; staging должен загрузить image до runtime switch |
| `deploy:prepare` напечатал общий success | Sealed prepare завершён, но active runtime ещё может быть старым | Записать release ID и продолжить `deploy:agent -- --release-id`; не говорить владельцу, что deploy готов |
| Pending migrations | Новый code image требует ручного schema decision | Никакой автомиграции; sealed release-bound triage, owner decision, `db:prod:status`, затем resume того же release |
| SSH key path устарел | Локальная инфраструктурная ссылка изменилась | Использовать текущий `resolveConfig` candidate или локальный `DEPLOY_SSH_KEY`; никогда не печатать ключ/секрет и не править credential file |
| `Permission denied (publickey)` | Сервер не принял выбранный ключ; наличие файла не доказывает доступ | Проверить read-only подключение с тем же приватным ключом и `IdentitiesOnly=yes`; показать точную ошибку, путь и адрес. Default — `~/.ssh/gantt-bb-deploy-ed25519-20261103`; не подставлять `.pub` и не возвращаться к `bbai-vibe.pem`. Не менять серверные ключи без отдельного разрешения |
| Frontend upload/switch упал после backend activation | Partial deploy | Доверить conveyor automatic previous-code recovery; active frontend symlink не менять вручную; затем `deploy:status` |
| Final health/read-back упал | Runtime result не доказан | Статус только `failed_recovered`, `changed_unverified` или `rollback_failed`; выполнить напечатанную status/recovery command |
| Remote host не имеет `node` | Host CLI не гарантирован, контейнерный runtime остаётся источником | Использовать `deploy:status`, POSIX `grep/readlink/curl` или `docker ...`; не считать отсутствие host Node product failure |
| Старый Vitest flag больше не поддерживается | QA-команда устарела, тест ещё не запускался | Использовать текущий package script без скопированных legacy flags; отдельно зафиксировать infra/CLI mismatch |
| macOS + Node 24.12.0: два `release-bundle` теста падают с `ERR_FS_EISDIR` / `Path is a directory` на `frontend.next-*` | Возможен известный сбой очистки symlink в этой версии Node, а не ошибка release-кода | Проверить неизменённые тесты через `npm exec --yes --package=node@24.22.2 -- npm run task:test -- scripts/release-bundle.test.ts`. Только после PASS продолжить полный QA/разрешённый finish с тем же process-scoped runtime; не менять системный Node, не обходить QA и не патчить rollback лишь по этому симптому |
| Retry после prepare | Уже существует exact sealed release | Не создавать новый rollback bundle вслепую; использовать тот же release ID, SHA и digest по safe resume command |
| Resume command имеет перевёрнутый диапазон, например `2 -> 1` | Старая подсказка CLI некорректна | Не выполнять её; для продолжения после шага 1 диапазон обязан быть `--from-step 2 --to-step 2` с exact release ID |

## Запрещённые обходы

- Не выполнять production `docker build`, `docker compose build`, `--build`, mutable tag или registry pull.
- Не делать direct `rsync --delete` в active frontend path.
- Не применять migration, full DB restore, retention prune или stale-lock removal по deploy token.
- Не удалять archive/manifest до статуса `stable`; после успеха не чистить их без отдельного exact cleanup решения.
- Не печатать credential values, `.env`, SSH private key, registry token или connection string.
- Не объявлять «полностью без GitHub», если source synchronization реально обращалась к `origin/main` на GitHub.
