# Deploy (server layout: `/srv/gant/backend` + `/srv/gant/frontend`)

Ниже — **минимально необходимое** для деплоя:

- **backend**: Docker (порт `4000`, SQLite в volume)
- **frontend**: статика (папка `out/` → rsync в `/srv/gant/frontend`)

## Требования на сервере

- `git`
- `docker` + `docker compose`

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

```bash
docker compose up -d --build
```

- Бэкенд слушает только loopback сервера на `http://127.0.0.1:4000`; внешний доступ идёт через nginx `/gant/api/`.
- Server-local healthcheck: `http://127.0.0.1:4000/api/health`
- SQLite хранится в Docker volume (переживает рестарты/пересборки контейнера).

## Backend: ручные операции с БД (обязательно отдельно от deploy)

Прод-миграции выполняются только вручную отдельными командами.

Локально в репозитории:

```bash
npm run db:prod:status
npm run db:prod:backup -- --label <release-tag>
npm run db:prod:migrate -- --label <release-tag>
# при необходимости откат
npm run db:prod:restore -- --backup <backup-file>
```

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

`deploy:agent` проверяет этот ключ каноническим `backend/src/timeDoctorCredentialCrypto.js` на сервере сразу после auth/migration preflight и до `docker compose down`. Если ключ отсутствует, malformed или имеет неверный размер, rollout останавливается до downtime, чтобы backend не перезапускался в неактивированное состояние.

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


## Backend: обновление (команды выполняются в `/srv/gant/backend/backend`)

```bash
cd /srv/gant/backend
git pull

cd backend
docker compose up -d
```

`deploy:agent` останавливается, если на сервере есть pending migrations, и выводит команду ручного исправления `npm run db:prod:migrate -- --label <release-tag>`.




## Frontend: деплой как статики (локально build → rsync `out/` в `/srv/gant/frontend/`)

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

### 2) Локально: rsync `out/` на сервер

```bash
rsync -avz --delete ./out/ user@server:/srv/gant/frontend/
```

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

# Любые подпапки проектов должны возвращать /gant/index.html
location ^~ /gant/p/ {
  try_files $uri $uri/ /gant/index.html;
}

# (опционально) общий fallback под /gant/
location /gant/ {
  try_files $uri $uri/ /gant/index.html;
}
```
