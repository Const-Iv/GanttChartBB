# Project Architecture: Business Booster Gantt (актуально)

Актуализировано: **2026-02-20 12:11:45 MSK**  
Приоритет источника: **фактический код репозитория на момент актуализации**

Профессиональный инструмент планирования с диаграммой Ганта и CPM (Critical Path Method), брендированный под Business Booster.

## TL;DR

- **Frontend**: Next.js (App Router) + React + TypeScript + Tailwind.
- **Backend**: Node.js + Express (REST API).
- **DB**: SQLite (через `better-sqlite3`), файл по умолчанию `backend/data/gantt-bb.sqlite`.
- **Persistence**: фронт держит state в памяти (React state), автосейв идет **инкрементально** через `PATCH /api/state`, а полный снапшот сохраняется через `PUT /api/state` в SQLite.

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
│   │   ├── page.tsx                      # основная страница (UI + логика проекта)
│   │   ├── _components/
│   │   │   └── ProjectsList.tsx          # экран списка проектов
│   │   └── api/
│   │       └── past-period/route.ts      # fallback API для загрузки Dataset без backend
│   └── lib/
│       ├── api.ts                        # клиент API + (де)сериализация снапшотов
│       ├── types.ts                      # доменные типы (Task/Group/ProjectSnapshot и т.д.)
│       ├── initialState.ts               # сид/дефолтные данные
│       └── ...tests
├── backend/
│   ├── src/
│   │   ├── index.js                      # Express app
│   │   ├── db.js                         # SQLite schema + load/save state
│   │   └── routes/
│   │       ├── state.js                  # /api/state
│   │       ├── snapshots.js              # /api/saves
│   │       ├── scenarios.js              # /api/scenarios
│   │       ├── plans.js                  # /api/plans
│   │       ├── pastPeriod.js             # /api/past-period
│   │       └── projects.js               # /api/projects
│   └── data/
│       └── gantt-bb.sqlite               # SQLite файл (по умолчанию)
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
- `PUT /api/scenarios/:id/schedule` — обновление расчетного расписания сценария
- `DELETE /api/scenarios/:id` — удаление сценария
- `POST /api/scenarios/:id/clone` — клонирование сценария
- `GET /api/plans` — список plan baseline
- `POST /api/plans` — создание plan baseline
- `GET /api/plans/:id` — загрузка plan baseline
- `DELETE /api/plans/:id` — удаление plan baseline
- `GET /api/past-period` — выдача фиксированного dataset прошлых периодов
- `GET /api/projects` — список проектов
- `PATCH /api/projects/:id` — архивирование/разархивирование проекта
- `DELETE /api/projects/:id` — удаление проекта и связанных данных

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
- Клиент API: `src/lib/api.ts` (`listScenarios`, `getScenario`, `createScenario`, `updateScenario`, `updateScenarioSchedule`, `deleteScenario`, `cloneScenario`).

### 5.2 Backend

- Роутер: `backend/src/routes/scenarios.js`
- Эндпоинты (с `projectId` в query):
  - `GET /api/scenarios?projectId=...`
  - `GET /api/scenarios/:id?projectId=...`
  - `POST /api/scenarios?projectId=...`
  - `PUT /api/scenarios/:id?projectId=...`
  - `PUT /api/scenarios/:id/schedule?projectId=...`
  - `DELETE /api/scenarios/:id?projectId=...`
  - `POST /api/scenarios/:id/clone?projectId=...`

Примечание по деплою под `/gant`: доступны эквиваленты `/gant/api/scenarios/*` (см. `backend/src/index.js`).

---

## 6) Переменные окружения (env) — нужно ли настраивать?

### 5.1 Для запуска “как есть” (локально)

**Нет, обязательных env нет.** Всё поднимается на дефолтах:

- Frontend в `development` по умолчанию ходит на `http://localhost:4000`
- Frontend в `production/build` использует `NEXT_PUBLIC_API_URL`, а если он не задан — fallback на `NEXT_PUBLIC_BASE_PATH`
- Backend по умолчанию слушает `http://localhost:4000`
- SQLite использует `backend/data/gantt-bb.sqlite`

### 5.2 Рекомендуемые env (по ситуации)

#### Frontend: `.env.local` в корне репо

- **`NEXT_PUBLIC_API_URL`** — явный URL API (в первую очередь для `production/build`)
- **`NEXT_PUBLIC_BASE_PATH`** — basePath деплоя (например, `/gant`), используется как fallback API-базы, если `NEXT_PUBLIC_API_URL` не задан

Пример:

```bash
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_BASE_PATH=/gant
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

На текущей ревизии репозитория (проверка `src/` и `backend/src/`) вызовы на локальный ingest `127.0.0.1:7242` не обнаружены.

Политика на будущее:

- не добавлять telemetry/debug вызовы в продуктовый runtime без явного флага окружения;
- если такие вызовы нужны для отладки, держать их строго за env-флагом и выключенными по умолчанию.

---

## 9) Журнал актуализации

- `#1` Добавлена шапка актуализации и приоритет источника. Внесено: `2026-02-20 12:12:23 MSK`.
- `#2` Расширен перечень backend API (`plans`, `past-period`, `projects`, `scenarios/:id/schedule`). Внесено: `2026-02-20 12:13:39 MSK`.
- `#3` Добавлен `PUT /api/scenarios/:id/schedule?projectId=...` в модуль сценариев. Внесено: `2026-02-20 12:14:17 MSK`.
- `#4` Уточнен persistence в TL;DR (`PATCH /api/state` + `PUT /api/state`). Внесено: `2026-02-20 12:15:05 MSK`.
- `#5` Обновлена структура репозитория (ProjectsList, Next API fallback, backend routes). Внесено: `2026-02-20 12:15:48 MSK`.
- `#6` Добавлен `updateScenarioSchedule` в frontend API сценариев. Внесено: `2026-02-20 12:16:26 MSK`.
- `#7` Обновлен раздел env и поведение `NEXT_PUBLIC_API_URL`/`NEXT_PUBLIC_BASE_PATH`. Внесено: `2026-02-20 12:17:36 MSK`.
- `#8` Актуализировано примечание по debug/telemetry `127.0.0.1:7242`. Внесено: `2026-02-20 12:18:30 MSK`.
