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

- Бэкенд будет доступен на `http://<server>:4000`
- Healthcheck: `http://<server>:4000/api/health`
- SQLite хранится в Docker volume (переживает рестарты/пересборки контейнера).

## Backend: (опционально) `.env` в `/srv/gant/backend/backend`

**Не обязательно.** Но на сервере лучше ограничить CORS:

Создай `.env` рядом с `docker-compose.yml`:

```bash
FRONTEND_ORIGIN=https://your-frontend-domain
```


## Backend: обновление (команды выполняются в `/srv/gant/backend/backend`)

```bash
cd /srv/gant/backend
git pull

cd backend
docker compose up -d --build
```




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



