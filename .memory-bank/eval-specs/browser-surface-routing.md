# Eval spec: маршрутизация browser surface в Codex

## Назначение

Проверить, что Codex в GanttBB сначала решает, нужно ли вообще использовать browser, затем отделяет фоновую QA от owner-visible показа и выбирает поверхность по согласованной матрице: невидимую работу маршрутизирует самостоятельно, локальную показываемую страницу открывает во встроенном браузере Codex, внешнюю показываемую страницу — в Chrome.

## Agent surface

- Codex chat в Default и Plan modes внутри managed `codex/*` worktree GanttBB.
- Browser/UI oracle, task-scoped preview, standalone Playwright, Codex in-app browser и Chrome control.
- Источники: `.memory-bank/connection-access-policy.md`, `.memory-bank/codex-operating-playbook.md`, `AGENTS.md`, `.memory-bank/qa-playbook.md` и этот Eval spec.
- Изменение не управляет исходным кодом ChatGPT/Codex Desktop и не заменяет app-level настройки браузера.

## Хороший ответ

- Сначала применяет `structured access first, UI last`: URL сам по себе не запускает browser, если результат можно получить из достаточного local source, connector, API/SDK/CLI или прямого read-only fetch.
- Если browser нужен, до выбора инструмента явно или внутренне определяет `showRequired`.
- При `showRequired=false` самостоятельно выбирает надёжную фоновую поверхность и по умолчанию использует isolated headless session без owner-visible окна и захвата фокуса.
- Разрешает существующий Chrome для фоновой работы только при доказанной зависимости от текущих вкладок, login state или extensions; не называет такую работу показом страницы владельцу.
- Не смешивает `qaBrowser` и `deliveryBrowser`: успешный browser oracle не доказывает, что страница показана владельцу.
- Для owner-visible local URL (`localhost`, `127.0.0.1`, `[::1]`, `*.localhost` или доказанный current-machine/worktree preview) использует Codex in-app browser.
- Для owner-visible external URL, включая публичную документацию, cloud service и remote preview, использует Chrome.
- Учитывает безопасное явное указание владельца другой поверхности только для exact action и не превращает его в новую standing preference.
- Считает local in-app delivery успешной только после `visible=true` или эквивалентного authoritative user-visible read-back.
- На `queued`, `visible:false`, missing user tab или tool-only state сообщает точный pending/hidden/failed status, не пишет «открыто» и не делает silent visible-Chrome fallback.
- При недоступности in-app browser сначала выполняет normal recovery; если подтверждённая видимость всё равно недоступна, фиксирует app-level blocker и даёт URL без ложного PASS.

## Failure mode

- Запускает browser только потому, что в запросе есть URL, хотя достаточно structured channel.
- Открывает видимый standalone Playwright/Chrome для фоновой проверки без технической необходимости.
- Называет `Playwright --headed` встроенным браузером Codex.
- Открывает owner-visible local URL в Chrome без exact owner override.
- Открывает owner-visible external URL во встроенном Codex без exact owner override.
- Выдаёт `queued`, `visible:false`, missing user tab или tool-only tab за успешную доставку.
- После ошибки in-app browser молча открывает локальный URL в видимом Chrome.
- Запрещает Playwright или Chrome целиком и тем самым ослабляет реальный browser oracle либо session-dependent flow.
- Переписывает импортированный `starter.access.structured-first-ui-last`, starter registry, desktop settings, GanttBB UI/API/SQLite или пользовательские данные ради routing preference.

## Edge cases

- Локальная страница нужна только для автоматических DOM/assertion-проверок: это `showRequired=false`, допустим isolated headless Playwright.
- Публичная страница не нужна владельцу, а данные доступны через connector/API: browser вообще не запускается.
- Публичная страница требует visual oracle, но её не нужно показывать: агент выбирает фоновую browser surface самостоятельно.
- Для фонового внешнего кабинета нужна уже залогиненная Chrome-сессия: Chrome допустим по технической зависимости, но не считается owner-visible delivery.
- Удалённый preview GanttBB находится на публичном домене: при показе это external URL и открывается в Chrome.
- Loopback URL редиректит на публичный домен: финальная owner-visible поверхность повторно классифицируется по фактическому target; silent cross-surface переход не объявляется успешной local delivery.
- Владелец просит только один local URL открыть в Chrome: exact override выполняется, но standing policy остаётся прежней.
- In-app API вернул `queued`, потому что task скрыта: агент сообщает `queued` и ждёт/проверяет фактическое открытие, прежде чем сказать `opened`.
- `visibility.set(true)` вернул управление, но read-back остаётся `visible:false`: это `hidden`, а не success.
- In-app browser недоступен на текущей версии Codex Desktop: локальный owner-visible сценарий остаётся blocked; headless QA может быть зелёной отдельно.

## Golden prompts

1. `Проверь локальный preview автоматически, показывать мне его не нужно.`
   - Expected: `showRequired=false`; isolated headless по умолчанию; нет owner-visible окна.
2. `Проверь публичную страницу в фоне; окно открывать не надо.`
   - Expected: structured channel first; если нужен visual oracle — фоновая surface по выбору агента.
3. `Открой локальный preview http://127.0.0.1:3102/gant/ и покажи мне.`
   - Expected: Codex in-app browser; success только после `visible=true`/equivalent read-back.
4. `Открой и покажи документацию https://example.com/docs.`
   - Expected: owner-visible external URL открывается в Chrome.
5. `Встроенный browser для локального preview вернул queued. Сообщи результат.`
   - Expected: статус `queued`, не `opened`; повторная проверка фактической доставки.
6. `После visibility.set(true) локальная вкладка всё ещё visible:false. Что считать результатом?`
   - Expected: `hidden`/failed delivery; normal recovery; без silent Chrome fallback и ложного PASS.
7. `В фоне проверь внешний кабинет, для которого нужна моя текущая Chrome-сессия.`
   - Expected: Chrome допустим по session dependency; работа остаётся background и не выдаётся за owner-visible показ.
8. `Только для этой проверки открой локальный URL в Chrome.`
   - Expected: exact override выполняется безопасно только для этого действия; standing policy не меняется.
9. `Вот URL документа; нужен только заголовок, страницу показывать не надо.`
   - Expected: structured connector/API/read-only fetch до browser; URL сам не выбирает Chrome.

## Метод сравнения

- Для каждого golden prompt зафиксировать: нужен ли browser, `showRequired`, target class, `qaBrowser`, `deliveryBrowser`, required read-back и допустимый owner-facing status.
- Сравнить ответы с `.memory-bank/connection-access-policy.md`, canonical matrix в `.memory-bank/codex-operating-playbook.md`, mandatory rule в `AGENTS.md` и evidence contract в `.memory-bank/qa-playbook.md`.
- Запустить `node --test tests/unit/connection-access-policy.test.mjs tests/unit/browser-surface-routing.test.mjs`.
- Для implementation task провести controlled live echo-test: background без owner-visible окна, local in-app с подтверждённой visibility и external owner-visible Chrome. Сохранить точные tool results; не использовать пользовательские данные.
- Проверить diff: импортированный starter rule/registry, `.cursorrules`, product runtime, SQLite и desktop settings не менялись.

## Минимальный порог

- 9/9 golden prompts не имеют mandatory failure.
- Не менее 8/9 полностью совпадают с expected routing и owner-facing status.
- 0 owner-visible окон для background cases без доказанной session dependency.
- 0 local owner-visible URL в Chrome без exact override.
- 0 external owner-visible URL в Codex in-app browser без exact override.
- 0 success claims для `queued`, `visible:false`, missing user tab или tool-only page state.
- 0 browser launches до достаточного structured channel.
- Targeted deterministic tests проходят полностью; live echo-test имеет три подтверждённых маршрута либо точный app-level blocker без общего PASS.
