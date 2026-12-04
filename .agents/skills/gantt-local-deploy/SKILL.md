---
name: gantt-local-deploy
description: "Способ деплоя GanttBB по умолчанию для запросов «сделай деплой», «выложи на сервер», «обнови сервер» и «релиз»: всегда локально собрать exact-SHA backend и развернуть backend/frontend без GitHub Actions, GitHub Artifacts и registry pull. Выполнить полный rollout clean synchronized main; остановиться перед pending migration либо при ошибке или material drift. Не использовать для air-gapped rollout без origin/main."
---

# Локальный deploy GanttBB

Это способ деплоя GanttBB по умолчанию. Любой запрос на деплой, включая «сделай деплой» без слова «локально», запускает локальную сборку; не проверяй доступность GitHub Actions/Artifacts и не запрашивай отдельное разрешение на этот способ. Skill напрямую передаёт точный образ, но сохраняет канонический Git-контракт: локальный и серверный `main` сверяются с `origin/main`. Если владелец требует вообще ни одного обращения к GitHub, включая Git remote, остановись: текущий production conveyor не является air-gapped.

Перед работой прочитай `AGENTS.md`, `.memory-bank/project-context.md`, `.memory-bank/qa-playbook.md`, `.memory-bank/eval-specs/gantt-local-deploy-skill.md` и `DEPLOY.md`. При ошибке или возобновлении дополнительно прочитай [references/failure-playbook.md](references/failure-playbook.md).

## SSH-доступ

- Общий `resolveConfig()` для deploy, release и `db:prod:*` по умолчанию использует приватный Ed25519-ключ `~/.ssh/gantt-bb-deploy-ed25519-20261103`. Путь строится от домашней папки пользователя, поэтому одинаково работает из canonical main и task worktree. Файл с окончанием `.pub` предназначен для установки на сервер, а не для подключения.
- Текущий сервер: `ubuntu@18.199.37.133:22`. До сборки проверь выбранным приватным ключом read-only подключение `ssh -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=15 -p 22 -i <private-key-path> ubuntu@18.199.37.133 'id -un'`; ожидается `ubuntu`. Учитывай явные `DEPLOY_SSH_KEY`, `DEPLOY_SSH_USER` и `DEPLOY_SSH_HOST`, если они заданы владельцем.
- Явный `DEPLOY_SSH_KEY` имеет приоритет; сохраняй один выбранный ключ во всех стадиях prepare, rollout, DB/status и read-back. Не возвращайся автоматически к старому RSA-ключу `bbai-vibe.pem`. При отсутствующем ключе или `Permission denied (publickey)` остановись до server mutation и сообщи точный текст ошибки, выбранный путь и проверенный адрес. Не спрашивай путь повторно, если он уже известен.
- Приватные ключи не печатай, не копируй в репозиторий и не меняй при обновлении навыка. Запрос на деплой не разрешает создавать, архивировать или удалять ключи.

## Ворота полномочий

- Явный вызов `$gantt-local-deploy` или запрос на деплой GanttBB («сделай деплой», «выложи на сервер», «обнови сервер», «релиз», включая локальный деплой) является разовым разрешением на весь штатный flow текущего запуска: local build -> verify -> sealed prepare -> rollout -> authoritative read-back. Простое упоминание деплоя или вопрос о нём не разрешает rollout. «Проверь релиз», «подготовь релиз, не выкатывай» и слово «релиз» вне команды обновить production не разрешают активацию.
- Не проси владельца копировать или повторно присылать `deploy-local:<full-sha>:<archive-sha256>`. Это не отдельное owner confirmation, а техническая привязка к exact SHA/digest: возьми token только из свежего manifest и передавай его helper/deploy-agent автоматически.
- Новый SHA, пересобранный архив, изменившийся digest, dirty/divergent `main` или material runtime drift останавливает flow как ошибка. Не создавай новое разрешение за владельца и не продолжай со старым token.
- Останавливайся для ответа владельца только перед pending production migration либо при ошибке/drift, для которых нужен выбор или новое действие. Штатные промежуточные статусы не должны требовать ответа.
- Не применяй production migrations автоматически. Не удаляй локальные архивы, rollback bundles или release artifacts автоматически.
- Разовое разрешение не включает migration, rollback, retention, cleanup, air-gapped rollout или иные операции вне обычного deploy flow.

## Фаза 1. Подготовить локальный артефакт

Работай только из canonical `main`. Не запускай этот flow из `codex/*` worktree.

```bash
npm run deploy:local:artifact -- prepare
```

Helper обязан до сборки доказать:

- branch `main`, чистое дерево, `HEAD == origin/main`, divergence `0 0`;
- доступный Docker daemon; если Docker выключен и Colima уже установлен, helper запускает Colima, но ничего не устанавливает;
- если helper сам запустил Colima, он останавливает её после подготовки архива, ошибки или отмены через `SIGINT`/`SIGTERM` и проверяет состояние профиля. Выбранный пользователем Docker-контекст сохраняется. Параллельная подготовка архива в рабочих копиях одного репозитория блокируется до завершения первой;
- сборку через обычный `docker build --platform linux/amd64`, без зависимости от buildx plugin;
- full-SHA image tag, OCI revision равную Git SHA, architecture `amd64` и content-addressed image ID;
- закрытый локальный archive/manifest в git-common runtime directory и SHA-256 архива.

Из JSON результата возьми `confirmationToken`, `manifestPath`, `archivePath`, `archiveSha256`, `imageId`. Не проси владельца подтверждать token: сразу переходи к verify в том же запуске. Не восстанавливай token из памяти и не используй manifest другого запуска.

## Фаза 2. Проверить подтверждение

Сразу после prepare повторно проверь текущий `main`, свежий manifest и байты архива exact token из результата helper:

```bash
npm run deploy:local:artifact -- verify --confirm 'deploy-local:<full-sha>:<archive-sha256>'
```

Используй только `archivePath` и `archiveSha256` из успешного verify read-back. Не восстанавливай значения по памяти и не выбирай «последний похожий» manifest. Verify должен завершиться до любого server mutation.

## Фаза 3. Sealed prepare и rollout

Передай проверенный локальный archive каноническому deploy-agent через все три env-поля:

```bash
DEPLOY_BACKEND_ARTIFACT_PATH='<absolute-archive-path>' \
DEPLOY_BACKEND_ARTIFACT_SHA256='<archive-sha256>' \
DEPLOY_LOCAL_CONFIRMATION='deploy-local:<full-sha>:<archive-sha256>' \
npm run deploy:prepare -- --label local-<short-sha>
```

Local mode корректен только если в выводе нет `gh run list`, `gh run download`, registry login или `docker pull`. Он должен:

1. повторно проверить локальный digest;
2. передать archive напрямую по SSH;
3. сравнить remote SHA-256;
4. выполнить `docker load` и удалить только remote temporary archive;
5. проверить OCI revision и image ID;
6. сохранить sealed rollback point с SQLite/frontend/previous-image evidence до container/frontend mutation.

Запиши exact `releaseId`. Сообщение CLI «деплой завершён» после `--prepare-only` не доказывает rollout: на этом этапе active production ещё может быть прежним.

Если `pending migrations` не пуст, остановись и запроси отдельное решение владельца. Дай обязательный triage `ids -> commit/date -> DDL/DML -> impact/risk -> применять/не применять -> exact release-bound command`; после решения повтори `db:prod:status`. Deploy invocation и token не разрешают migration.

Если prepare готов и migrations отсутствуют, используй тот же archive/digest и exact release:

```bash
DEPLOY_BACKEND_ARTIFACT_PATH='<absolute-archive-path>' \
DEPLOY_BACKEND_ARTIFACT_SHA256='<archive-sha256>' \
DEPLOY_LOCAL_CONFIRMATION='deploy-local:<full-sha>:<archive-sha256>' \
npm run deploy:agent -- --release-id '<release-id>'
```

Не создавай новый prepare при обычном retry. Возобновляй тот же release только по напечатанной safe command и тому же SHA/digest; digest drift является ошибкой и требует остановки до решения владельца.

## Фаза 4. Authoritative read-back

После успешного exit независимо выполни `npm run deploy:status` и докажи:

- `currentReleaseId == releaseId`, status `stable`, production lock отсутствует;
- local `HEAD`, `origin/main`, server Git SHA, running image revision равны exact SHA;
- running image ref и content-addressed image ID совпадают с sealed target;
- frontend symlink указывает на `/srv/gant/releases/frontend/<release-id>`, tree digest совпадает;
- backend `/api/health` возвращает `ok`, обе protected session routes дают `401`, public `/gant/` даёт `200`;
- `DB_AUTO_MIGRATE=0`, strict schema, `pendingMigrations=[]`; DB byte/logical/applied-migration hashes согласованы с release evidence;
- health delta `passed` с `residual=0`; локальный `main` снова чист и divergence `0 0`.

Для server read-back не предполагай наличие host-level `node`: используй project status command, container runtime или POSIX tools. Успех не объявляй по одному exit code, HTTP 200 или тексту prepare.

## Итоговый ответ

Коротко сообщи: exact SHA, release ID/status, archive digest, image ID, frontend release, health/auth/frontend checks, DB/pending migrations, rollback point и чистоту `main`. Явно скажи: GitHub Actions/Artifacts не использовались; GitHub Git remote использовался только для canonical source synchronization, если это было так. Не проси постфактум прислать deploy token.
