Название задачи: Реализовать понятные карточки вариантов расчёта и честный статус оптимизации
Тип задачи: behavior-change
Уровень плана: task
Связанный продуктовый план: `plans/2026-08-25-1812-planning-optimization-card-clarity.md`
Утверждённый scope: точный implementation prompt владельца от 2026-08-26 и browser-comment о пояснениях четырёх счётчиков от 2026-08-26
Дата создания: 2026-08-26 14:03

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Готовность: `implemented-uncommitted`

## Коротко

- На первом экране должны остаться три уникальные карточки текущего run: текущий план, WIP 13–15 как лучший по балансу и самый быстрый, WIP 1 как самый дешёвый.
- Каждая карточка показывает человеческий итог, финиш проекта с дельтой, полную плановую стоимость проекта с дельтой и честный статус готовности. Технические данные раскрываются по кнопке `Подробности`.
- Статус расчёта показывает точную причину паузы и четыре счётчика. Возле каждого счётчика есть доступная кнопка `?` с коротким пояснением простым языком.

## Связь с charter проекта

- Поддерживает основной JTBD GanttBB: руководитель проекта до применения сценария видит реалистичные сроки, стоимость, ограничения и безопасный результат расчёта.
- Сохраняет продуктовый инвариант: UI показывает те же сроки и стоимость, которые получены каноническим расчётом; partial/stale результат не выдаётся за применимый план.
- Остаётся в границах GanttBB: меняется представление и выбор уже рассчитанных вариантов; ERP-бюджетирование, новые рычаги оптимизатора и автоматическое изменение проекта не добавляются.

## Цель

- Дать PM возможность за несколько секунд понять, что именно рассчитано, сравнить небольшое число реально отличающихся вариантов и увидеть корректную рекомендацию выбранного режима.
- Устранить три класса ошибок: смешение денежных scope, дублирование карточек и выбор доминируемого варианта как рекомендованного.
- Объяснить ход расчёта без перегрузки первого экрана техническими терминами.

## Контекст

### Как работает сейчас

- `PlanningOptimizationWorkspace` выводит все переданные карточки в сетке по три колонки и показывает на лице `Срок`, неоднозначный `Бюджет`, `Финиш`, число изменений, риски и расчётный вклад.
- `PeriodPlanningPreviewDialog` создаёт baseline с `durationDays = calculationLineCount` и `totalBudget = baselinePlannedCost ?? 0`. Поэтому число задач выглядит как дни, а отсутствие сравнения — как реальная стоимость `$0`.
- Для кандидатов `evaluation.metrics.totalBudget` отражает стоимость рассчитанного остатка, но UI подписывает её общим словом `Бюджет`.
- Начальное состояние UI жёстко выбирает `period-current-policy`. Period adapter использует тот же fallback, хотя protocol уже возвращает `selectedByMode`.
- Формула `balanceScore` в period adapter содержит `totalBudget / totalBudget`; при любом положительном бюджете денежная часть всегда равна `1` и не различает кандидатов.
- Статус `paused_progress` всегда подписан `Расчёт остановился после улучшения`, хотя receipt содержит `capWasPauseReason`, `stopCode` и точные счётчики.
- Текущие две progress-полосы собирают несколько терминов в одну строку без объяснения их смысла.

### Подтверждённые данные текущего run

| Данные | Значение | Источник |
| --- | --- | --- |
| Run | `planning-7ee9ba38c4e2cd9d474cf3e4` | свежий checkpoint в изолированной копии БД; project revision `10` |
| Состояние | `paused_progress`, `partial_valid`, `partial` | receipt/checkpoint |
| Причина паузы | `capWasPauseReason=true` | receipt/checkpoint |
| Проверено вариантов | `8` | `runCounters.uniqueCandidates` |
| Попытки перестроения | `8` | `runCounters.totalRepairAttempts` |
| Проходы уплотнения | `8` | `runCounters.totalCompactionPasses` |
| Продолжения расчёта | `0` | `runCounters.continuationCount` |
| Текущий план | финиш `09.10.2026`, плановая стоимость проекта `$20 670,72` | свежий изолированный full-project dry-run |
| Лучший по балансу и сроку | WIP 13–15, финиш `25.09.2026`, `$20 538,76`, дельта `−$131,96` | свежий изолированный frontier / dry-run |
| Самый дешёвый | WIP 1, финиш `02.10.2026`, `$20 528,76`, дельта `−$141,96` | свежий изолированный dry-run |
| Стоимость пересчитанного остатка WIP 13–15 | `$3 198,60` | candidate evaluation |
| Объём пересчёта | `477` незавершённых задач | period slice |

Числа выше — fixture для регрессии свежего изолированного run, а не допустимые hardcode-значения в application code. Рабочая `backend/data/gantt-bb.sqlite` не изменялась.

### Проблема

- PM не может понять, к чему относится стоимость, и воспринимает `$0` как реальный бюджет текущего плана.
- Девять больших карточек невозможно осмысленно сравнить на первом экране; одинаковые результаты WIP 13, 14 и 15 выглядят как разные решения.
- Рекомендация может проигрывать другому кандидату по сроку при той же цене из-за жёсткого начального выбора и дефектной нормализации score.
- Термины `вариант`, `перестроение`, `уплотнение` и `продолжение` не объяснены, поэтому четыре точных числа сами по себе не дают понимания хода расчёта.

### Где и кем используется результат

- Роль: руководитель проекта или операционный менеджер.
- Ситуация: просмотр partial или complete run планирования периода до применения изменений к проекту.
- Поверхность: полноэкранный `PlanningOptimizationWorkspace`, открытый из period planning preview.

## Job Story

Когда расчёт периода нашёл много близких вариантов и остановился на контрольной точке, PM хочет сразу увидеть несколько реально отличающихся результатов, понятную стоимость всего проекта, корректную рекомендацию и причину паузы, чтобы выбрать вариант для изучения и не принять предварительный расчёт за готовый план.

## Сценарий использования

### Основной slice

1. PM открывает сохранённый partial run в режиме `Баланс`.
2. Статус сообщает: `Пауза: достигнут лимит текущего блока`, показывает причину и четыре точных счётчика.
3. PM при необходимости наводит указатель, переводит клавиатурный фокус или нажимает на `?` возле любого счётчика и получает короткое пояснение термина.
4. Первый экран показывает текущий план и максимум три кандидатские роли: рекомендацию режима, самый быстрый и самый дешёвый результат. Совпадающие роли и одинаковые результаты объединены.
5. PM сравнивает финиш и полную плановую стоимость проекта относительно текущего плана.
6. PM раскрывает `Подробности`, если нужны стоимость пересчитанного остатка, лимит периода, WIP, длительность расчёта, риски и технический вклад.
7. PM может открыть `Показать все 8 вариантов`, но partial run по-прежнему нельзя применить.

### Граничные и ошибочные варианты

| Ситуация | Ожидаемое поведение |
| --- | --- |
| Полная стоимость проекта или дельта не рассчитана | `Нет данных сравнения`; никакого `$0`, `0 валюта проекта` или вычисления из другого scope |
| Несколько WIP дают одинаковые пользовательские метрики и статус | Одна карточка с объединёнными WIP и объединёнными ролями; исходные candidate id доступны в деталях |
| Рекомендация одновременно самая быстрая или самая дешёвая | Роли объединены в заголовке одной карточки |
| Текущий план совпал с кандидатом по цифрам | Baseline остаётся отдельной карточкой-основой сравнения и не поглощается кандидатом |
| Нет валидного кандидата для режима | Рекомендация не назначается; показывается `Нет проверенного варианта для этого режима` |
| Run partial или stale | Статус видим, применение заблокировано существующим safety contract |
| `paused_progress` и `capWasPauseReason=true` | Причина паузы — лимит текущего блока; число лимита показывается только при наличии contract-поля |
| `paused_progress`, но cap не был причиной | Не использовать текст про лимит; отобразить подтверждённую причину из `stopCode`/diagnostics или нейтральное `Расчёт можно продолжить` |
| Старый receipt не содержит нового optional-поля лимита блока | UI работает без падения и показывает общий текст без выдуманного числа |
| Tooltip открыт и пользователь нажал `Escape` | Закрывается только tooltip; весь workspace остаётся открыт |
| Узкий экран `390px`, touch или zoom 200% | Карточки и popup переносятся, page-level horizontal overflow отсутствует |

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| `.memory-bank/product-charter.md` | безопасное сравнение сценариев до применения | подтверждено |
| `plans/2026-08-25-1812-planning-optimization-card-clarity.md` | продуктовая цель, Job Stories, AC и TRIZ-pass | подтверждено |
| Точный implementation prompt владельца 2026-08-26 | решения 1–6, границы и DoD | утверждено |
| Browser-comment владельца 2026-08-26 | `?` и простые пояснения четырёх счётчиков | утверждено |
| `src/lib/planning-optimization/types.ts` | receipt, counters, metrics, execution/validity contract | подтверждено source-readback |
| `src/lib/planning-optimization/protocol.ts` | агрегация counters и `selectedByMode` | подтверждено source-readback |
| `src/lib/planning-optimization/frontier.ts` | dominance и mode-selector | подтверждено source-readback |
| `src/lib/period-planning/calculatePeriodPlanScenarioSchedule.ts` | period metrics, score bug и hardcoded fallback | подтверждено source-readback |
| `src/lib/period-planning/calculatePeriodPlanPreview.ts` | dry-run, full-project cost и apply safety | подтверждено source-readback |
| `src/app/_components/PeriodPlanningPreviewDialog.tsx` | current card model и hardcoded UI selection | подтверждено source-readback |
| `src/app/_components/PlanningOptimizationWorkspace.tsx` | status, progress, cards and actions | подтверждено source-readback |
| `/gant/design-review/planning-optimization-cards/` | утверждённый полноэкранный макет и карточка | подтверждено owner review |

## Допущения и неизвестные данные

- Утверждённый `Баланс` сохраняет равный вес срока и стоимости. Меняется ошибочная нормализация, а не продуктовый вес факторов.
- Стоимость всего проекта должна быть рассчитана одной канонической функцией для baseline и каждого candidate dry-run. `evaluation.metrics.totalBudget` нельзя молча переименовать в полную стоимость проекта, пока оно содержит стоимость остатка.
- В approved run полный project cost доступен для всех восьми кандидатов. Если актуальный source не позволяет получить его без нового финансового решения или изменения данных, это stop condition.
- Новый tooltip-комментарий утверждён владельцем напрямую. Его нужно отразить в существующем task-scoped design-review и общем generated prompt; отдельного повторного product approval не требуется, если визуал и тексты совпадают с этим планом.

## Ожидаемый результат

1. На первом экране отображается не более четырёх ролей и не более четырёх карточек; для текущего run — ровно три карточки.
2. Лицевая сторона карточки содержит только человеческий итог, финиш проекта, полную плановую стоимость проекта, дельты и статус готовности.
3. Вторичные данные доступны через `Подробности`, а полный список кандидатов — через отдельное действие.
4. Рекомендация строится единым mode-selector, исключает доминируемый вариант и при `Баланс` текущего run выбирает WIP 13–15.
5. Статус показывает фактическую причину паузы и четыре счётчика с понятными доступными подсказками.
6. Partial/stale/apply safety contract, SQLite и пользовательские данные не меняются.

## Критерии приёмки

- **AC-1. Человеческий итог.** Кандидатская карточка сообщает, что прошлое до freeze boundary не меняется и сколько незавершённых задач пересчитано. Baseline сообщает, что это текущий план без нового пересчёта.
- **AC-2. Главные метрики.** На лице есть `Финиш проекта` с календарной дельтой и `Плановая стоимость проекта` с денежной дельтой к baseline. Обе дельты получены из того же comparison scope, что и абсолютные значения.
- **AC-3. Нет ложного нуля.** `null`, `undefined`, non-finite или отсутствующее comparison отображается как `Нет данных сравнения`; formatters не превращают неизвестное в `0`.
- **AC-4. Денежные scope разделены.** Полная стоимость проекта видна на лице. `Стоимость пересчитанного остатка` и `Лимит выбранного периода` находятся в `Подробности` и не подписаны общим словом `Бюджет`.
- **AC-5. Нет лишнего пояснения недели.** На карточках и в общем пояснении отсутствуют отдельные фразы `после выбранной недели работы продолжаются` и их смысловые дубли. Финиш проекта показан один раз основной метрикой.
- **AC-6. Видимый набор.** Сначала идёт baseline, затем recommendation выбранного режима, fastest и cheapest. Совпадающие роли объединяются; одинаковые пользовательские результаты дедуплицируются. Текущий run показывает три карточки: baseline, WIP 13–15 и WIP 1.
- **AC-7. Полный список.** `Показать все N вариантов` раскрывает все проверенные candidate evaluations без потери исходных candidate id и не меняет выбранный schedule автоматически.
- **AC-8. Корректная рекомендация.** Источник выбора — `selectedByMode`/общий mode-selector, а не `period-current-policy` fallback или отдельная сортировка в UI. Доминируемый вариант не получает роль recommendation.
- **AC-9. Balance score.** Денежная часть score нормализуется относительно стабильного baseline того же scope, а не относительно самого candidate. Нулевая/неизвестная база обрабатывается явно и покрыта тестом; `NaN`/`Infinity` не участвуют в выборе.
- **AC-10. Текущий победитель.** Для regression fixture режима `Баланс` WIP 13–15 объединены и выбраны как recommendation + fastest; `period-current-policy` остаётся только в полном списке.
- **AC-11. Причина паузы.** Для `paused_progress + capWasPauseReason=true` заголовок равен `Пауза: достигнут лимит текущего блока`; detail сообщает, сколько вариантов проверено, что результат сохранён и расчёт можно продолжить с этой точки.
- **AC-12. Четыре счётчика.** На виду расположены `Проверено вариантов`, `Попытки перестроения`, `Проходы уплотнения`, `Продолжения расчёта`; значения берутся только из `runCounters`.
- **AC-13. Подсказки.** Возле каждого счётчика есть отдельная кнопка `?` с текстом из спецификации ниже. Подсказка открывается hover, keyboard focus и click/tap; закрывается blur/outside click и `Escape`.
- **AC-14. Доступность подсказок.** Trigger — нативный `button` с доступным именем, popup имеет `role="tooltip"`, связь через `aria-describedby`, видимый `focus-visible`, target не меньше `24×24px` и стремится к `40×40px` без пересечения соседних targets. `title` не используется как единственный источник текста.
- **AC-15. Карточка без вложенных кнопок.** Select-card и `Подробности` — отдельные нативные controls; интерактивный элемент не вложен в другой интерактивный элемент. Выбор объявляется через `aria-pressed` или эквивалентный нативный state.
- **AC-16. Safety.** Для partial/stale/invalid run кнопка применения остаётся заблокированной существующим contract; просмотр, tooltip, mode switch и раскрытие списка не применяют данные к проекту.
- **AC-17. Responsive.** На desktop и `390px` нет page-level horizontal overflow; popup остаётся в viewport, текст не обрезается, Tab-order соответствует DOM, 200% zoom сохраняет доступ к данным.
- **AC-18. Runtime quality.** В проверенном flow отсутствуют console errors, unhandled exceptions и failed network requests, относящиеся к изменению.

## Метрика успеха

| Метрика | Baseline | Target |
| --- | --- | --- |
| Карточки текущего run на первом экране | 9 | 3 |
| Максимум ролей на первом экране | не ограничен | 4 |
| Денежные значения без явного scope | минимум 2 (`$0`, `$3 199`) | 0 |
| Доминируемая рекомендация в fixture | `period-current-policy` | 0 случаев; WIP 13–15 выбран |
| Счётчики без доступного объяснения | 4 | 0 |
| Повторяющиеся пояснения про продолжение после недели | общий текст + карточки | 0 |
| Горизонтальный overflow desktop/390 | проверить до изменения | 0 px после изменения |

## Спецификация интерфейса

### 1. Полноэкранный preview

Порядок блоков сверху вниз:

1. Шапка: `Назад`, название расчёта, короткий safety-текст `Проект пока не меняется`, режимы `По сроку`, `По стоимости`, `Баланс`.
2. Статус расчёта: причина паузы, detail, reason badge при наличии подтверждённого лимита, четыре счётчика, одна progress-линия.
3. Короткий контекст: выбранная дата начала пересчёта и число задач. Без фразы о том, что проект не обязан закончиться внутри выбранной недели.
4. Заголовок `Текущий план и лучшие уникальные варианты`, пояснение лимита карточек и действие `Показать все N вариантов`.
5. До четырёх карточек ролей.
6. Нижний safety-footer: preliminary/partial status и недоступное применение.

### 2. Карточка на первом экране

Порядок данных:

1. Role label: `Текущий план`, `Лучший по балансу`, `Самый быстрый`, `Самый дешёвый`; совпавшие роли соединяются через `·`.
2. Название варианта: например, `План с WIP 13–15`.
3. Одна человеческая фраза:
   - baseline: `Будущая часть проекта без нового пересчёта. Используется как основа для всех сравнений.`
   - candidate: `Прошлое до 26.08 не меняется. Пересчитаны 477 незавершённых задач.`
4. KPI `Финиш проекта`: абсолютная дата и `на N дней раньше/позже` либо `без изменений`.
5. KPI `Плановая стоимость проекта`: абсолютная сумма и `на $N меньше/больше` либо `без изменений`.
6. Footer status: `Основа сравнения`, `Предварительный результат`, `Готов к применению` или `Результат устарел` по receipt/validity/completeness.
7. Отдельная кнопка `Подробности`.

На лице не показывать: стоимость остатка, лимит периода, WIP-список, число расчётных дней, hard blockers, risk list, contribution, технические ids.

### 3. Содержимое `Подробности`

- `Стоимость пересчитанного остатка`.
- `Лимит выбранного периода`.
- `Расчётная длительность`.
- `Жёсткие ошибки`.
- WIP и объединённые candidate ids.
- Использованный объём изменений.
- Риски, diagnostics и расчётный вклад, если они доступны.
- Для отсутствующей метрики — `Нет данных`, без числового fallback.

### 4. Тексты подсказок к счётчикам

| Label | Accessible name кнопки `?` | Текст popup |
| --- | --- | --- |
| `Проверено вариантов` | `Что означает «Проверено вариантов»` | `Сколько разных настроек плана система уже рассчитала и сравнила.` |
| `Попытки перестроения` | `Что означает «Попытки перестроения»` | `Сколько раз система заново распределяла задачи, чтобы убрать найденные конфликты.` |
| `Проходы уплотнения` | `Что означает «Проходы уплотнения»` | `Сколько раз система сдвигала работы ближе друг к другу, чтобы сократить пустые промежутки.` |
| `Продолжения расчёта` | `Что означает «Продолжения расчёта»` | `Сколько раз расчёт запускали дальше с того места, где он остановился.` |

Требования к popup:

- Использовать один reusable-компонент, а не четыре независимые реализации.
- Видимый знак — `?` в круге справа от label; иконка декоративная, accessible name задаётся кнопке.
- Hover и focus открывают popup. Click/tap переключает закреплённое состояние для touch.
- `Escape` сначала закрывает popup и не закрывает workspace; обработчик должен остановить дальнейшую обработку этого Escape.
- Popup не содержит обязательных действий и не забирает focus у trigger.
- `max-width: min(18rem, calc(100vw - 2rem))`; placement учитывает края viewport и не создаёт горизонтальный scroll.
- Одновременно открыт максимум один popup.
- В automated/browser oracle проверить accessible name, `role=tooltip`, `aria-describedby` и видимый focus ring.

## Спецификация данных и расчёта

### 1. Presentation model карточки

Не использовать неоднозначный `totalBudget` как единственное денежное поле UI. Presentation model должен различать:

```ts
type PlanningOptimizationCardMoney = {
  projectPlannedCost: number | null;
  projectPlannedCostDelta: number | null;
  remainingScopeCost: number | null;
  periodBudgetLimit: number | null;
};
```

Карточке также нужны:

```ts
type PlanningOptimizationCardRole = "current" | "recommended" | "fastest" | "cheapest";

type PlanningOptimizationCardViewModel = {
  id: string;
  sourceCandidateIds: string[];
  roles: PlanningOptimizationCardRole[];
  label: string;
  summary: string;
  finishDate: string | null;
  finishDeltaDays: number | null;
  money: PlanningOptimizationCardMoney;
  status: "baseline" | "partial" | "ready" | "stale" | "invalid";
  details: {
    durationDays: number | null;
    hardErrorCount: number | null;
    wipValues: number[];
    changeCount: number | null;
  };
};
```

Названия типов могут следовать текущим conventions, но nullability, scope и semantics менять нельзя.

### 2. Каноническая полная стоимость проекта

- Reuse/refactor `buildProjectPlanCost` и `buildProjectBudgetDecisionSummary` из `calculatePeriodPlanPreview.ts`; не создавать вторую финансовую формулу в React.
- Baseline и каждый candidate dry-run считаются одинаковой функцией на полном project range.
- Для каждого evaluation выполнить read-only `applyPeriodPlanScheduleToSnapshot`; при успешном dry-run построить full-project cost и delta. Не применять snapshot и не сохранять его.
- Результаты сравнения добавить в serializable preview presentation data как optional/backward-compatible поле. Старые drafts/receipts без поля должны открываться с `Нет данных сравнения`.
- Округление денежных значений и delta — до двух знаков одной общей функцией.
- `evaluation.metrics.totalBudget` до явного contract migration трактовать как optimization/remaining-scope cost и показывать только в `Подробности` под точным label.

### 3. Balance и recommendation

- Единственный источник mode-selection — `selectPlanningFrontierByMode` или общий helper, вызываемый protocol и UI adapter.
- Recommendation выбирается среди валидных non-baseline frontier candidates. Baseline — основа сравнения, а не кандидатская рекомендация.
- Перед назначением роли recommendation выполняется dominance guard по сопоставимым duration/finish/cost metrics.
- Для period score использовать одну cost coordinate одинакового scope для baseline и candidates.
- Исправить self-normalization:

```text
durationRatio = candidateDuration / baselineDuration
costRatio = candidateComparableCost / baselineComparableCost
balanceScore = durationRatio + costRatio
```

- Оба denominator должны быть finite и положительными. Случай `0/0` получает нейтральное отношение `1`; случай `baseline=0, candidate>0` или неизвестная cost coordinate не должен давать `NaN/Infinity` или ложного winner — candidate не участвует в balance recommendation до появления сопоставимых данных.
- Не вводить новые веса срока/стоимости. Если актуальный код требует продуктового выбора весов, остановиться.
- Удалить UI-сортировку, дублирующую mode-selector, и hardcoded начальный `period-current-policy`. Инициализировать/синхронизировать selection из `selectedByMode[mode]`; ручной выбор пользователя сохранять до смены mode или нового receipt.

### 4. Дедупликация и роли

Роли вычисляются в таком порядке:

1. `current`: baseline, всегда первый и всегда отдельный.
2. `recommended`: `selectedByMode[mode]` среди валидных non-baseline frontier candidates.
3. `fastest`: минимальный `finishDate`, затем `durationDays`, затем project cost, затем candidate id.
4. `cheapest`: минимальный full-project planned cost, затем `finishDate`, затем candidate id.

Правило объединения кандидатов:

- user-visible signature: `finishDate + projectPlannedCost(0.01) + status + hardErrorCount`;
- baseline не объединяется с candidates;
- у одинаковых candidates объединяются `sourceCandidateIds`, WIP и роли;
- порядок WIP числовой, без дублей; `13,14,15` отображается как `13–15` только для непрерывного диапазона;
- first screen получает уникальные карточки ролей, а не первые N элементов массива;
- full list получает все evaluations и не теряет candidate-specific details.

### 5. Статус и счётчики

- Status mapping — чистая тестируемая функция.
- `paused_progress + capWasPauseReason=true` → `Пауза: достигнут лимит текущего блока`.
- Detail для cap-pause: `Проверено N вариантов. Результат сохранён; следующий блок можно запустить с этой точки.`
- Если нужен badge `Причина паузы: лимит N вариантов`, добавить в receipt/runCounters optional backward-compatible `candidateBlockLimit`, заполненный из `policy.candidateBlocksPerRun`. Не подменять его `displayLimit`: это разные понятия.
- Значения четырёх счётчиков берутся напрямую из `runCounters`; no DOM-derived or completedBlocks fallback при наличии receipt.
- Существующие complete, stale, stalled, repeated-state и interrupted ветки сохранить и покрыть регрессией.

## Ограничения

- Не применять текущий partial run и не менять production/shared application data.
- Не менять SQLite schema и не выполнять миграции.
- Не добавлять backend/API изменение, если точные данные можно получить в period preview worker. Если shared contract всё же меняется, сохранить parity `/api/*` и `/gant/api/*` и backward compatibility старых receipts.
- Не менять WIP candidate space, repair/compaction algorithms, policy quotas, ставки и формулы фактической стоимости.
- Не скрывать исходные восемь результатов; менять только первый экран и disclosure.
- Не заменять existing dense GanttBB work-tool style декоративным SaaS-layout.
- Не добавлять новую UI-библиотеку ради tooltip; использовать React, Tailwind и уже установленный icon set.
- Не редактировать и не откатывать несвязанные untracked design-review/product-plan файлы текущего worktree.

## Техническая часть

Эта часть agent-owned. Утверждённый prompt и browser-comment закрывают product approval gate. Повторное согласование требуется только при material drift.

### Definition of Done

- [x] Выполнены AC-1–AC-18.
- [x] Текущий run в `Баланс` показывает три карточки и выбирает WIP 13–15.
- [x] Полная стоимость baseline/candidates и delta доказаны contract-тестом одной канонической формулы.
- [x] Все неизвестные денежные значения остаются unknown, а не нулём.
- [x] Причина pause и четыре counters совпадают с receipt.
- [x] Все четыре tooltip доступны pointer, keyboard и touch.
- [x] Partial/stale/apply safety contract сохранён.
- [x] Targeted tests, `npm run qa:agent` и применимый `npm run task:qa:agent` прошли.
- [x] Browser oracle desktop/390/keyboard выполнен на task-scoped preview без console/runtime errors.
- [x] Итог сверен с продуктовым планом и точным approved scope; отклонения отсутствуют или предъявлены владельцу.

Область:
- `ui`, `core`; `api` только если без contract extension точность невозможна.

Вне scope:
- optimizer levers, persistence schema, deployment, production activation, автоматическое применение plan.

Класс дефекта / системный риск:
- Ambiguous metric scope + duplicated selection logic + misleading fallback + inaccessible technical vocabulary.

Инвариант:
- Одна метрика имеет один scope; один mode имеет один selector; один receipt является источником статуса; неизвестное не становится нулём.

Общий seam / точка системного исправления:
- `calculatePeriodPlanPreview` для comparable presentation metrics;
- `selectPlanningFrontierByMode` для recommendation;
- `PlanningOptimizationWorkspace` для reusable status/counter help/card presentation.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель → минимальное полезное изменение → targeted check → browser inspection → следующий blocker → повтор.
- [x] После каждого логического batch выполнена релевантная проверка.
- [x] Завершение только по Definition of Done или stop condition.

## Stop conditions

- [x] Актуальные source/runtime данные существенно расходятся с approved run или review.
- [ ] Для вычисления full-project cost требуется новая финансовая формула, миграция или изменение данных.
- [ ] Исправление `balanceScore` требует выбора новых весов срока и стоимости.
- [ ] Shared API/receipt change нельзя сделать backward-compatible.
- [ ] Есть несколько одинаково валидных продуктовых вариантов поведения вне утверждённого scope.
- [ ] Task-scoped preview не запускается после обычной recovery-попытки.
- [ ] Targeted QA выявляет baseline/infra blocker вне scope.
- [ ] Нужны destructive/data/prod/secret/main-worktree действия.

## Шаги реализации

### Batch 0. Проверить основание и обновить design-review

- [x] Прочитать `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/product-charter.md`, `.memory-bank/project-context.md`, `.memory-bank/ui-design-code.md`, `.memory-bank/qa-playbook.md`, `CODEX_MEMORY.md` и этот план.
- [x] Проверить `pwd`, текущую `codex/*` ветку, dirty diff и сохранить посторонние изменения.
- [x] Сверить source/runtime с таблицей подтверждённых данных.
- [x] Обновить существующий `/gant/design-review/planning-optimization-cards/`: показать `?` возле четырёх counters и реальное hover/focus/click поведение; записать browser-comment как утверждённое решение.
- [x] Не дублировать implementation-prompt header; использовать `src/lib/design-review/implementationPrompt.ts`.
- [x] Targeted check: design-review model/page tests + targeted ESLint.

### Batch 1. Канонические comparable metrics

- [x] Вынести/reuse pure full-project cost helper из `calculatePeriodPlanPreview.ts`.
- [x] Построить baseline и per-candidate comparison data через read-only dry-run всех checked evaluations.
- [x] Добавить nullable backward-compatible presentation fields в `PeriodPlanningPreview`/adapter model.
- [x] Удалить numeric fallback для неизвестных card values.
- [x] Targeted check: `calculatePeriodPlanPreview.test.ts` с baseline/candidate/delta, unknown и old-preview fixtures.

### Batch 2. Единый recommendation и dedupe

- [x] Исправить cost normalization balance score на стабильный comparable baseline.
- [x] Закрепить zero/unknown rules и dominance guard тестами.
- [x] Передавать `selectedByMode` до UI или вычислять через один импортированный helper; удалить hardcoded/default duplicate sort.
- [x] Реализовать pure builder видимых ролей, dedupe signature и merged WIP labels.
- [x] Targeted check: protocol/frontier/period adapter tests, включая WIP 13–15 fixture и mode switches.

### Batch 3. Компактная карточка

- [x] Расширить `PlanningOptimizationCard` до явного nullable view model.
- [x] Перестроить card markup по спецификации: summary → 2 KPI → status → details.
- [x] Разделить select-card и details controls без nested buttons.
- [x] Реализовать first-screen roles и `Показать все N вариантов`.
- [x] Удалить повторяющийся week-continuation copy.
- [x] Targeted check: Workspace/Dialog content and interaction tests.

### Batch 4. Статус, counters и help popup

- [x] Вынести чистый status mapper и exact copy для cap-pause.
- [x] При необходимости добавить optional `candidateBlockLimit` в receipt/runCounters и backward-compatible serialization.
- [x] Заменить неоднозначные progress details четырьмя labelled counters.
- [x] Реализовать один reusable `CounterHelp`/`MetricHelp` component по accessibility contract.
- [x] Убедиться, что `Escape` закрывает tooltip раньше workspace.
- [x] Targeted check: status matrix, counter values, pointer/focus/touch/Escape, accessible names and ARIA links.

### Batch 5. Полная проверка

- [x] Запустить все targeted tests.
- [x] Запустить `npm run typecheck` и targeted ESLint по изменённым файлам.
- [x] Запустить `npm run qa:agent`.
- [x] Подготовить task-scoped preview через `npm run task:qa:agent`.
- [x] Выполнить browser oracle desktop и `390px`, затем keyboard-only и 200% zoom checks.
- [x] Сверить все AC и метрики с фактическим UI/runtime.
- [x] Записать changed files, exact commands, results, browser URL и оставшиеся ограничения в этот plan/final handoff.

## Предполагаемые файлы изменения

Точный список уточняется после recon, но агент должен сначала расширять существующие seams:

| Файл | Ответственность |
| --- | --- |
| `src/lib/period-planning/calculatePeriodPlanPreview.ts` | канонический full-project comparison для всех candidates |
| `src/lib/period-planning/types.ts` | nullable presentation/comparison contract |
| `src/lib/period-planning/calculatePeriodPlanScenarioSchedule.ts` | корректная cost normalization и mode result |
| `src/lib/planning-optimization/frontier.ts` | единый dominance/mode selector, если guard нельзя оставить в adapter |
| `src/lib/planning-optimization/types.ts` | optional block-limit field, только если нужен точный numeric reason |
| `src/lib/planning-optimization/protocol.ts` | заполнение backward-compatible receipt field |
| `src/app/_components/PeriodPlanningPreviewDialog.tsx` | card view model, selectedByMode sync, visible roles |
| `src/app/_components/PlanningOptimizationWorkspace.tsx` | компактная карточка, status/counters/help/disclosures |
| `src/lib/design-review/planningOptimizationCardsReview.ts` | зафиксированное решение tooltip в generated prompt |
| `src/app/design-review/planning-optimization-cards/page.tsx` | faithful tooltip interaction в task review |
| соответствующие `*.test.ts(x)` | contract и regression guards |

Не создавать новый parallel card engine, финансовый helper или prompt generator, если существующий seam можно расширить.

## План проверки

### Матрица unit/contract tests

| Объект | Обязательные случаи |
| --- | --- |
| Full-project cost | baseline/candidate одной формулой; delta; unknown; failed dry-run; old preview without new fields |
| Money formatter | positive/negative/zero known; `null`/`undefined`/non-finite → `Нет данных сравнения` |
| Frontier/mode | duration, cost, balance; dominated candidate excluded; deterministic tie-break |
| Balance normalization | candidate cost differs; equal cost; `0/0`; baseline `0` + candidate `>0`; unknown cost; no `NaN/Infinity` winner |
| Role builder | 4 distinct roles; recommendation=fastest; recommendation=cheapest; all roles same; baseline same metrics; current WIP 13–15 fixture |
| Dedupe | equal finish/cost/status/errors merged; one differing user-visible field prevents merge; WIP range formatting |
| Status mapper | loading, none, complete, cap-pause, non-cap pause, stale, stalled, repeated, interrupted |
| Counters | exact receipt values; old receipt without optional block limit |
| Tooltip | hover/focus/click/tap open; blur/outside/Escape close; one open at a time; `aria-describedby` target exists |
| Apply safety | partial/stale/invalid remains blocked after mode/card/detail/list interactions |

### Команды

Агент должен проверить актуальные package scripts, затем использовать project-owned команды. Ожидаемый минимум:

```bash
npm run task:test -- src/lib/planning-optimization/protocol.test.ts src/lib/planning-optimization/frontier.test.ts src/lib/period-planning/calculatePeriodPlanPreview.test.ts src/app/_components/PlanningOptimizationWorkspace.test.tsx src/app/_components/PeriodPlanningPreviewDialog.test.ts src/lib/design-review/planningOptimizationCardsReview.test.ts src/app/design-review/planning-optimization-cards/page.test.ts
npm run typecheck
npx eslint src/lib/planning-optimization src/lib/period-planning/calculatePeriodPlanPreview.ts src/lib/period-planning/calculatePeriodPlanScenarioSchedule.ts src/app/_components/PlanningOptimizationWorkspace.tsx src/app/_components/PeriodPlanningPreviewDialog.tsx src/lib/design-review/planningOptimizationCardsReview.ts src/app/design-review/planning-optimization-cards/page.tsx
npm run qa:agent
npm run task:qa:agent
```

Если `frontier.test.ts` ещё нет, создать его или разместить equivalent cases в `protocol.test.ts`; не пропускать frontier regression.

### UI browser oracle

- UI impact: `yes`.
- URL: task-scoped preview route проекта с `planningOptimization=period&optimizationRunId=planning-7ee9ba38c4e2cd9d474cf3e4` и task-scoped design-review route.
- State: saved partial run, mode `Баланс`.

Проверить в реальном браузере:

1. Заголовок pause, reason и значения `8 / 8 / 8 / 0` совпадают с receipt.
2. На первом экране ровно три карточки; WIP 13–15 имеет объединённые роли и selected state.
3. Baseline: `09.10.2026`, `$20 670,72`; WIP 13–15: `25.09.2026`, `$20 538,76`, `−$131,96`; WIP 1: `02.10.2026`, `$20 528,76`, `−$141,96`.
4. `$3 198,60` находится только в `Подробности` как стоимость пересчитанного остатка.
5. В DOM нет `$0` fallback, `477 дн.` и повторяющейся фразы о продолжении работ после недели.
6. `Показать все 8 вариантов` раскрывает полный список и не меняет selected candidate.
7. Каждая `?` работает mouse hover, Tab/focus, Enter/Space/click и touch emulation; popup copy точен.
8. При открытом tooltip `Escape` закрывает tooltip, второй `Escape` закрывает workspace.
9. Все controls имеют visible focus; card/select/details markup не содержит nested interactive elements.
10. Desktop и `390px`: `scrollWidth - clientWidth = 0` для page/full preview/card; popup не выходит за viewport.
11. 200% zoom: тексты, counters и actions доступны без потери content.
12. `Применить вариант` недоступно для partial run после любых UI interactions.
13. Console errors `0`; task-related failed network requests `0`.

### Evidence

| Критерий | Способ | Ожидаемый evidence |
| --- | --- | --- |
| AC-1–AC-5 | content/unit + browser | exact labels, values and absence assertions |
| AC-6–AC-10 | pure builder/frontier tests + browser | role ids, merged cards, selected winner |
| AC-11–AC-14 | status/tooltip tests + keyboard browser | receipt mapping, ARIA, open/close behavior |
| AC-15–AC-18 | DOM/browser + QA | semantic controls, safety, overflow, console/network |

## Eval spec

**Применимо:** да, как deterministic product fixture, но отдельный agent-behavior eval не требуется.

- Хороший результат: один и тот же receipt/snapshot даёт воспроизводимые карточки, winner, costs, role merge и pause copy.
- Провал: `$0` вместо unknown, tail cost как project cost, `period-current-policy` как winner при доминировании, больше четырёх first-screen roles, tooltip только по hover.
- Критичные случаи: equal roles, unknown cost, zero baseline, stale/partial receipt, old serialized preview, narrow/touch/keyboard.
- Golden fixture: approved run `planning-7ee9ba38c4e2cd9d474cf3e4` с ожидаемыми `8/8/8/0`, тремя карточками и WIP 13–15 winner.
- Сравнение old vs new: DOM/card count, visible money labels, selected id, status copy, accessible tooltip interactions.
- Minimum pass threshold: `100%` перечисленных golden assertions и AC safety checks.
- Eval owner: implementation agent; источники истины — contract tests и browser oracle.

## Echo-test

**Применимо:** нет.

- Причина: неизвестной внешней технологии или provider нет; используются существующие React/Next/Vitest/Tailwind seams.

## Карта выполнения

- **Классификация:** `nontrivial`.
- **Delegation Authorization Gate:** `FAIL` — владелец не просил subagents; выполнять одним root-agent.
- **Режим:** `single`.
- **Root owner:** агент текущего managed worktree.
- **Максимум одновременно активных subagents:** `0`.
- **Максимальная глубина:** `0`.
- **Обоснование:** shared cost/selection/UI contracts тесно связаны; один владелец снижает риск несовместимых параллельных правок.
- **Fallback:** не требуется; при material drift остановиться по stop condition.

### Workstreams одного владельца

| ID | Цель | Depends on | File/module ownership | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- |
| W1 | comparable metrics | Batch 0 | period planning core/types/tests | nullable per-candidate project comparison | tests green |
| W2 | winner + roles | W1 | frontier/period adapter/tests | one mode selector and dedupe builder | tests green |
| W3 | cards + status + help | W1, W2 | workspace/dialog/review/tests | approved UI and accessible interactions | tests + browser |
| W4 | integration evidence | W3 | QA/preview only | DoD proof | final reconciliation |

## План для агента

Контекст реализации:

- Работать только в текущем managed `codex/*` worktree. Не создавать новый worktree, не переключаться на `main`, не откатывать посторонние изменения.
- Сначала обновить design-review новым approved tooltip decision, затем реализовать application behavior в тех же shared seams.
- Не доверять цифрам макета как hardcode: получить их из актуального receipt/snapshot и подтвердить golden fixture.

Порядок действий:

1. Reproduce current state из saved run и записать source/runtime read-back.
2. Исправить data scope и formatter contract.
3. Исправить shared selection и dedupe contract.
4. Перестроить card/status UI и добавить accessible help popup.
5. После каждого batch запустить соответствующие targeted tests.
6. Выполнить full QA, task preview и browser oracle.
7. Сверить каждую acceptance criterion и metric; не заявлять completion без evidence.

Технические ограничения:

- Pure builders и nullable contracts предпочтительнее расчётов внутри JSX.
- Reuse существующие `buildProjectPlanCost`, `buildPlanningFrontier`, `selectPlanningFrontierByMode`, receipt counters и shared implementation-prompt generator.
- Backward compatibility старых preview/checkpoint payloads обязательна.
- Любой новый tooltip/popover state должен учитывать существующий global Escape handler workspace.

## Риски и откат

| Риск | Снижение риска | Откат |
| --- | --- | --- |
| Full-project и tail cost снова смешаны | разные поля/types/labels + contract tests | revert presentation model batch |
| Изменение score меняет winner других runs | deterministic mode fixtures и dominance tests | revert score batch, сохранить UI без ложной recommendation |
| Dedupe скрывает различающийся статус | status/errors входят в signature; full list сохраняется | отключить role merge helper, не удаляя evaluations |
| Tooltip конфликтует с Escape workspace | local Escape ownership test | убрать tooltip interaction batch, сохранить counters |
| New optional receipt field ломает old data | optional field + old fixture | удалить numeric reason badge, оставить generic cap copy |
| All-candidate dry-run увеличивает время | выполнение в существующем worker, максимум checked candidates, измерить | временно вычислять visible role candidates, но только с documented evidence и без ложных values |

Откат не требует DB migration или data restore: все изменения должны быть code-only и обратимы обычным revert exact task diff.

## Продуктовое основание

- [x] Связанный продуктовый план существует.
- [x] Точный approved implementation prompt получен.
- [x] Новый tooltip scope прямо утверждён browser-comment владельца.
- [x] Повторный owner approval не нужен при точном следовании этому плану.

Источник:
- `plans/2026-08-25-1812-planning-optimization-card-clarity.md`;
- exact implementation prompt владельца от 2026-08-26;
- browser-comment владельца от 2026-08-26 о `?` и простых пояснениях.

Согласовано в: task-scoped design-review `/gant/design-review/planning-optimization-cards/` и последующие owner comments 2026-08-26.

## Dev Agent Record

### Completion Notes List

- Реализация карточек, full-project comparison, nullable unknown, общего mode-selector, дедупликации, статуса, четырёх доступных подсказок и safety-барьеров выполнена.
- Для сценарного apply добавлен атомарный compare-and-swap по project revision: проверка ревизии и insert выполняются одной транзакцией, а клиент принимает подтверждённую backend-ревизию. SQLite schema не менялась.
- По complexity-аудиту вычисление project deadline заменено с сортировки `O(n log n)` на один проход `O(n)`. Переборы карточек сохранены: набор протокольно ограничен примерно восемью кандидатами.
- Ссылка `Открыть текущий расчёт` исправлена: добавлен `tab=planning`, иначе сохранённый period-run оставался скрыт на вкладке Gantt.
- Targeted checks: backend CAS `7/7`, client API `19/19`, period/comparison `18/18`, cards/workspace `13/13`, design-review link `8/8` — PASS; typecheck и targeted ESLint — PASS.
- `npm run task:qa:agent`: внутренние `qa:agent` этапы PASS (`272` test files passed, `4` skipped; `1700` tests passed, `7` skipped; build PASS), browser smoke `33` PASS / `3` skipped, performance browser `1 + 2` PASS. Внешняя команда завершилась кодом `1` только на post-commit reconciliation, потому что task diff намеренно не закоммичен.
- Более ранний task preview прошёл health-check: frontend `http://127.0.0.1:3100/gant`, backend `http://127.0.0.1:4100/api/health`, оба HTTP `200`. Final fresh-fixture oracle выполнен на изолированных `3102/4102`; после сбора evidence оба runtime остановлены, поэтому сейчас активного preview нет.
- Владелец выбрал вариант A: exact fixture обновлён на свежем расчёте в SQLite-копии. Удалена только старая строка этого checkpoint во временной копии; рабочая БД не изменялась.
- Свежий checkpoint создан `2026-08-26T16:23:08.809Z`: `paused_progress`, `partial_valid`, `partial`, checkpoint revision `1`; fingerprints `sha256:1bfa25fa61322aa61872f30e6e813a375dbda191e409e5ba2c84ce8c6d2a5690` и `sha256:cf13c390bdc2e83513b15ea9bcc0b13d23f3b5dc99cbafd66d6196e347140b4d`; счётчики `8 / 8 / 8 / 0`.
- Продуктовый выбор сохранился: на первом экране baseline, WIP 13–15 как `Лучший по балансу` + `Самый быстрый`, WIP 1 как `Самый дешёвый`; изменились только фактические числа fixture.
- Final browser oracle: ровно три карточки, точные суммы/даты/дельты, детали `$3,198.60 / $850.00 / 31 день`, show-all `9` cards с baseline, все tooltip-interactions, focus trap, двойной Escape, desktop/390/200% и partial apply-block — PASS; console errors и failed HTTP — `0`.
- Design-review oracle: selection/comment сохраняются после reload, состояние возвращено к `4 из 6`; copy выделил все `6507` символов, textarea `14px/24px`, black-on-white, 390px overflow `0`. Во время oracle найдены и исправлены два старых duration-значения `23/27`.
- Подготовительный запуск сначала получил ожидаемый `409 revision conflict`, потому что детерминированный run ID совпал с исторической строкой. Этот prep-session не используется как final browser evidence; изменение run-ID protocol остаётся вне scope.

TRIZ-вклад: применено
Противоречие: экран должен давать богатое проверяемое сравнение, но оставаться компактным; сохранённый partial-run должен быть видим, но не может применяться или продолжаться при изменившемся входе.
Какие принципы/подходы применены: разделение первого экрана, подробностей и полного списка; объединение совпадающих ролей; предварительное действие через dry-run; единый receipt как источник статуса; fail-closed для unknown/stale; атомарная проверка ревизии перед записью.
Что конкретно устранено: ложный `$0`, смешение полной стоимости и стоимости остатка, дубли карточек, доминируемая рекомендация, необъяснённые счётчики, гонка между stale-check и созданием сценария.
Fallback/долг: детерминированный run ID может столкнуть свежий повторный запуск с историческим checkpoint. В этой задаче событие только зафиксировано; обход fingerprint и изменение production protocol не выполнялись.

### File List

- `backend/src/db.js`
- `backend/src/routes/scenarios.js`
- `backend/tests/contracts/planning-optimization-runs.test.mjs`
- `src/lib/api.ts`
- `src/lib/api.httpMethodFallback.test.ts`
- `src/lib/period-planning/{calculatePeriodPlanPreview,calculatePeriodPlanScenarioSchedule,causalAnalysis,projectPlanComparison,types}.*`
- `src/lib/planning-optimization/{cardPresentation,frontier,protocol,types}.*`
- `src/lib/scenarios/optimizer.ts`
- `src/app/_components/{MetricHelpTooltip,PeriodPlanningPreviewDialog,PlanningOptimizationWorkspace}.*`
- `src/app/page.tsx`
- `src/app/page.ssot-presentation.test.ts`
- `src/lib/design-review/planningOptimizationCardsReview.*`
- `src/app/design-review/planning-optimization-cards/*`
- `tests/e2e/pr-smoke.spec.ts`
- `output/playwright/unified-adaptive-optimizer/{period-desktop,period-narrow,scenario-desktop,scenario-narrow}.png`
- `plans/2026-08-25-1812-planning-optimization-card-clarity.md`
- `plans/2026-08-26-1403-planning-optimization-cards-implementation.md`
