# Deploy (server layout: `/srv/gant/backend` + `/srv/gant/frontend`)

Ниже — **минимально необходимое** для деплоя:

- **backend**: Docker (порт `4000`, SQLite в volume)
- **frontend**: versioned static releases; `/srv/gant/frontend` — атомарно переключаемый symlink
- **rollback**: private managed bundles в `/srv/gant/rollback` вне Docker data volume

Канонический production flow запускается только из clean synchronized `main` через `$gantt-local-deploy`: всегда локальная сборка и передача проверенного архива в `npm run deploy:agent`. Запрос «сделай деплой» выбирает этот способ по умолчанию без отдельного уточнения. Он не является off-host disaster recovery: потеря всего host/disk требует отдельного backup sink и drill.

## Требования на сервере

- `git`
- `docker` + `docker compose`

## SSH-ключ оператора

Deploy, release и `db:prod:*` используют общий `resolveConfig()`: default — приватный Ed25519-ключ `~/.ssh/gantt-bb-deploy-ed25519-20261103`, сервер `ubuntu@18.199.37.133:22`. Явный `DEPLOY_SSH_KEY` перекрывает default. Старый RSA-ключ `bbai-vibe.pem` больше не выбирается автоматически; отсутствие нового ключа требует остановки, а не возврата к старому. Публичный файл `.pub` используется только при установке доступа на сервер.

## Backend: установка на сервер (тянем только `backend/` через sparse-checkout)

```bash
mkdir -p /srv/gant
cd /srv/gant

git clone --filter=blob:none --no-checkout <REPO_URL> backend
cd backend

git sparse-checkout init --cone
git sparse-checkout set backend
git checkout main

# важное: все дальнейшие команды выполнять в папке /srv/gant/backend/backend
cd backend
```

## Backend: запуск (команды выполняются в `/srv/gant/backend/backend`)

Первичный запуск требует заранее опубликованный immutable image с full-SHA tag. Production `docker build`, `docker compose build`, `--build` и mutable tags запрещены.

- Бэкенд слушает только loopback сервера на `http://127.0.0.1:4000`; внешний доступ идёт через nginx `/gant/api/`.
- Server-local healthcheck: `http://127.0.0.1:4000/api/health`
- SQLite хранится в Docker volume (переживает рестарты/пересборки контейнера).

## Backend: ручные операции с БД (обязательно отдельно от deploy)

Прод-миграции выполняются только вручную отдельными командами.

Локально в репозитории:

```bash
npm run db:prod:status
npm run db:prod:backup -- --label <release-tag>
npm run deploy:prepare -- --label <release-tag>
npm run db:prod:migrate -- --release-id <release-id> --label <release-tag>
npm run deploy:agent -- --release-id <release-id>
```

`db:prod:migrate` использует тот же production lock, останавливает backend и доказывает отсутствие writer. `db:prod:restore` намеренно заблокирован: восстановление live SQLite выполняется только через full release rollback с preview, quarantine и exact confirmation.

## Backend: (опционально) `.env` в `/srv/gant/backend/backend`

На сервере обязательно задать CORS-origin, strict DB policy и auth-конфигурацию:

Создай `.env` рядом с `docker-compose.yml`:

```bash
FRONTEND_ORIGIN=https://your-frontend-domain
DB_AUTO_MIGRATE=0
DB_STRICT_SCHEMA=1
AUTH_ENABLED=1
AUTH_USERS_JSON='[{"username":"<login>","passwordHash":"<scrypt-hash>"}]'
AUTH_SESSION_SECRET='<at-least-32-random-bytes>'
TIME_DOCTOR_CREDENTIALS_KEY_BASE64='<base64-encoded-32-byte-key>'
```

`TIME_DOCTOR_CREDENTIALS_KEY_BASE64` — отдельный стабильный секрет для персональных Time Doctor JWT: после base64-декодирования он должен содержать ровно 32 байта. Создайте и храните его в одобренном менеджере секретов; не передавайте значение в чат, git, логи или аргументы командной строки. Замена или потеря ключа делает существующие подключения недоступными и потребует переподключения пользователей.

`deploy:agent` проверяет этот ключ каноническим `backend/src/timeDoctorCredentialCrypto.js` до backend activation. Если ключ отсутствует, malformed или имеет неверный размер, rollout останавливается и выполняет доказуемый code recovery.

Перед включением персонального Time Doctor API отдельно выполните обычный backup/status/ручной migration gate для pending migration `20260729_time_doctor_connections`. `deploy:agent` миграцию не применяет. После миграции и безопасного добавления секрета перезапустите backend и проверьте только status/health без чтения значения секрета.

Не создавайте хеш вручную и не передавайте пароль в чат или аргументах shell. Локально сформируйте новый gitignored-файл с правами `600`; команда скрывает ввод и отказывается перезаписывать существующий файл:

```bash
npm run auth:generate -- --username <login> --output tmp/gantt-auth.env
```

Для нескольких аккаунтов внесите по одному логину на строку в локальный `tmp/gantt-auth-users.txt` и выполните:

```bash
npm run auth:generate -- --users-file tmp/gantt-auth-users.txt --output tmp/gantt-auth.env
```

Генератор отдельно и скрыто запросит пароль каждого пользователя; открытые пароли в файл не записываются.

Передайте файл через одобренный защищённый канал и добавьте из него только три `AUTH_*` строки в существующий `/srv/gant/backend/backend/.env`; не заменяйте этим файлом полный `.env`, где уже находятся `FRONTEND_ORIGIN` и DB policy. Не коммитьте и не печатайте его содержимое. Для второго аккаунта позже добавьте ещё один объект с уникальным `username` и отдельным хешем в `AUTH_USERS_JSON`; UI и формат сессии менять не требуется.

Production backend запускается fail-closed: пустые пользователи, слабый session secret, повторяющийся логин или `AUTH_ENABLED=0` останавливают startup. `deploy:agent` проверяет auth-конфигурацию до остановки текущего контейнера.


## Обновление release

Если `deploy:status` показывает legacy frontend directory, сначала получите отдельный read-only bootstrap preview. Без `--confirm` команда ничего не меняет:

```bash
npm run deploy:bootstrap
```

После проверки exact paths, frontend digest и projected free-space выполните только напечатанную preview-команду с exact release id и digest:

```bash
npm run deploy:bootstrap -- --release-id <release-id> \
  --confirm bootstrap:<release-id>:<preview-sha256>
```

Bootstrap копирует active tree в versioned staging, проверяет digest, сохраняет legacy directory и лишь затем атомарно активирует symlink. Ошибка nginx/read-back возвращает exact legacy directory. Это отдельная live-action gate; согласование implementation само по себе не разрешает её запуск.

```bash
npm run deploy:agent
```

Команда запускается локально только из clean synchronized `main`. Она сначала проверяет exact-SHA backend artifact и локальную frontend-сборку, затем создаёт sealed pre-migration rollback point до первой production mutation. При pending migrations conveyor останавливается и выводит release-bound команду `npm run db:prod:migrate -- --release-id <release-id> --label <release-tag>`. Ручные `git pull`, `docker compose up` и переключение production-компонентов вне conveyor не являются поддерживаемым release flow.

### Локальный backend artifact без GitHub Actions

Для любого запроса на деплой GanttBB используй project-local `$gantt-local-deploy`: всегда собирай локально, без проверки доступности GitHub Actions/Artifacts и без отдельного вопроса о способе сборки. Запрос «сделай деплой» или явный вызов skill является разовым разрешением на штатный build -> verify -> sealed prepare -> rollout -> read-back. Skill собирает backend локально как `linux/amd64`, связывает archive с full Git SHA и использует exact token как внутреннюю machine binding:

```bash
npm run deploy:local:artifact -- prepare
npm run deploy:local:artifact -- verify --confirm 'deploy-local:<full-sha>:<archive-sha256>'
```

Агент берёт token только из свежего manifest, автоматически выполняет verify и без owner echo передаёт проверенные `archivePath` и `archiveSha256` из verify read-back:

```bash
DEPLOY_BACKEND_ARTIFACT_PATH='<absolute-archive-path>' \
DEPLOY_BACKEND_ARTIFACT_SHA256='<archive-sha256>' \
DEPLOY_LOCAL_CONFIRMATION='deploy-local:<full-sha>:<archive-sha256>' \
npm run deploy:prepare -- --label local-<short-sha>

DEPLOY_BACKEND_ARTIFACT_PATH='<absolute-archive-path>' \
DEPLOY_BACKEND_ARTIFACT_SHA256='<archive-sha256>' \
DEPLOY_LOCAL_CONFIRMATION='deploy-local:<full-sha>:<archive-sha256>' \
npm run deploy:agent -- --release-id '<release-id>'
```

Local artifact mode не вызывает `gh`, GitHub Actions/Artifacts, registry login или registry pull. Он всё ещё сверяет local/server source с `origin/main`, поэтому это не air-gapped deploy. Явный вызов и confirmation token не разрешают migration, rollback, retention или cleanup: pending migrations и error/material drift требуют остановки. `deploy:prepare` только запечатывает release; production считается обновлённым лишь после `deploy:agent`, статуса `stable` и independent runtime/DB/health read-back.




## Frontend: versioned staging и атомарное переключение

### 1) Локально: собрать static export

Важно:

- В **dev** фронт всегда ходит на `http://localhost:4000`.
- В **prod**:
  - если раздаёшь через master nginx по пути `/gant` (как сейчас), то проще всего “вшить” `NEXT_PUBLIC_API_URL=/gant` на этапе build → фронт будет ходить на `/gant/api/*`.
  - если не задавать `NEXT_PUBLIC_API_URL`, будет использоваться same-origin `/api/*` (под схему где nginx проксирует `/api`).

```bash
npm ci
npm run build
```

После сборки появится папка `out/` — это и есть готовая статика.

### 2) Загрузка и активация

Не запускайте rsync вручную. `deploy:agent` отправляет `out/` только в `/srv/gant/releases/frontend/<release-id>.staging`, добавляет недостающие `_next/static/**` файлы непосредственно предыдущего исходного build, проверяет итоговый server-side tree digest, переименовывает staging в immutable release directory и переключает `/srv/gant/frontend` через temporary symlink + atomic rename. Source build, compatibility plan и final tree имеют отдельные sealed digests; compatibility-only файлы старше одного релиза дальше не переносятся. Direct `rsync --delete` в active path запрещён.

### 3) Сервер: отдать статику

Любой статика‑сервер подойдёт (например nginx). Node.js на сервере **не нужен**.

#### Важно для “проект в подпапке”

Фронт поддерживает URL вида `.../gant/p/<projectId>/` (это нужно, чтобы каждый проект открывался по своему “пути/подпапке”).
Так как сборка — **static export**, nginx должен отдавать один и тот же `index.html` для этих подпутей (SPA fallback).

Пример (идея `try_files`, адаптируй под свой `root/alias`):

```nginx
# API проксируем отдельно (как и раньше)
location ^~ /gant/api/ {
  proxy_pass http://127.0.0.1:4000/gant/api/;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}

# Static assets никогда не должны попадать в SPA fallback: отсутствующий JS/CSS = 404, не index.html.
location ^~ /gant/_next/static/ {
  alias /srv/gant/frontend/_next/static/;
}

# Любые подпапки проектов должны возвращать /gant/index.html
location ^~ /gant/p/ {
  try_files $uri $uri/ /gant/index.html;
}

# (опционально) общий fallback под /gant/
location /gant/ {
  try_files $uri $uri/ /gant/index.html;
}
```

#### Сжатие публичных JS/CSS

Канонический фрагмент — `deploy/nginx/gantt-static.conf`: один `location ^~ /gant/_next/static/` с существующим static alias, gzip уровня 6 для `application/javascript`, `text/javascript`, `text/css`, порогом 1024 байта и `Vary: Accept-Encoding`. Он не меняет API, SPA fallback или политику кеширования. Фрагмент предназначен ровно для одного включения **внутри существующего `server`**, который обслуживает GanttBB.

Перед применением прочитайте effective nginx config и сохраните exact backup `/etc/nginx/apps/gant.conf` с правами и владельцем в уникальный файл, например `/etc/nginx/gantt-config-backups/gant-<timestamp>.conf`. Backup должен находиться **вне** `/etc/nginx/apps/*.conf` и других активных include wildcard. Не создавайте рядом второй `*.conf` с фрагментом одновременно с его вставкой в `gant.conf`: это даст duplicate location. Если static location уже существует, добавьте gzip-директивы в него; если отсутствует — точечно добавьте только этот блок в существующий app config, не заменяя остальные location. Не включайте фрагмент дважды.

До reload выполните `sudo nginx -t`. При ошибке восстановите exact backup и повторите проверку; ошибочную конфигурацию не перезагружайте. Только после успешной проверки выполните `sudo systemctl reload nginx`. Встроенный тип `text/html` nginx сжимает независимо от списка `gzip_types`, поэтому `_next/static/` должен содержать только публичные build assets, без HTML; основной `/gant/index.html` остаётся вне нового location. См. [документацию nginx gzip_types](https://nginx.org/en/docs/http/ngx_http_gzip_module.html#gzip_types).

После reload проверьте GET для одного актуального JS и одного CSS размером больше 1024 байт. Для каждого URL выполните два запроса без cookie/auth и без `--compressed`, чтобы сохранить реальные переданные байты:

```bash
curl --fail --silent --show-error -H 'Accept-Encoding: gzip' \
  -D gzip.headers -o asset.gz '<public-origin>/gant/_next/static/<exact-asset-path>'
curl --fail --silent --show-error -H 'Accept-Encoding: identity' \
  -D identity.headers -o asset.identity '<public-origin>/gant/_next/static/<exact-asset-path>'
gzip -dc asset.gz > asset.decoded
sha256sum asset.decoded asset.identity
cmp asset.decoded asset.identity
wc -c asset.gz asset.identity
```

Файлы evidence создавайте в отдельном пустом каталоге для каждого asset. В gzip-ответе должны быть `Content-Encoding: gzip` и `Vary: Accept-Encoding`, в identity — отсутствие `Content-Encoding`; `Content-Type` должен соответствовать JS/CSS. SHA-256 и `cmp` должны подтвердить идентичные распакованные байты, а gzip размер — быть минимум на 50% меньше identity. Дополнительно сравните с сохранённым baseline GET `/gant/` и разрешённого read-only API endpoint: статус, тип и `Content-Encoding` не должны измениться. Отсутствующий static asset должен возвращать 404, без HTML fallback.

При ошибке синтаксиса или runtime read-back восстановите **именно сохранённый exact backup** в `/etc/nginx/apps/gant.conf`, выполните `sudo nginx -t`, затем reload и повторите baseline GET. Не откатывайте конфигурацию других приложений и не заменяйте app config содержимым фрагмента. Локальная contract-проверка: `npm run task:test -- --run scripts/gantt-static-compression.test.ts`; она не заменяет server-side `nginx -t` и GET read-back.

## Rollback

Read-only status и preview:

```bash
npm run deploy:status
npm run deploy:rollback -- --release-id previous
```

Alias `previous` допустим только для preview. Execute использует exact release id и confirmation из свежего preview:

```bash
npm run deploy:rollback -- --release-id <release-id> --mode code-only \
  --confirm code-rollback:<release-id>:<preview-sha256>

npm run deploy:rollback -- --release-id <release-id> --mode full \
  --confirm rollback:<release-id>:<preview-sha256>
```

`code-only` не меняет SQLite. `full` после остановки writer создаёт и проверяет pre-swap quarantine, выполняет candidate + same-filesystem rename и оставляет quarantine минимум на 72 часа. Любой image/frontend/DB/health drift блокирует success.

После успешного `code-only` rollback вернуться к target можно только по exact id исходного нового release. Сначала получите новый read-only preview; alias `previous` здесь не используется:

```bash
npm run deploy:rollback -- --release-id <original-target-release-id>

npm run deploy:rollback -- --release-id <original-target-release-id> --mode code-only \
  --confirm code-return:<original-target-release-id>:<preview-sha256>
```

Preview возврата требует immutable receipt последнего успешного `code-only` rollback, состояние `rolled_back`, exact current runtime/compose/volume/SQLite evidence и sealed target image ID. При отсутствии target image допускается только rehydrate exact successful workflow artifact с совпадающими archive SHA-256, image ID и OCI revision до остановки backend. Возврат после `full` rollback, при `pendingBefore` migrations, stale receipt, runtime/DB drift или через confirmation `code-rollback` блокируется без mutation. В таком случае нужен отдельный migration/deploy triage, а не ручное переключение компонентов.

## Retention и hold

```bash
npm run deploy:retention -- --dry-run
npm run deploy:retention -- --apply --confirm prune:<plan-sha256>
npm run deploy:hold -- --release-id <release-id> --confirm hold:<release-id>
npm run deploy:hold -- --release-id <release-id> --release --confirm unhold:<release-id>
```

GC удаляет только exact manifest-owned paths неизменного плана. Current/immediate previous/manual hold/unresolved failures, legacy `/data/backups`, `/data/rollback`, unknown images/volumes и неизвестные файлы не удаляются. Default disk floor после capture — 2 GiB; обычных successful managed payload одновременно не более трёх.
