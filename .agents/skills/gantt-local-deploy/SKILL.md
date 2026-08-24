---
name: gantt-local-deploy
description: "Локально собрать exact-SHA backend GanttBB и безопасно развернуть backend/frontend в production без GitHub Actions, GitHub Artifacts и registry pull. Использовать при просьбах о локальном деплое, неоплаченном или недоступном GitHub Actions либо при exact подтверждении deploy-local:FULL_SHA:SHA256; не использовать для обычного CI-деплоя или air-gapped rollout без origin/main."
---

# Локальный deploy GanttBB

Этот skill заменяет только GitHub Actions/Artifacts в backend artifact flow. Он локально собирает и напрямую передаёт точный образ, но сохраняет канонический Git-контракт: локальный и серверный `main` сверяются с `origin/main`. Если владелец требует вообще ни одного обращения к GitHub, включая Git remote, остановись: текущий production conveyor не является air-gapped.

Перед работой прочитай `AGENTS.md`, `.memory-bank/project-context.md`, `.memory-bank/qa-playbook.md`, `.memory-bank/eval-specs/gantt-local-deploy-skill.md` и `DEPLOY.md`. При ошибке или возобновлении дополнительно прочитай [references/failure-playbook.md](references/failure-playbook.md).

## Ворота полномочий

- Просьба «сделай локальный деплой» разрешает локальную подготовку артефакта, но не production mutation.
- Перед первой записью на сервер покажи владельцу точный токен `deploy-local:<full-sha>:<archive-sha256>` и остановись.
- Только точный токен из текущего локального manifest разрешает `deploy:prepare` и дальнейший rollout этого SHA/digest.
- Новый SHA, пересобранный архив, изменившийся digest, dirty/divergent `main` или material runtime drift обнуляет старое подтверждение.
- Не применяй production migrations автоматически. Не удаляй локальные архивы, rollback bundles или release artifacts автоматически.

## Фаза 1. Подготовить локальный артефакт

Работай только из canonical `main`. Не запускай этот flow из `codex/*` worktree.

```bash
npm run deploy:local:artifact -- prepare
```

Helper обязан до сборки доказать:

- branch `main`, чистое дерево, `HEAD == origin/main`, divergence `0 0`;
- доступный Docker daemon; если Docker выключен и Colima уже установлен, helper запускает Colima, но ничего не устанавливает;
- сборку через обычный `docker build --platform linux/amd64`, без зависимости от buildx plugin;
- full-SHA image tag, OCI revision равную Git SHA, architecture `amd64` и content-addressed image ID;
- закрытый локальный archive/manifest в git-common runtime directory и SHA-256 архива.

Из JSON результата возьми `confirmationToken`, `manifestPath`, `archivePath`, `archiveSha256`, `imageId`. Покажи владельцу полный token и коротко укажи SHA, digest и что production ещё не менялся. Не запускай `deploy:prepare` до ответа владельца.

## Фаза 2. Проверить подтверждение

После exact token сначала повторно проверь текущий `main`, manifest и байты архива:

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

Если `pending migrations` не пуст, остановись. Дай обязательный triage `ids -> commit/date -> DDL/DML -> impact/risk -> применять/не применять -> exact release-bound command`; после решения повтори `db:prod:status`. Старый deploy token не разрешает migration.

Если prepare готов и migrations отсутствуют, используй тот же archive/digest и exact release:

```bash
DEPLOY_BACKEND_ARTIFACT_PATH='<absolute-archive-path>' \
DEPLOY_BACKEND_ARTIFACT_SHA256='<archive-sha256>' \
DEPLOY_LOCAL_CONFIRMATION='deploy-local:<full-sha>:<archive-sha256>' \
npm run deploy:agent -- --release-id '<release-id>'
```

Не создавай новый prepare при обычном retry. Возобновляй тот же release только по напечатанной safe command и тому же SHA/digest; digest drift требует новой сборки и нового подтверждения.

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

Коротко сообщи: exact SHA, release ID/status, archive digest, image ID, frontend release, health/auth/frontend checks, DB/pending migrations, rollback point и чистоту `main`. Явно скажи: GitHub Actions/Artifacts не использовались; GitHub Git remote использовался только для canonical source synchronization, если это было так.
