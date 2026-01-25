# Project Architecture: Business Booster Gantt (актуально)

Профессиональный инструмент планирования с диаграммой Ганта и CPM (Critical Path Method), брендированный под Business Booster.

## TL;DR

- **Frontend**: Next.js (App Router) + React + TypeScript + Tailwind.
- **Backend**: Node.js + Express (REST API).
- **DB**: SQLite (через `better-sqlite3`), файл по умолчанию `backend/data/gantt-bb.sqlite`.
- **Persistence**: фронт держит state в памяти (React state), **автосейв** отправляет снапшот на бэкенд, который сохраняет в SQLite.

---

## 1) Текущий стек

### Frontend

- **Next.js**: 16.1.2 (App Router)
- **React**: 19.2.3
- **TypeScript**
- **Tailwind CSS**: v4
- **Icons**: `lucide-react`
- **Tests**: `vitest`

### Backend

- **Express** (REST API)
- **CORS**
- **SQLite**: `better-sqlite3`

---

## 2) Структура репозитория

```
GantChartBB/
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── globals.css
│   │   └── page.tsx              # основная страница (UI + логика)
│   └── lib/
│       ├── api.ts                # клиент API + (де)сериализация снапшотов
│       ├── types.ts              # доменные типы (Task/Group/ProjectSnapshot и т.д.)
│       ├── initialState.ts       # сид/дефолтные данные
│       └── ...tests
├── backend/
│   ├── src/
│   │   ├── index.js              # Express app
│   │   ├── db.js                 # SQLite schema + load/save state
│   │   └── routes/
│   │       ├── state.js          # /api/state
│   │       ├── snapshots.js      # /api/saves
│   │       └── scenarios.js      # /api/scenarios
│   └── data/
│       └── gantt-bb.sqlite       # SQLite файл (по умолчанию)
├── Brandbook/                    # фирстиль (цвета/логотип)
├── research/                     # исходная логика/исследования (CPM/Gantt)
├── package.json                  # фронт + удобные скрипты для запуска обоих сервисов
└── ...
```

---

## 3) Runtime-архитектура (как оно работает)

### 3.1 Frontend (Next.js)

- UI и основная бизнес-логика (CPM/расписание/иерархия задач/drag-and-drop) живут в `src/app/page.tsx`.
- Состояние проекта хранится в React state (в памяти) и преобразуется в **Project Snapshot** для сохранения/загрузки.
- Работа с API инкапсулирована в `src/lib/api.ts`:
  - преобразование дат в ISO-строки при сохранении
  - обратное преобразование ISO-строк в `Date` при загрузке
  - вызовы REST endpoints

### 3.2 Backend (Express)

Backend стартует как отдельный процесс (`backend/src/index.js`) и предоставляет REST API:

- `GET /api/health` — healthcheck
- `GET /api/state` — загрузка текущего состояния проекта из БД
- `PUT /api/state` — полная перезапись состояния проекта (bulk)
- `PATCH /api/state` — поштучное сохранение изменений сущностей (инкрементально)
- `GET /api/saves` — список именованных сохранений (snapshots)
- `POST /api/saves` — создание именованного сохранения
- `GET /api/saves/:id` — загрузка конкретного сохранения
- `GET /api/scenarios` — список сценариев (для оценки)
- `GET /api/scenarios/:id` — загрузка сценария
- `POST /api/scenarios` — создание сценария
- `PUT /api/scenarios/:id` — обновление сценария
- `DELETE /api/scenarios/:id` — удаление сценария
- `POST /api/scenarios/:id/clone` — клонирование сценария

### 3.3 Database (SQLite)

Хранилище — SQLite через `better-sqlite3`. По умолчанию файл:

- `backend/data/gantt-bb.sqlite`

Схема создается/мигрируется при старте бэкенда в `backend/src/db.js` (`initDb()`).

---

## 4) Данные и “снапшот” проекта (на уровне контракта)

Фронт и бэк обмениваются:

- **снапшотом проекта** (единый JSON payload) для загрузки и сохранения по требованию
- **инкрементальными изменениями** (PATCH) для автосохранения отдельных сущностей

Ключевая идея:

- на фронте в state хранятся `Date`
- при запросах к API даты сериализуются в ISO-строки
- бэк сохраняет структурированные сущности в таблицы SQLite (и частично хранит JSON поля)

Backend поддерживает `projectId` через query-параметр:

- если `projectId` не передан — используется дефолтный проект (`default`)

---

## 5) Scenario Estimation Module (оценка сценариев)

Модуль для оценки проекта через “сценарии” (набор строк по типам работ), который считает ориентировочные трудозатраты/стоимость и позволяет сравнивать варианты.

### 5.1 Frontend

- UI вкладки: `src/app/page.tsx` (tab `Scenarios`).
- Типы: `src/lib/types.ts` (`Scenario`, `ScenarioLine`).
- Клиент API: `src/lib/api.ts` (`listScenarios`, `getScenario`, `createScenario`, `updateScenario`, `deleteScenario`, `cloneScenario`).

### 5.2 Backend

- Роутер: `backend/src/routes/scenarios.js`
- Эндпоинты (с `projectId` в query):
  - `GET /api/scenarios?projectId=...`
  - `GET /api/scenarios/:id?projectId=...`
  - `POST /api/scenarios?projectId=...`
  - `PUT /api/scenarios/:id?projectId=...`
  - `DELETE /api/scenarios/:id?projectId=...`
  - `POST /api/scenarios/:id/clone?projectId=...`

Примечание по деплою под `/gant`: доступны эквиваленты `/gant/api/scenarios/*` (см. `backend/src/index.js`).

---

## 6) Переменные окружения (env) — нужно ли настраивать?

### 5.1 Для запуска “как есть” (локально)

**Нет, обязательных env нет.** Всё поднимается на дефолтах:

- Frontend по умолчанию ходит на `http://localhost:4000`
- Backend по умолчанию слушает `http://localhost:4000`
- SQLite использует `backend/data/gantt-bb.sqlite`

### 5.2 Рекомендуемые env (по ситуации)

#### Frontend: `.env.local` в корне репо

- **`NEXT_PUBLIC_API_URL`** — URL API (если бэкенд не на `localhost:4000`)

Пример:

```bash
NEXT_PUBLIC_API_URL=http://localhost:4000
```

#### Backend: переменные окружения процесса

- **`PORT`** — порт бэкенда (по умолчанию `4000`)
- **`FRONTEND_ORIGIN`** — CORS origin (по умолчанию `*`)
- **`DB_PATH`** — путь к SQLite файлу (по умолчанию `backend/data/gantt-bb.sqlite`)

Пример:

```bash
PORT=4000
FRONTEND_ORIGIN=http://localhost:3000
DB_PATH=./data/gantt-bb.sqlite
```

---

## 7) Команды разработки

### Запуск фронта

```bash
npm run dev
```

### Запуск бэка

```bash
npm run backend:dev
```

### Запуск “вместе”

```bash
npm run dev:all
```

---

## 8) Важные примечания

### 7.1 Про “No backend” (устаревшее)

Ранее MVP действительно мог работать чисто во фронте “в памяти”. Сейчас в репозитории присутствует рабочий `backend/` и SQLite persistence.

### 7.2 Debug/telemetry вызовы

В коде встречаются отладочные `fetch(...)` на локальный ingest (`127.0.0.1:7242/...`). Это **не часть продукта** и может мешать в окружениях, где такого сервиса нет.

Рекомендуемая политика:

- либо удалить эти вызовы,
- либо завести флаг (env) и включать их только в debug-режиме.

