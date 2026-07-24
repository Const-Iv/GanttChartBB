# SSOT: доказательная база до/после

## Проверяемый срез

- Исходный commit: `3c36cd127608661998748897041e9d15f231d9e1`.
- Fixture: `/Volumes/Mac Gvozdi/Yandex.Disk.localized/1. Загрузки/промежуточный_MBA_RUS_2026.07.22_163039_2026.07.22_17.21.json`.
- Размер fixture: `42 308 563` байта.
- SHA-256 fixture: `44e2be405c58d996d387600e2a420afc89356dc65922b612a8e034f916805d06`.
- Изолированный QA-проект: `codex-qa-ssot-mba-rus-20260723`.
- SHA-256 неизменяемого DB-снимка: `34d9ba7ecbba22c4eb17cdca4799a36f325b65ff76852185c11d4a16cb3ed03b`.
- Business-state hash после restore: `c1c41e0554fbf1bd9a8d745181641bee95b47610bac63341964126671a321e62` — совпадает с fixture без служебного имени QA-проекта.
- Состав: 2 982 задачи, 36 групп, 17 ресурсов, 5 ролей, 2 661 назначение, 70 отчётных периодов, 5 weekly-записей, 6 сценариев, 5 plan-baseline.
- Проектная отчётная зона: `Indian/Antananarivo` (`UTC+03:00`).
- Browser baseline (исторический, процесс остановлен): Playwright, viewport `1600 × 1000`, zoom `100%`, frontend `http://127.0.0.1:3610/gant/p/codex-qa-ssot-mba-rus-20260723`.
- Console baseline: 0 ошибок, 0 предупреждений на всех зафиксированных экранах.
- Browser after этапов 1–8 (исторический, процесс остановлен): Playwright через системный Chrome, viewport `1600 × 1000`, frontend `http://127.0.0.1:3610`, backend `http://127.0.0.1:4610`, console/page errors `0`.
- Перед серией `after` рабочая QA-БД восстановлена из неизменяемого снимка с SHA-256 `34d9ba7ecbba22c4eb17cdca4799a36f325b65ff76852185c11d4a16cb3ed03b`.
- После browser oracle: `business_revision=0`, `view_revision=8`; переходы по вкладкам меняли только view state, повторный direct open revisions не изменил.

## Пары экранов

| Контур | До | После | Проверяемое расхождение |
|---|---|---|---|
| Главный Gantt | `01-gantt-main-before.png` | `02-gantt-main-after.png` | Явная природа готовности, времени и критического пути; раскрываемая строка источника. |
| Timeline | `03-timeline-main-before.png` | `04-timeline-main-after.png` | Та же семантика готовности и критического пути, что в Gantt. |
| Budget | `05-budget-main-before.png` | `06-budget-main-after.png` | Защищённые суммы часов и денег неизменны; показаны источник и дата среза. |
| Analytics / ключевые метрики | `07-analytics-key-metrics-before.png` | `08-analytics-key-metrics-after.png` | Колонки разделяют план, факт и прогноз; нет обезличенного «Прогресс». |
| Weekly | `09-weekly-main-before.png` | `10-weekly-main-after.png` | Этап 9 разблокирован; ActualWorkLedger, Restated/As reported и два scope видны. `10` снят на свежем owner snapshot, поэтому не является pixel-parity diff к историческому `09`. |
| Загрузка ресурсов | `11-resource-load-before.png` | `12-resource-load-after.png` | Разделены мощность, план и факт; легенда не меняет контрольные суммы. |
| Планирование | `13-planning-main-before.png` | `14-planning-main-after.png` | Явно видны baseline, период и статус источника. |
| Сценарии | `15-scenarios-main-before.png` | `16-scenarios-main-after.png` | Forecast отделён от actual; природа чисел видна до сравнения. |
| Deep link Analytics | `17-analytics-deeplink-before.png` | `18-analytics-deeplink-after.png` | `?tab=analytics` открывает Analytics, не оставляет предыдущий экран Scenario. |
| Budget canonical owner decision | — | `19-budget-canonical-owner-snapshot.png` | Свежий owner snapshot подтверждает активный локальный Canonical Budget v2, cutover и соседние Restated/As reported. |

## Контрольные значения до изменений

- Header: готовность `42,4%`, время `62,3%`, отклонение `−20,0 п.п.`.
- Gantt, курс 1.3: `78,0%`; Timeline, тот же курс: `10%` — подтверждённый конфликт семантики.
- Критический путь: `1 523 из 2 733` задач (`56%`), длительность проекта `147 дней`.
- Budget hours: план всего `2349:48`, план на дату `1468:48`, факт `1328:16`, отклонение `−140:32`.
- Budget cost: план всего `$21 415,2`, план на дату `$13 414,1`, начислено `$12 707,6`, отклонение `−$706,5`.
- Payments: к оплате `$12 707,9`, оплачено `$8 270,0`, остаток `$4 437,9`.
- Weekly: готовность `42,35%`, время `61,38%`, неделя `104:47 / 76:53`, факт всего `1328:22`.

Для этапов 1–8 `after` снят в том же viewport и на том же историческом QA-проекте. Weekly разблокирован позже и проверен на новом owner snapshot; это явно отмеченная функциональная проверка, не pixel diff. Любое необъяснённое изменение Budget hours/cost или payment totals блокирует приёмку.

## Контрольные значения после локальной реализации

- Header: готовность `42,35%`, время `62,33%`, отклонение `−19,98 п.п.`; округление изменено только на общий форматтер.
- Gantt и Timeline, курс 1.3: `78%` на обоих экранах; прежний конфликт `78% / 10%` устранён на общем readiness selector.
- Критический путь: `1 523 из 2 733` задач (`56%`), `147 дней`; raw totals не изменились.
- Budget hours: `2349:48 / 1468:48 / 1328:16 / −140:32` — точное совпадение с серией `before`.
- Budget cost: `$21,415.2 / $13,414.1 / $12,707.6 / −$706.5` — точное совпадение с серией `before`.
- Payments: `$12,707.9 / $8,270.0 / $4,437.9` — точное совпадение с серией `before`.
- Canonical Budget shadow v2 на историческом fixture: начислено `$12,707.63`, `undated=0.00 ч`, `unbudgeted=0.00 ч`; на тот момент compatibility formula оставалась активной до свежего owner snapshot.
- Analytics Key Metrics: выбранный baseline `AUTO_PLAN::week::reporting-week-2026-06-24...`; scope — все `2 504` leaf-задачи этого baseline, completeness `partial`, включено `2 346/2 504`; фильтры других вкладок scope не меняют.
- Weekly на историческом fixture сохранял старые значения `42,35% / 61,38% / 104:47 / 76:53 / 1328:22`; этот снимок относится к состоянию до разблокировки этапа 9.

## Актуальный owner snapshot после решений 2026-07-24

- Источник: `промежуточный_MBA_RUS_2026.07.23_191722_2026.07.23_22.48.json`, `6 604 924` байта, SHA-256 `06b520833de7cd85e6b81a5f7d6a1b8712d95824f04a9ad0d2a43e9ea1351b65`.
- Task preview во время oracle: frontend `http://localhost:3204/gant`, backend `http://localhost:4204/api/health`; оба HTTP `200`. Временный QA-проект удаляется после проверки, поэтому project deep link не является постоянной ссылкой.
- Weekly: `Restated 1346:33:06`, `As reported 1346:38`, неделя `план 106:28 / факт 96:04`; ActualWorkLedger v1 активен с `2026-07-22`.
- Budget: `Restated 1346:33 ч / $12,905.0 / $4,635.0`; `As reported 1346:44 ч / $12,905.4 / $4,635.4`; Canonical Budget v2 активен с `22.07.26`.
- Restore read-back: отсутствующие baseline/scenario IDs очищены; runtime requests к `projects/state/plans` — только `200`, console errors `0`.

## Browser oracle

- прямой URL `?tab=analytics` открывает Analytics и после reload остаётся на Analytics;
- Gantt → Timeline показывает одну и ту же готовность курса 1.3 (`78%`);
- Budget открывается с точными control totals с первого раза;
- provenance-панель открывается на Gantt, Timeline, Budget, Planning, Analytics и Scenarios, показывает baseline, range, completeness, revisions, `asOf`, timezone, formula и facts;
- Gantt heatmap явно помечен как legacy compatibility reader, boundary-based `load.hybrid/v2` остаётся shadow;
- Planning не применяет preview до явного действия; Scenarios показывает `ForecastLedger v1` и scope;
- save acknowledgment дошёл до `Сохранено · r0`; business revision не сдвинулся;
- console errors `0`, page errors `0`.

Статус визуального gate: `PASS` для этапов 1–9. Production visual/read-back gate выполняется отдельно при deploy.
